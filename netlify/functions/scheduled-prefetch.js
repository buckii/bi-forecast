const { getCollection } = require('./utils/database.js')
const { startTransactionPrefetch } = require('./services/transaction-details-cache.js')

exports.handler = async function () {
  const companiesCollection = await getCollection('companies')
  const companies = await companiesCollection.find({}, { projection: { _id: 1 } }).toArray()

  for (const company of companies) {
    try {
      await startTransactionPrefetch(company._id)
    } catch (err) {
      console.error(`[Scheduled Prefetch] Company ${company._id} failed:`, err)
    }
  }

  return { statusCode: 200, body: JSON.stringify({ companiesStarted: companies.length }) }
}
