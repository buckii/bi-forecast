const { createHandler } = require('./utils/handler.js')
const { authenticateJob } = require('./utils/auth.js')
const { prefetchTransactionDetails } = require('./services/transaction-details-cache.js')
const { todayDate } = require('./utils/dates.js')

exports.handler = createHandler(
  { methods: 'POST', authenticate: authenticateJob, errorMessage: 'Failed to prefetch transaction details' },
  async ({ company }) => {
    const result = await prefetchTransactionDetails(company._id, todayDate())
    console.log(`[Prefetch] Cached ${result.monthsCached} months for company ${company._id}`)
    return { monthsCached: result.monthsCached }
  },
)
