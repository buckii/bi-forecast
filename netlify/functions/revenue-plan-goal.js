// Saves a plan year's revenue goal and net margin goal. Body: year, revenue, netMargin.

const { createHandler } = require('./utils/handler.js')
const { getCollection } = require('./utils/database.js')
const { planGoalFields, planYear } = require('./services/plan-input.js')

exports.handler = createHandler(
  { methods: 'POST', role: 'admin', errorMessage: 'Failed to save the goals' },
  async ({ company, body }) => {
    const year = planYear(body.year)
    const goal = planGoalFields(body)
    await (
      await getCollection('companies')
    ).updateOne({ _id: company._id }, { $set: { [`settings.planGoals.${year}`]: goal, updatedAt: new Date() } })
    return { goal }
  },
)
