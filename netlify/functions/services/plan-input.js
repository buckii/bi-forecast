// Validates what people send to the revenue plan, and turns it into the fields that are saved.

const { HttpError } = require('../utils/handler.js')

const PODS = ['Creative', 'App Dev', 'Support', 'Product', 'Other']
const MAX_CLIENT_LENGTH = 200
const MAX_NOTES_LENGTH = 2000
const MAX_DESCRIPTION_LENGTH = 500
const MAX_PRODUCT_LENGTH = 100
const MAX_SNAPSHOT_NAME_LENGTH = 100
const MAX_AMOUNT = 100_000_000
const EARLIEST_YEAR = 2000
const LATEST_YEAR = 2100
const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/

function planYear(value) {
  const year = Number(value)
  if (!Number.isInteger(year) || year < EARLIEST_YEAR || year > LATEST_YEAR) {
    throw new HttpError(`year must be a year from ${EARLIEST_YEAR} to ${LATEST_YEAR}`, 400)
  }
  return year
}

function optionalText(value, label, maxLength) {
  if (value === undefined || value === null) return ''
  if (typeof value !== 'string') throw new HttpError(`${label} must be text`, 400)
  const text = value.trim()
  if (text.length > maxLength) throw new HttpError(`${label} can be at most ${maxLength} characters`, 400)
  return text
}

function requiredText(value, label, maxLength) {
  const text = optionalText(value, label, maxLength)
  if (!text) throw new HttpError(`${label} is required`, 400)
  return text
}

/** A user id that belongs to this company, or null. `userIds` holds the company's user ids as strings. */
function companyUserId(value, label, userIds) {
  if (value === undefined || value === null || value === '') return null
  if (!userIds.has(String(value))) throw new HttpError(`${label} must be someone with access to BI Forecast`, 400)
  return String(value)
}

function podName(value) {
  if (value === undefined || value === null || value === '') return null
  if (!PODS.includes(value)) throw new HttpError(`Pod must be one of ${PODS.join(', ')}`, 400)
  return value
}

/** The fields of a client's plan, from a request body. */
function clientPlanFields(body, userIds) {
  return {
    ownerId: companyUserId(body.ownerId, 'Owner', userIds),
    projectLeadId: companyUserId(body.projectLeadId, 'Project lead', userIds),
    pod: podName(body.pod),
    notes: optionalText(body.notes, 'Notes', MAX_NOTES_LENGTH),
    lookForGrants: body.lookForGrants === true,
  }
}

function entryAmount(value) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value === 0 || Math.abs(value) > MAX_AMOUNT) {
    throw new HttpError('Amount must be a number other than zero', 400)
  }
  return Math.round(value * 100) / 100
}

function entryMonth(value, year) {
  if (value === undefined || value === null || value === '') return null
  const match = MONTH.exec(value)
  if (!match || Number(match[1]) !== year) throw new HttpError(`Month must be a month of ${year}, as YYYY-MM`, 400)
  return value
}

/**
 * The fields of an unidentified revenue entry. One with a client belongs to that client; one without is new
 * business and needs a pod, and may name a product within it.
 */
function entryFields(body, { userIds, year }) {
  const client = optionalText(body.client, 'Client', MAX_CLIENT_LENGTH) || null
  const pod = client ? null : podName(body.pod)
  if (!client && !pod) throw new HttpError('New business needs a pod', 400)

  return {
    client,
    pod,
    product: client ? null : optionalText(body.product, 'Product', MAX_PRODUCT_LENGTH) || null,
    amount: entryAmount(body.amount),
    month: entryMonth(body.month, year),
    description: optionalText(body.description, 'Description', MAX_DESCRIPTION_LENGTH),
    ownerId: companyUserId(body.ownerId, 'Owner', userIds),
  }
}

/** A year's revenue goal and net margin goal; either may be blank. */
function planGoalFields(body) {
  const revenue = body.revenue ?? null
  const netMargin = body.netMargin ?? null
  if (
    revenue !== null &&
    (typeof revenue !== 'number' || !Number.isFinite(revenue) || revenue < 0 || revenue > MAX_AMOUNT)
  ) {
    throw new HttpError('Revenue goal must be a positive number', 400)
  }
  if (
    netMargin !== null &&
    (typeof netMargin !== 'number' || !Number.isFinite(netMargin) || netMargin < 0 || netMargin > 100)
  ) {
    throw new HttpError('Net margin goal must be a percent from 0 to 100', 400)
  }
  return { revenue, netMargin }
}

const snapshotName = (value) => requiredText(value, 'Snapshot name', MAX_SNAPSHOT_NAME_LENGTH)
const clientNameField = (value) => requiredText(value, 'Client', MAX_CLIENT_LENGTH)

module.exports = { PODS, clientNameField, clientPlanFields, entryFields, planGoalFields, planYear, snapshotName }
