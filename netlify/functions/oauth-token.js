const { createHandler } = require('./utils/handler.js')
const { OAuthError, exchangeCode, formBody, oauthRoute, refreshTokens } = require('./services/oauth-server.js')

const GRANTS = { authorization_code: exchangeCode, refresh_token: refreshTokens }

exports.handler = createHandler(
  { methods: 'POST', auth: false, parseBody: false, errorMessage: 'Failed to issue a token' },
  oauthRoute(({ event }) => {
    const body = formBody(event)
    if (!Object.hasOwn(GRANTS, body.grant_type)) {
      throw new OAuthError('unsupported_grant_type', 'grant_type must be authorization_code or refresh_token')
    }
    return GRANTS[body.grant_type](body)
  }),
)
