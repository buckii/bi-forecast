// GET ?id= returns one saved snapshot of the revenue plan. POST {year, name} saves the working plan as a snapshot.

const { createHandler } = require('./utils/handler.js')
const { authorizeAdmin } = require('./services/plan-access.js')
const { planYear, snapshotName } = require('./services/plan-input.js')
const { createSnapshot, loadSnapshot } = require('./services/plan-store.js')

exports.handler = createHandler(
  { methods: ['GET', 'POST'], errorMessage: 'Failed to load or save the snapshot' },
  async ({ event, user, company, body, query }) => {
    if (event.httpMethod === 'GET') return { snapshot: await loadSnapshot(company._id, query.id) }

    authorizeAdmin(user, 'save a snapshot')
    return { snapshot: await createSnapshot(company, planYear(body.year), snapshotName(body.name), user) }
  },
)
