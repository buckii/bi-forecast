const { createHash, createHmac, randomBytes } = require('node:crypto')
const { getCollection } = require('../utils/database.js')
const { companyIdOf, jwtSecret } = require('../utils/auth.js')
const { HttpError } = require('../utils/handler.js')

const ACCESS_TTL_MS = 60 * 60 * 1000
const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000
const CODE_TTL_MS = 5 * 60 * 1000
const MAX_REDIRECT_URIS = 10
const MAX_REDIRECT_URI_LENGTH = 2000
const MAX_CLIENT_NAME_LENGTH = 100
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/
const PKCE_PATTERN = /^[A-Za-z0-9._~-]{43,128}$/
const LOOPBACK_HOSTS = ['localhost', '127.0.0.1', '[::1]']
const AI_TOOL_HOSTS = ['claude.ai', 'claude.com']
const MCP_SERVER_NAME = 'BI Forecast'

// The OAuth error shape: a code the tool acts on, and a sentence for a person.
class OAuthError extends HttpError {
  constructor(code, description, statusCode = 400) {
    super(description, statusCode)
    this.code = code
  }
}

const rawJson = (statusCode, body, headers = {}) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers },
  body: JSON.stringify(body),
})

// Wraps a createHandler body so it answers in OAuth's own shape, outside the app's success() envelope.
const oauthRoute =
  (fn, statusCode = 200) =>
  async (request) => {
    try {
      return rawJson(statusCode, await fn(request))
    } catch (err) {
      if (!(err instanceof OAuthError)) throw err
      return rawJson(err.statusCode, { error: err.code, error_description: err.message })
    }
  }

function appUrl() {
  const url = process.env.URL
  if (!url) throw new Error('URL is not set')
  return url.replace(/\/+$/, '')
}

const newToken = () => randomBytes(32).toString('base64url')
const isToken = (value) => typeof value === 'string' && TOKEN_PATTERN.test(value)

// Keyed, so a leaked database can't be used to look up or forge a live code or token.
const tokenHash = (kind, value) => createHmac('sha256', jwtSecret()).update(`oauth:${kind}:${value}`).digest('hex')

const mcpResource = () => `${appUrl()}/mcp`

function serverMetadata() {
  return {
    issuer: appUrl(),
    authorization_endpoint: `${appUrl()}/oauth/authorize`,
    token_endpoint: `${appUrl()}/api/oauth-token`,
    registration_endpoint: `${appUrl()}/api/oauth-register`,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none'],
  }
}

const resourceMetadata = () => ({
  resource: mcpResource(),
  resource_name: MCP_SERVER_NAME,
  authorization_servers: [appUrl()],
})

const isLoopback = (url) => url.protocol === 'http:' && LOOPBACK_HOSTS.includes(url.hostname)
const isAiToolHost = (url) => url.protocol === 'https:' && AI_TOOL_HOSTS.includes(url.hostname)

function isAllowedRedirectUri(raw) {
  if (typeof raw !== 'string' || raw.length > MAX_REDIRECT_URI_LENGTH || !URL.canParse(raw)) return false
  const url = new URL(raw)
  return !url.hash && !url.username && (isAiToolHost(url) || isLoopback(url))
}

// A desktop tool listens on a different local port each time (RFC 8252), so only its port may differ.
function redirectUriMatches(registered, requested) {
  if (registered === requested) return true
  if (!isAllowedRedirectUri(requested)) return false
  const [known, asked] = [new URL(registered), new URL(requested)]
  return (
    isLoopback(known) && isLoopback(asked) && known.hostname === asked.hostname && known.pathname === asked.pathname
  )
}

const redirectPlace = (redirectUri) =>
  isLoopback(new URL(redirectUri)) ? 'an app on this computer' : new URL(redirectUri).host

function clientName(raw) {
  const name = typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim() : ''
  return name.slice(0, MAX_CLIENT_NAME_LENGTH) || 'An AI tool'
}

async function registerClient(body, now = new Date()) {
  const uris = body.redirect_uris
  if (!Array.isArray(uris) || !uris.length || uris.length > MAX_REDIRECT_URIS || !uris.every(isAllowedRedirectUri)) {
    throw new OAuthError(
      'invalid_redirect_uri',
      `redirect_uris must be 1 to ${MAX_REDIRECT_URIS} addresses on ${AI_TOOL_HOSTS.join(', ')}, or localhost`,
    )
  }
  const client = { clientId: newToken(), clientName: clientName(body.client_name), redirectUris: uris, createdAt: now }
  const clients = await getCollection('oauth_clients')
  await clients.insertOne(client)
  return {
    client_id: client.clientId,
    client_name: client.clientName,
    redirect_uris: uris,
    token_endpoint_auth_method: 'none',
  }
}

// Failures are plain sentences for the consent page: a request that fails here has no address we trust to redirect to.
async function authorizationRequest(params) {
  const clients = await getCollection('oauth_clients')
  const client = isToken(params.client_id) && (await clients.findOne({ clientId: params.client_id }))
  if (!client) throw new HttpError("This tool isn't registered here. Start again from the tool.")
  if (!client.redirectUris.some((uri) => redirectUriMatches(uri, params.redirect_uri))) {
    throw new HttpError("The return address doesn't match the one this tool registered.")
  }
  const usesPkce = params.code_challenge_method === 'S256' && PKCE_PATTERN.test(params.code_challenge || '')
  if (params.response_type !== 'code' || !usesPkce) {
    throw new HttpError("This tool didn't ask in a way this app accepts.")
  }
  return { client, redirectUri: params.redirect_uri, state: params.state, codeChallenge: params.code_challenge }
}

