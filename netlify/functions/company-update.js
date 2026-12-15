const { createHandler, HttpError } = require('./utils/handler.js')
const { getCollection } = require('./utils/database.js')
const { REVENUE_CATEGORIES } = require('./services/yearly-revenue.js')

const MAX_HEADCOUNT = 10000
// Revenue by Year also loads the year before the first, and 2000 is the earliest it takes.
const EARLIEST_FIRST_YEAR = 2001
const YEAR_KEY = /^\d{4}$/

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

// Each setting validates itself, so adding one is a single line here.
const SETTING_VALIDATORS = {
  targetNetMargin: (value) => {
    if (typeof value !== 'number' || value < 1 || value > 50) {
      throw new HttpError('Target net margin must be a number between 1 and 50', 400)
    }
  },
  monthlyExpensesOverride: (value) => {
    if (value !== null && (typeof value !== 'number' || value < 0)) {
      throw new HttpError('Monthly expenses override must be a positive number or null', 400)
    }
  },
  daysCashOffset: (value) => {
    if (value !== null && (typeof value !== 'number' || !Number.isFinite(value) || value < 0)) {
      throw new HttpError('Days of cash offset must be a positive number or null', 400)
    }
  },
  pricePerPoint: (value) => {
    if (typeof value !== 'number' || value <= 0) {
      throw new HttpError('Price per point must be a positive number', 400)
    }
  },
  firstYear: (value) => {
    const thisYear = new Date().getFullYear()
    if (value !== null && (!Number.isInteger(value) || value < EARLIEST_FIRST_YEAR || value > thisYear)) {
      throw new HttpError(`First year must be a year from ${EARLIEST_FIRST_YEAR} to ${thisYear}, or blank`, 400)
    }
  },
  headcountByYear: (value) => {
    if (!isPlainObject(value)) throw new HttpError('Headcount by year must be an object', 400)
    for (const [year, headcount] of Object.entries(value)) {
      if (!YEAR_KEY.test(year)) throw new HttpError('Headcount years must be YYYY', 400)
      if (typeof headcount !== 'number' || !Number.isFinite(headcount) || headcount <= 0 || headcount > MAX_HEADCOUNT) {
        throw new HttpError(`Headcount for ${year} must be a number above 0 and at most ${MAX_HEADCOUNT}`, 400)
      }
    }
  },
  revenueCategoryOverrides: (value) => {
    if (!isPlainObject(value)) throw new HttpError('Revenue category overrides must be an object', 400)
    for (const [accountId, category] of Object.entries(value)) {
      if (!accountId.trim()) throw new HttpError('Revenue category overrides need an account id', 400)
      if (!REVENUE_CATEGORIES.includes(category)) {
        throw new HttpError(`Revenue category must be one of ${REVENUE_CATEGORIES.join(', ')}`, 400)
      }
    }
  },
}

exports.SETTING_VALIDATORS = SETTING_VALIDATORS

exports.handler = createHandler(
  { methods: 'POST', errorMessage: 'Failed to update company information' },
  async ({ company, body }) => {
    const updateData = { updatedAt: new Date() }

    if (body.name !== undefined) {
      if (typeof body.name !== 'string' || body.name.trim().length === 0) {
        throw new HttpError('Company name is required', 400)
      }
      updateData.name = body.name.trim()
    }

    const settings = { ...(company.settings || {}) }
    let settingsChanged = false

    for (const [key, validate] of Object.entries(SETTING_VALIDATORS)) {
      if (body[key] === undefined) continue
      validate(body[key])
      settings[key] = body[key]
      settingsChanged = true
    }

    if (settingsChanged) updateData.settings = settings

    const companiesCollection = await getCollection('companies')
    await companiesCollection.updateOne({ _id: company._id }, { $set: updateData })

    return { message: 'Company information updated successfully' }
  },
)
