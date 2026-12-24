// Adds or changes one unidentified revenue estimate. Body: the entry's fields, plus id to change an existing one.

const { createHandler } = require('./utils/handler.js')
const { authorizeEntryChange } = require('./services/plan-access.js')
const { entryFields, planYear } = require('./services/plan-input.js')
const { companyUserIds, insertEntry, loadClientPlans, loadEntry, updateEntry } = require('./services/plan-store.js')

exports.handler = createHandler(
  { methods: 'POST', errorMessage: 'Failed to save the estimate' },
  async ({ user, company, body }) => {
    const existing = body.id ? await loadEntry(company._id, body.id) : null
    const year = existing ? existing.year : planYear(body.year)
    const fields = entryFields(body, { userIds: await companyUserIds(company._id), year })

    const clientPlans = new Map((await loadClientPlans(company._id, year)).map((plan) => [plan.client, plan]))
    authorizeEntryChange(user, [existing, fields], clientPlans)

    return {
      entry: existing ? await updateEntry(existing, fields, user) : await insertEntry(company._id, year, fields, user),
    }
  },
)