function redirectWith(redirectUri, params) {
  const url = new URL(redirectUri)
  for (const [key, value] of Object.entries(params)) if (value !== undefined) url.searchParams.set(key, value)
  return url.toString()
}

const isAdmin = (user) => user.role === 'admin'

async function issueCode({ client, redirectUri, codeChallenge }, user, company, now = new Date()) {
  const code = newToken()
  const codes = await getCollection('oauth_codes')
  await codes.insertOne({
    codeHash: tokenHash('code', code),
    clientId: client.clientId,
    clientName: client.clientName,
    redirectUri,
    codeChallenge,
    userId: user._id,
    companyId: company._id,
    canEdit: isAdmin(user),
    expiresAt: new Date(now.getTime() + CODE_TTL_MS),
  })
  return code
}

const pkceMatches = (verifier, challenge) =>
  PKCE_PATTERN.test(verifier || '') && createHash('sha256').update(verifier).digest('base64url') === challenge

function newTokens(now) {
  const [access, refresh] = [newToken(), newToken()]
  return {
    fields: {
      accessHash: tokenHash('access', access),
      accessExpiresAt: new Date(now.getTime() + ACCESS_TTL_MS),
      refreshHash: tokenHash('refresh', refresh),
      refreshExpiresAt: new Date(now.getTime() + REFRESH_TTL_MS),
    },
    response: { access_token: access, token_type: 'Bearer', expires_in: ACCESS_TTL_MS / 1000, refresh_token: refresh },
  }
}

const invalidGrant = (description) => new OAuthError('invalid_grant', description)

// The code is removed as it is read, so it works once.
async function exchangeCode(body, now = new Date()) {
  const codes = await getCollection('oauth_codes')
  const pending = isToken(body.code) && (await codes.findOneAndDelete({ codeHash: tokenHash('code', body.code) }))
  if (!pending || pending.expiresAt <= now) throw invalidGrant('The code expired or was already used.')
  const sameRequest = pending.clientId === body.client_id && pending.redirectUri === body.redirect_uri
  if (!sameRequest || !pkceMatches(body.code_verifier, pending.codeChallenge)) {
    throw invalidGrant("The code doesn't belong to this request.")
  }
  const tokens = newTokens(now)
  const grants = await getCollection('mcp_grants')
  await grants.insertOne({
    userId: pending.userId,
    companyId: pending.companyId,
    clientId: pending.clientId,
    clientName: pending.clientName,
    canEdit: pending.canEdit === true,
    ...tokens.fields,
    prevRefreshHash: null,
    createdAt: now,
    lastUsedAt: null,
  })
  return tokens.response
}

// Read fresh on every call: a grant holds only while its user exists and still belongs to the company it was given for.
async function grantContext(grant) {
  const users = await getCollection('users')
  const user = await users.findOne({ _id: grant.userId })
  const companyId = user && companyIdOf(user)
  if (!companyId || String(companyId) !== String(grant.companyId)) return null
  const companies = await getCollection('companies')
  const company = await companies.findOne({ _id: companyId })
  // Editing needs both: an admin approved it on the consent page, and the user is still an admin.
  return company ? { user, company, canEdit: grant.canEdit === true && isAdmin(user) } : null
}

// A refresh token seen twice was copied, so the grant ends.
async function refreshTokens(body, now = new Date()) {
  const hash = isToken(body.refresh_token) && tokenHash('refresh', body.refresh_token)
  const grants = await getCollection('mcp_grants')
  const grant = hash && (await grants.findOne({ $or: [{ refreshHash: hash }, { prevRefreshHash: hash }] }))
  if (!grant) throw invalidGrant('The refresh token is not valid.')
  const live =
    grant.refreshHash === hash &&
    grant.clientId === body.client_id &&
    grant.refreshExpiresAt > now &&
    (await grantContext(grant))
  if (!live) {
    await grants.deleteOne({ _id: grant._id })
    throw invalidGrant('This connection ended. Connect the tool again.')
  }
  const tokens = newTokens(now)
  const rotated = await grants.findOneAndUpdate(
    { _id: grant._id, refreshHash: hash },
    { $set: { ...tokens.fields, prevRefreshHash: hash } },
  )
  if (!rotated) throw invalidGrant('The refresh token was already used.')
  return tokens.response
}

function bearerToken(event) {
  const header = event.headers?.authorization || event.headers?.Authorization || ''
  return /^Bearer (\S+)$/i.exec(header)?.[1]
}

// The only place an access token is accepted, so it opens nothing else in the app.
async function findMcpGrant(event, now = new Date()) {
  const token = bearerToken(event)
  if (!isToken(token)) return null
  const grants = await getCollection('mcp_grants')
  const grant = await grants.findOne({ accessHash: tokenHash('access', token), accessExpiresAt: { $gt: now } })
  const context = grant && (await grantContext(grant))
  if (!context) return null
  await grants.updateOne({ _id: grant._id }, { $set: { lastUsedAt: now } })
  return context
}

// A token request arrives as a form, per the OAuth spec.
function formBody(event) {
  const raw = event.isBase64Encoded ? Buffer.from(event.body || '', 'base64').toString('utf8') : event.body || ''
  return Object.fromEntries(new URLSearchParams(raw))
}

module.exports = {
  ACCESS_TTL_MS,
  AI_TOOL_HOSTS,
  MCP_SERVER_NAME,
  OAuthError,
  appUrl,
  authorizationRequest,
  exchangeCode,
  findMcpGrant,
  formBody,
  isAllowedRedirectUri,
  issueCode,
  mcpResource,
  oauthRoute,
  pkceMatches,
  rawJson,
  redirectPlace,
  redirectUriMatches,
  redirectWith,
  refreshTokens,
  registerClient,
  resourceMetadata,
  serverMetadata,
}
