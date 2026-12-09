const { createHandler } = require('./utils/handler.js')
const { oauthRoute, registerClient } = require('./services/oauth-server.js')

// Open to anyone, which is how an AI tool introduces itself. A registered tool gets nothing until a person approves it.
exports.handler = createHandler(
  { methods: 'POST', auth: false, errorMessage: 'Failed to register the tool' },
  oauthRoute(({ body }) => registerClient(body), 201),
)
