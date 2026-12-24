import { createRequire } from 'node:module'
import { ObjectId } from 'mongodb'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { callHandler, connectTool, seedPeople, sessionHeaders, useFakeDb } from './fixtures/oauth-fixtures.js'

vi.stubEnv('JWT_SECRET', 'test-secret')
vi.stubEnv('URL', 'https://forecast.test')
vi.stubEnv('BYPASS_AUTH_LOCALHOST', 'true')
vi.spyOn(console, 'error').mockImplementation(() => {})

const FAKE_TOOLS = {
  MCP_TOOLS: [
    { name: 'list_clients', description: 'Clients', inputSchema: { type: 'object', properties: {} } },
    { name: 'rename_client', description: 'Rename', inputSchema: { type: 'object', properties: {} }, writes: true },
  ],
  callTool: vi.fn(),
}

const db = useFakeDb()
const require = createRequire(import.meta.url)
const mcpServer = require('../services/mcp-server.js')
const buildMcpServer = mcpServer.buildMcpServer
vi.spyOn(mcpServer, 'buildMcpServer').mockImplementation((company, access) =>
  buildMcpServer(company, access, FAKE_TOOLS),
)
const { getCurrentUser } = require('../utils/auth.js')
const { handler: mcp } = require('../mcp.js')
const { handler: mcpGrants } = require('../mcp-grants.js')

// localhost, so a test fails if BYPASS_AUTH_LOCALHOST ever reached /mcp
function rpc(authorization, method = 'tools/list', params = {}) {
  return callHandler(mcp, {
    headers: {
      host: 'localhost:8888',
      ...(authorization && { authorization }),
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
    },
    body: { jsonrpc: '2.0', id: 1, method, params },
  })
}

const bearer = (tool) => `Bearer ${tool.tokens.access_token}`

