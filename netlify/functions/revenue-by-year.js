const { createHandler, HttpError } = require('./utils/handler.js')
const QuickBooksService = require('./services/quickbooks.js')
const RevenueCalculator = require('./services/revenue-calculator.js')
const { buildYearlyRevenue, validateYear } = require('./services/yearly-revenue.js')

exports.handler = createHandler({ errorMessage: 'Failed to load revenue by year' }, async ({ company, query }) => {
  const problem = validateYear(query.year)
  if (problem) throw new HttpError(problem, 400)

  const calculator = new RevenueCalculator(company._id)
  const [report] = await Promise.all([
    new QuickBooksService(company._id).getProfitAndLossByCustomer(query.year),
    calculator.loadClientAliases(),
  ])

  return {
    year: Number(query.year),
    ...buildYearlyRevenue(report, {
      overrides: company.settings?.revenueCategoryOverrides || {},
      resolveClientName: (name) => calculator.resolveClientName(name),
    }),
    reportBasis: report.Header?.ReportBasis || null,
    fetchedAt: new Date().toISOString(),
  }
})
