// Makes one snapshot the year's budget, the one the plan's progress is measured against. Body: id.

const { createHandler } = require('./utils/handler.js')
const { markBudget } = require('./services/plan-store.js')

exports.handler = createHandler(
  { methods: 'POST', role: 'admin', errorMessage: 'Failed to set the budget' },
  async ({ company, body }) => {
    await markBudget(company._id, body.id)
    return { id: body.id }
  },
)
