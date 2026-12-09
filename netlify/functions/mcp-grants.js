const { ObjectId } = require('mongodb')
const { createHandler, HttpError } = require('./utils/handler.js')
const { getCollection } = require('./utils/database.js')
const { mcpResource } = require('./services/oauth-server.js')

async function ownGrants(grants, user) {
  const found = await grants.find({ userId: user._id }).sort({ createdAt: -1 }).toArray()
  return found.map((grant) => ({
    id: String(grant._id),
    clientName: grant.clientName,
    connectedAt: grant.createdAt,
    lastUsedAt: grant.lastUsedAt,
  }))
}

exports.handler = createHandler(
  { methods: ['GET', 'DELETE'], errorMessage: 'Failed to load connected AI tools' },
  async ({ event, user, query }) => {
    const grants = await getCollection('mcp_grants')
    if (event.httpMethod === 'DELETE') {
      const removed = ObjectId.isValid(query.id)
        ? await grants.deleteOne({ _id: new ObjectId(query.id), userId: user._id })
        : { deletedCount: 0 }
      if (!removed.deletedCount) throw new HttpError('That tool is already disconnected', 404)
    }
    return { serverUrl: mcpResource(), grants: await ownGrants(grants, user) }
  },
)
