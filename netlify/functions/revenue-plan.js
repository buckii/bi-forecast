// The working revenue plan for a year. Query: year (YYYY).

const { createHandler } = require('./utils/handler.js')
const { planYear } = require('./services/plan-input.js')
const { listSnapshots, loadWorkingPlan } = require('./services/plan-store.js')

exports.handler = createHandler({ errorMessage: 'Failed to load the revenue plan' }, async ({ company, query }) => {
  const year = planYear(query.year)
  const [plan, snapshots] = await Promise.all([loadWorkingPlan(company, year), listSnapshots(company._id, year)])
  return { ...plan, snapshots }
})
