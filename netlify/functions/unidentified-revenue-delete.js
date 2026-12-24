// Removes one unidentified revenue estimate from the plan. Body: id. The record is kept, marked deleted.

const { createHandler } = require('./utils/handler.js')
const { authorizeEntryChange } = require('./services/plan-access.js')
const { deleteEntry, loadClientPlans, loadEntry } = require('./services/plan-store.js')

exports.handler = createHandler(
  { methods: 'POST', errorMessage: 'Failed to remove the estimate' },
  async ({ user, company, body }) => {
    const entry = await loadEntry(company._id, body.id)
    const clientPlans = new Map((await loadClientPlans(company._id, entry.year)).map((plan) => [plan.client, plan]))
    authorizeEntryChange(user, [entry], clientPlans)

    await deleteEntry(entry, user)
    return { id: String(entry._id) }
  },
)
