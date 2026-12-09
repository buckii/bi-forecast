const { createHandler } = require('./utils/handler.js')
const { oauthRoute, resourceMetadata } = require('./services/oauth-server.js')

exports.handler = createHandler({ auth: false }, oauthRoute(resourceMetadata))
