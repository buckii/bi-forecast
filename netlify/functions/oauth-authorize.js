const { createHandler } = require('./utils/handler.js')
const { authorizationRequest, issueCode, redirectPlace, redirectWith } = require('./services/oauth-server.js')

exports.handler = createHandler(
  { methods: ['GET', 'POST'], errorMessage: 'Failed to connect the tool' },
  async ({ event, user, company, body, query }) => {
    if (event.httpMethod === 'GET') {
      const { client, redirectUri } = await authorizationRequest(query)
      return {
        clientName: client.clientName,
        returnsTo: redirectPlace(redirectUri),
        companyName: company.name,
        canEdit: user.role === 'admin',
      }
    }
    const asked = await authorizationRequest(body.params || {})
    const { redirectUri, state } = asked
    if (body.approve !== true) return { redirect: redirectWith(redirectUri, { error: 'access_denied', state }) }
    return { redirect: redirectWith(redirectUri, { code: await issueCode(asked, user, company), state }) }
  },
)
