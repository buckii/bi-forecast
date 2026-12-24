// Imports the 2027 planning dashboard's export into the Revenue Plan. Dry run unless --write is given.
//   node scripts/import-artifact-plan.cjs tmp/artifact-plan-2027.json [--write]
// Safe to run again: it fills in an owner or project lead only where one is missing, and adds each client's
// imported estimate once.
require('dotenv').config()
const fs = require('fs')
const { closeConnection, getCollection } = require('../netlify/functions/utils/database.js')
const { loadWorkingPlan } = require('../netlify/functions/services/plan-store.js')
const { IMPORT_SOURCE, planImport } = require('./plan-import.cjs')

async function main() {
  const [file] = process.argv.slice(2).filter((arg) => !arg.startsWith('--'))
  const shouldWrite = process.argv.includes('--write')
  if (!file) throw new Error('Pass the export file, e.g. tmp/artifact-plan-2027.json')

  const exported = JSON.parse(fs.readFileSync(file, 'utf8'))
  const companies = await (await getCollection('companies')).find({}).toArray()
  if (companies.length !== 1) throw new Error(`Expected one company, found ${companies.length}`)
  const [company] = companies

  const plan = await loadWorkingPlan(company, exported.year)
  const result = planImport(
    exported,
    plan.users,
    plan.clients.map((row) => row.client),
  )

  console.log(`${result.clientPlans.length} clients matched, ${result.entries.length} unidentified estimates`)
  if (result.unmatchedClients.length)
    console.log(`No BI Forecast client named:\n  ${result.unmatchedClients.join('\n  ')}`)
  if (result.unmatchedPeople.length)
    console.log(`No single BI Forecast user named: ${result.unmatchedPeople.join(', ')}`)
  if (!shouldWrite) return console.log('Dry run. Add --write to save.')

  const now = new Date()
  const stamp = { updatedAt: now, updatedBy: IMPORT_SOURCE }
  const plans = await getCollection('client_plans')
  for (const { client, ...fields } of result.clientPlans) {
    const scope = { companyId: company._id, year: exported.year, client }
    await plans.updateOne(scope, { $setOnInsert: { ...fields, ...stamp, createdAt: now } }, { upsert: true })
    // A person who had no BI Forecast account last run can be filled in, but never over someone set since.
    for (const field of ['ownerId', 'projectLeadId']) {
      if (fields[field]) await plans.updateOne({ ...scope, [field]: null }, { $set: { [field]: fields[field] } })
    }
  }

  const estimates = await getCollection('unidentified_revenue')
  let added = 0
  for (const entry of result.entries) {
    const scope = { companyId: company._id, year: exported.year, client: entry.client, source: IMPORT_SOURCE }
    if (await estimates.findOne(scope)) {
      if (entry.ownerId) await estimates.updateOne({ ...scope, ownerId: null }, { $set: { ownerId: entry.ownerId } })
      continue
    }
    await estimates.insertOne({ ...scope, ...entry, ...stamp, createdAt: now, deletedAt: null })
    added += 1
  }
  await (
    await getCollection('companies')
  ).updateOne(
    { _id: company._id, [`settings.planGoals.${exported.year}`]: { $exists: false } },
    { $set: { [`settings.planGoals.${exported.year}`]: exported.goal } },
  )
  console.log(`Saved. ${added} new estimates; goals set unless ${exported.year} already had them.`)
}

main()
  .catch((err) => {
    console.error(err)
    process.exitCode = 1
  })
  .finally(closeConnection)
