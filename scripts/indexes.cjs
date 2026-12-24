// Creates the indexes the app expects, in the database MONGODB_URI and MONGODB_DB_NAME name. Safe to run again.
require('dotenv').config()
const { closeConnection, connectToDatabase } = require('../netlify/functions/utils/database.js')

const DAY_SECONDS = 24 * 60 * 60

const INDEXES = {
  oauth_clients: [
    { key: { clientId: 1 }, options: { unique: true } },
    { key: { createdAt: 1 }, options: { expireAfterSeconds: 90 * DAY_SECONDS } },
  ],
  oauth_codes: [
    { key: { codeHash: 1 }, options: { unique: true } },
    { key: { expiresAt: 1 }, options: { expireAfterSeconds: 0 } },
  ],
  mcp_grants: [
    { key: { accessHash: 1 }, options: { unique: true } },
    { key: { refreshHash: 1 }, options: { unique: true } },
    { key: { prevRefreshHash: 1 }, options: { partialFilterExpression: { prevRefreshHash: { $type: 'string' } } } },
    { key: { userId: 1, createdAt: -1 } },
    { key: { refreshExpiresAt: 1 }, options: { expireAfterSeconds: 0 } },
  ],
  client_plans: [{ key: { companyId: 1, year: 1, client: 1 }, options: { unique: true } }],
  unidentified_revenue: [{ key: { companyId: 1, year: 1, deletedAt: 1 } }],
  plan_snapshots: [{ key: { companyId: 1, year: 1, createdAt: -1 } }],
}

async function main() {
  const { db } = await connectToDatabase()
  console.log(`Creating indexes in ${db.databaseName}`)
  for (const [name, indexes] of Object.entries(INDEXES)) {
    for (const { key, options = {} } of indexes) {
      console.log(`  ${name}: ${await db.collection(name).createIndex(key, options)}`)
    }
  }
}

main()
  .catch((err) => {
    console.error(err)
    process.exitCode = 1
  })
  .finally(closeConnection)
