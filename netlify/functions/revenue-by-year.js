const { createHandler, HttpError } = require('./utils/handler.js')
const { validateYear } = require('./services/yearly-revenue.js')
const { loadYearlyRevenue } = require('./services/yearly-summary.js')

exports.handler = createHandler({ errorMessage: 'Failed to load revenue by year' }, async ({ company, query }) => {
  const problem = validateYear(query.year)
  if (problem) throw new HttpError(problem, 400)

  return loadYearlyRevenue(company, query.year)
})
