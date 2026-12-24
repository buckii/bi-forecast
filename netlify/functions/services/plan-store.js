// Reads and writes the revenue plan: client_plans, unidentified_revenue and plan_snapshots.

const { ObjectId } = require('mongodb')
const { getCollection } = require('../utils/database.js')
const { todayString } = require('../utils/dates.js')
const { HttpError } = require('../utils/handler.js')
const { loadYearTransactions } = require('./month-transactions.js')
const { buildPlan } = require('./revenue-plan.js')
const { PODS } = require('./plan-input.js')

const roundCents = (amount) => Math.round(amount * 100) / 100

function objectId(value) {
  if (!ObjectId.isValid(String(value))) throw new HttpError('Not found', 404)
  return new ObjectId(String(value))
}

// Matches how sign-in finds a user's company, including users from before companyId was a field.
async function companyUsers(companyId) {
  const users = await (
    await getCollection('users')
  )
    .find({ $or: [{ companyId }, { 'companies.0': companyId }] })
    .toArray()
  return users
    .map((user) => ({ id: String(user._id), name: user.name || user.email, email: user.email }))
    .sort((first, second) => first.name.localeCompare(second.name))
}

const companyUserIds = async (companyId) => new Set((await companyUsers(companyId)).map((user) => user.id))

async function loadClientPlans(companyId, year) {
  return (await getCollection('client_plans')).find({ companyId, year }).toArray()
}

/** The client's saved plan, or null. */
async function loadClientPlan(companyId, year, client) {
  return (await getCollection('client_plans')).findOne({ companyId, year, client })
}

async function loadEntries(companyId, year) {
  return (await getCollection('unidentified_revenue')).find({ companyId, year, deletedAt: null }).toArray()
}

async function loadEntry(companyId, id) {
  const entry = await (
    await getCollection('unidentified_revenue')
  ).findOne({
    _id: objectId(id),
    companyId,
    deletedAt: null,
  })
  if (!entry) throw new HttpError('That estimate no longer exists', 404)
  return entry
}

const serializeEntry = (entry) => ({
  id: String(entry._id),
  client: entry.client,
  pod: entry.pod,
  product: entry.product,
  amount: entry.amount,
  month: entry.month,
  description: entry.description,
  ownerId: entry.ownerId,
  updatedAt: entry.updatedAt,
})

const planGoal = (company, year) => company.settings?.planGoals?.[year] || null

/** Every client's plan for the year, the unidentified entries behind it, and what the page needs to edit it. */
async function loadWorkingPlan(company, year) {
  const [months, priorMonths, clientPlans, entries, users] = await Promise.all([
    loadYearTransactions(company._id, String(year)),
    loadYearTransactions(company._id, String(year - 1)),
    loadClientPlans(company._id, year),
    loadEntries(company._id, year),
    companyUsers(company._id),
  ])

  return {
    year,
    clients: buildPlan({ months, priorMonths, clientPlans, entries, currentMonth: todayString().slice(0, 7) }),
    entries: entries.map(serializeEntry),
    goal: planGoal(company, year),
    pods: PODS,
    users,
  }
}

const updatedStamp = (user) => ({ updatedAt: new Date(), updatedBy: String(user._id) })

async function saveClientPlan(companyId, year, client, fields, user) {
  await (
    await getCollection('client_plans')
  ).updateOne(
    { companyId, year, client },
    { $set: { ...fields, ...updatedStamp(user) }, $setOnInsert: { createdAt: new Date() } },
    { upsert: true },
  )
}

async function insertEntry(companyId, year, fields, user) {
  const entry = { companyId, year, ...fields, ...updatedStamp(user), createdAt: new Date(), deletedAt: null }
  const { insertedId } = await (await getCollection('unidentified_revenue')).insertOne(entry)
  return serializeEntry({ ...entry, _id: insertedId })
}

async function updateEntry(entry, fields, user) {
  const changes = { ...fields, ...updatedStamp(user) }
  await (await getCollection('unidentified_revenue')).updateOne({ _id: entry._id }, { $set: changes })
  return serializeEntry({ ...entry, ...changes })
}

async function deleteEntry(entry, user) {
  await (
    await getCollection('unidentified_revenue')
  ).updateOne({ _id: entry._id }, { $set: { deletedAt: new Date(), deletedBy: String(user._id) } })
}

const planTotal = (plan) =>
  roundCents(
    plan.clients.reduce((sum, row) => sum + row.total, 0) +
      plan.entries.filter((entry) => !entry.client).reduce((sum, entry) => sum + entry.amount, 0),
  )

const SNAPSHOT_SUMMARY_FIELDS = { name: 1, year: 1, isBudget: 1, total: 1, createdAt: 1, createdBy: 1 }

const serializeSnapshotSummary = (snapshot) => ({
  id: String(snapshot._id),
  name: snapshot.name,
  year: snapshot.year,
  isBudget: Boolean(snapshot.isBudget),
  total: snapshot.total,
  createdAt: snapshot.createdAt,
  createdBy: snapshot.createdBy,
})

async function listSnapshots(companyId, year) {
  const snapshots = await (
    await getCollection('plan_snapshots')
  )
    .find({ companyId, year }, { projection: SNAPSHOT_SUMMARY_FIELDS })
    .sort({ createdAt: -1 })
    .toArray()
  return snapshots.map(serializeSnapshotSummary)
}

async function loadSnapshot(companyId, id) {
  const snapshot = await (await getCollection('plan_snapshots')).findOne({ _id: objectId(id), companyId })
  if (!snapshot) throw new HttpError('That snapshot no longer exists', 404)
  return {
    ...serializeSnapshotSummary(snapshot),
    clients: snapshot.clients,
    entries: snapshot.entries,
    goal: snapshot.goal,
  }
}

/** Saves the working plan as it is now, under a name. A snapshot is never changed afterwards. */
async function createSnapshot(company, year, name, user) {
  const plan = await loadWorkingPlan(company, year)
  const snapshot = {
    companyId: company._id,
    year,
    name,
    isBudget: false,
    total: planTotal(plan),
    clients: plan.clients,
    entries: plan.entries,
    goal: plan.goal,
    createdAt: new Date(),
    createdBy: String(user._id),
  }
  const { insertedId } = await (await getCollection('plan_snapshots')).insertOne(snapshot)
  return serializeSnapshotSummary({ ...snapshot, _id: insertedId })
}

/** Makes one snapshot the year's budget, the one progress is measured against. */
async function markBudget(companyId, id) {
  const snapshots = await getCollection('plan_snapshots')
  const snapshot = await snapshots.findOne({ _id: objectId(id), companyId }, { projection: { year: 1 } })
  if (!snapshot) throw new HttpError('That snapshot no longer exists', 404)
  await snapshots.updateMany(
    { companyId, year: snapshot.year, _id: { $ne: snapshot._id } },
    { $set: { isBudget: false } },
  )
  await snapshots.updateOne({ _id: snapshot._id }, { $set: { isBudget: true } })
}

module.exports = {
  companyUserIds,
  createSnapshot,
  deleteEntry,
  insertEntry,
  listSnapshots,
  loadClientPlan,
  loadClientPlans,
  loadEntry,
  loadSnapshot,
  loadWorkingPlan,
  markBudget,
  saveClientPlan,
  updateEntry,
}
