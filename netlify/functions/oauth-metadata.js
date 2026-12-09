const { createHandler } = require('./utils/handler.js')
const { oauthRoute, serverMetadata } = require('./services/oauth-server.js')

exports.handler = createHandler({ auth: false }, oauthRoute(serverMetadata))
