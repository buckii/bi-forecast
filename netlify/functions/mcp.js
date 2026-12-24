const {
  WebStandardStreamableHTTPServerTransport,
} = require('@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js')
const { createHandler } = require('./utils/handler.js')
const { buildMcpServer } = require('./services/mcp-server.js')
const { appUrl, findMcpGrant, mcpResource, rawJson } = require('./services/oauth-server.js')

const FORWARDED_HEADERS = ['content-type', 'accept', 'mcp-protocol-version']

// The header is what tells a tool where to sign in.
function signInRequired() {
  const challenge = `Bearer resource_metadata="${appUrl()}/.well-known/oauth-protected-resource/mcp"`
  return rawJson(
    401,
    { error: 'invalid_token', error_description: 'Connect BI Forecast to use this server' },
    {
      'WWW-Authenticate': challenge,
    },
  )
}

function webRequest(event) {
  const headers = FORWARDED_HEADERS.map((name) => [name, event.headers?.[name]]).filter(([, value]) => value)
  const body = event.isBase64Encoded ? Buffer.from(event.body || '', 'base64').toString('utf8') : event.body || ''
  return new Request(mcpResource(), { method: 'POST', headers, body })
}

// One JSON answer per POST and no session between calls, which is all a function can offer.
exports.handler = createHandler(
  { methods: 'POST', auth: false, parseBody: false, errorMessage: 'MCP request failed' },
  async ({ event }) => {
    const context = await findMcpGrant(event)
    if (!context) return signInRequired()
    const server = buildMcpServer(context.company, context)
    const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true })
    await server.connect(transport)
    try {
      const response = await transport.handleRequest(webRequest(event))
      return {
        statusCode: response.status,
        headers: { ...Object.fromEntries(response.headers), 'Cache-Control': 'no-store' },
        body: await response.text(),
      }
    } finally {
      await server.close()
    }
  },
)
