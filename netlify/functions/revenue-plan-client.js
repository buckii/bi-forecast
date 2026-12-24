// Saves one client's owner, project lead, pod, notes and grants flag for a plan year.

const { createHandler } = require('./utils/handler.js')
const { authorizeClientPlanChange } = require('./services/plan-access.js')
const { clientNameField, clientPlanFields, planYear } = require('./services/plan-input.js')
const { companyUserIds, loadClientPlan, saveClientPlan } = require('./services/plan-store.js')

exports.handler = createHandler(
  { methods: 'POST', errorMessage: 'Failed to save the client’s plan' },
  async ({ user, company, body }) => {
    const year = planYear(body.year)
    const client = clientNameField(body.client)
    const fields = clientPlanFields(body, await companyUserIds(company._id))

    authorizeClientPlanChange(user, await loadClientPlan(company._id, year, client), fields)
    await saveClientPlan(company._id, year, client, fields, user)
    return { client, ...fields }
  },
)