describe('/mcp', () => {
  let people
  let tool

  beforeEach(async () => {
    db.reset()
    FAKE_TOOLS.callTool.mockReset()
    people = seedPeople(db)
    tool = await connectTool(people.user)
  })

  it("lists only the read-only tools for a viewer's connection", async () => {
    const { status, data } = await rpc(bearer(tool))
    expect(status).toBe(200)
    expect(data.result.tools).toEqual([{ ...FAKE_TOOLS.MCP_TOOLS[0], annotations: { readOnlyHint: true } }])
  })

  describe('editing', () => {
    const toolNames = async (connection) => (await rpc(bearer(connection))).data.result.tools.map((each) => each.name)
    const makeAdmin = () => (db.collection('users').docs[0].role = 'admin')

    it('lists the tools that write for an admin who approved the connection', async () => {
      makeAdmin()
      const adminTool = await connectTool(db.collection('users').docs[0])
      expect(await toolNames(adminTool)).toEqual(['list_clients', 'rename_client'])
      await rpc(bearer(adminTool), 'tools/call', { name: 'rename_client', arguments: {} })
      expect(FAKE_TOOLS.callTool.mock.calls[0][3]).toEqual({ canEdit: true })
    })

    it('stays off for a connection approved before the user became an admin', async () => {
      makeAdmin()
      expect(await toolNames(tool)).toEqual(['list_clients'])
      await rpc(bearer(tool), 'tools/call', { name: 'rename_client', arguments: {} })
      expect(FAKE_TOOLS.callTool.mock.calls[0][3]).toEqual({ canEdit: false })
    })

    it('ends when the admin is made a viewer', async () => {
      makeAdmin()
      const adminTool = await connectTool(db.collection('users').docs[0])
      db.collection('users').docs[0].role = 'viewer'
      expect(await toolNames(adminTool)).toEqual(['list_clients'])
    })
  })

  it("calls a tool with the grant's company, never one from the arguments", async () => {
    FAKE_TOOLS.callTool.mockResolvedValue({ total: 5 })
    const { data } = await rpc(bearer(tool), 'tools/call', { name: 'list_clients', arguments: { companyId: 'x' } })
    expect(data.result).toEqual({ content: [{ type: 'text', text: '{"total":5}' }], isError: false })
    expect(String(FAKE_TOOLS.callTool.mock.calls[0][0]._id)).toBe(String(people.company._id))
  })

  it('turns a bad-input error into a tool error with its message', async () => {
    FAKE_TOOLS.callTool.mockRejectedValue(Object.assign(new Error('start must be YYYY-MM'), { statusCode: 400 }))
    const { data } = await rpc(bearer(tool), 'tools/call', { name: 'list_clients', arguments: {} })
    expect(data.result).toEqual({ content: [{ type: 'text', text: 'start must be YYYY-MM' }], isError: true })
  })

  it('hides the message of an unexpected error', async () => {
    FAKE_TOOLS.callTool.mockRejectedValue(new Error('connection refused at 10.0.0.1'))
    const { data } = await rpc(bearer(tool), 'tools/call', { name: 'list_clients', arguments: {} })
    expect(data.result.isError).toBe(true)
    expect(data.result.content[0].text).not.toContain('10.0.0.1')
  })

  it('records when a tool last read anything', async () => {
    await rpc(bearer(tool))
    expect(db.collection('mcp_grants').docs[0].lastUsedAt).toBeInstanceOf(Date)
  })

  describe('refuses', () => {
    const refused = async (authorization) => {
      const response = await rpc(authorization)
      expect(response.status).toBe(401)
      expect(response.headers['WWW-Authenticate']).toBe(
        'Bearer resource_metadata="https://forecast.test/.well-known/oauth-protected-resource/mcp"',
      )
      expect(FAKE_TOOLS.callTool).not.toHaveBeenCalled()
    }

    it('a call with no token', () => refused(undefined))
    it('a malformed token', () => refused('Bearer not-a-token'))
    it('a token under another scheme', () => refused(`Basic ${tool.tokens.access_token}`))
    it('the refresh token', () => refused(`Bearer ${tool.tokens.refresh_token}`))
    it("the app's session token", () => refused(sessionHeaders(people.user).authorization))

    it('an expired token', async () => {
      db.collection('mcp_grants').docs[0].accessExpiresAt = new Date(Date.now() - 1000)
      await refused(bearer(tool))
    })

    it('a disconnected tool', async () => {
      const [grant] = db.collection('mcp_grants').docs
      await callHandler(mcpGrants, {
        method: 'DELETE',
        headers: sessionHeaders(people.user),
        query: { id: String(grant._id) },
      })
      await refused(bearer(tool))
    })

    it('a deleted user', async () => {
      db.collection('users').docs.length = 0
      await refused(bearer(tool))
    })

    it('a user who no longer has a company', async () => {
      delete db.collection('users').docs[0].companyId
      await refused(bearer(tool))
    })

    it('a user moved to another company', async () => {
      const other = { _id: new ObjectId(), name: 'Other' }
      db.collection('companies').docs.push(other)
      db.collection('users').docs[0].companyId = other._id
      await refused(bearer(tool))
    })
  })
})

it('never accepts an MCP access token as an app session', async () => {
  db.reset()
  const tool = await connectTool(seedPeople(db).user)
  await expect(getCurrentUser({ headers: { authorization: bearer(tool) } })).rejects.toThrow('Invalid token')
})

describe('connected AI tools in Settings', () => {
  let people
  let stranger

  beforeEach(async () => {
    db.reset()
    people = seedPeople(db)
    stranger = seedPeople(db).user
    await connectTool(people.user)
    await connectTool(stranger)
  })

  const list = (user) => callHandler(mcpGrants, { method: 'GET', headers: sessionHeaders(user) })

  it("lists only the signed-in user's own tools, with the server address", async () => {
    const { data } = await list(people.user)
    expect(data.data.serverUrl).toBe('https://forecast.test/mcp')
    expect(data.data.grants).toEqual([expect.objectContaining({ clientName: 'Claude', lastUsedAt: null })])
  })

  it("will not disconnect someone else's tool", async () => {
    const theirs = db.collection('mcp_grants').docs.find((grant) => String(grant.userId) === String(stranger._id))
    const response = await callHandler(mcpGrants, {
      method: 'DELETE',
      headers: sessionHeaders(people.user),
      query: { id: String(theirs._id) },
    })
    expect(response.status).toBe(404)
    expect(db.collection('mcp_grants').docs).toHaveLength(2)
  })
})
