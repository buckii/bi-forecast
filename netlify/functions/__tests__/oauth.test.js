import { createRequire } from 'node:module'
import { randomBytes } from 'node:crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  approve,
  callHandler,
  codeFrom,
  connectTool,
  exchange,
  pkcePair,
  REDIRECT,
  registerTool,
  seedPeople,
  sessionHeaders,
  tokenRequest,
  useFakeDb,
} from './fixtures/oauth-fixtures.js'

vi.stubEnv('JWT_SECRET', 'test-secret')
vi.stubEnv('URL', 'https://forecast.test')
vi.stubEnv('BYPASS_AUTH_LOCALHOST', 'false')
vi.spyOn(console, 'error').mockImplementation(() => {})

const db = useFakeDb()
const require = createRequire(import.meta.url)
const { isAllowedRedirectUri, pkceMatches, redirectPlace, redirectUriMatches } = require('../services/oauth-server.js')
const { handler: oauthAuthorize } = require('../oauth-authorize.js')
const { handler: oauthRegister } = require('../oauth-register.js')
const { handler: oauthToken } = require('../oauth-token.js')
const { handler: oauthMetadata } = require('../oauth-metadata.js')
const { handler: oauthResource } = require('../oauth-resource.js')

describe('redirect addresses', () => {
  it('takes https only on known AI tool hosts, and http only on this computer', () => {
    expect(isAllowedRedirectUri(REDIRECT)).toBe(true)
    expect(isAllowedRedirectUri('http://localhost:33418/callback')).toBe(true)
    for (const uri of [
      'http://evil.test/callback',
      'https://claude.ai.evil.test/cb',
      `https://claude.ai/${'a'.repeat(2000)}`,
      'javascript:alert(1)',
      'https://claude.ai/cb#frag',
      'https://user:pass@claude.ai/cb',
      'not a url',
      null,
    ]) {
      expect(isAllowedRedirectUri(uri), String(uri)).toBe(false)
    }
  })

  it('matches exactly, except the port of an app on this computer', () => {
    expect(redirectUriMatches(REDIRECT, `${REDIRECT}/extra`)).toBe(false)
    expect(redirectUriMatches('https://claude.ai/cb', 'https://claude.ai:8443/cb')).toBe(false)
    expect(redirectUriMatches('http://localhost:1111/cb', 'http://localhost:2222/cb')).toBe(true)
    expect(redirectUriMatches('http://localhost:1111/cb', 'http://localhost:2222/other')).toBe(false)
  })

  it('tells the person where the tool lives', () => {
    expect(redirectPlace(REDIRECT)).toBe('claude.ai')
    expect(redirectPlace('http://localhost:33418/callback')).toBe('an app on this computer')
  })
})

it('accepts only the PKCE verifier behind the challenge', () => {
  const { verifier, challenge } = pkcePair()
  expect(pkceMatches(verifier, challenge)).toBe(true)
  expect(pkceMatches(pkcePair().verifier, challenge)).toBe(false)
  expect(pkceMatches(undefined, challenge)).toBe(false)
})

it('publishes metadata naming this app as where to sign in, outside the success envelope', async () => {
  expect((await callHandler(oauthResource, { method: 'GET' })).data).toEqual({
    resource: 'https://forecast.test/mcp',
    resource_name: 'BI Forecast',
    authorization_servers: ['https://forecast.test'],
  })
  const { data } = await callHandler(oauthMetadata, { method: 'GET' })
  expect(data).toMatchObject({ issuer: 'https://forecast.test', code_challenge_methods_supported: ['S256'] })
})

describe('connecting an AI tool', () => {
  let people
  let tool

  beforeEach(async () => {
    db.reset()
    people = seedPeople(db)
    tool = await registerTool()
  })

  it('refuses to register a tool with an unsafe return address', async () => {
    const response = await callHandler(oauthRegister, { body: { redirect_uris: ['https://evil.test/cb'] } })
    expect(response).toMatchObject({ status: 400, data: { error: 'invalid_redirect_uri' } })
  })

  it('shows the signed-in person who is asking and where it returns to', async () => {
    const preview = await callHandler(oauthAuthorize, {
      method: 'GET',
      headers: sessionHeaders(people.user),
      query: tool.params,
    })
    expect(preview.data.data).toEqual({
      clientName: 'Claude',
      returnsTo: 'claude.ai',
      companyName: 'Acme',
      canEdit: false,
    })
  })

  it('needs a signed-in person to preview or approve', async () => {
    expect((await callHandler(oauthAuthorize, { method: 'GET', query: tool.params })).status).toBe(401)
    expect((await callHandler(oauthAuthorize, { body: { params: tool.params, approve: true } })).status).toBe(401)
    expect(db.collection('oauth_codes').docs).toHaveLength(0)
  })

  it('never redirects to a return address the tool did not register', async () => {
    const response = await approve(people.user, tool, {
      params: { ...tool.params, redirect_uri: 'https://claude.ai/x' },
    })
    expect(response.status).toBe(400)
    expect(response.data.data).toBeUndefined()
  })

  it('refuses a request without S256 PKCE', async () => {
    const response = await approve(people.user, tool, { params: { ...tool.params, code_challenge_method: 'plain' } })
    expect(response.status).toBe(400)
  })

  it('sends a refusal back to the tool without a code', async () => {
    const url = new URL((await approve(people.user, tool, { approve: false })).data.data.redirect)
    expect(Object.fromEntries(url.searchParams)).toEqual({ error: 'access_denied', state: 'xyz' })
  })

  it('trades a code for tokens once, and stores only hashes', async () => {
    const code = codeFrom(await approve(people.user, tool))
    const tokens = await exchange(tool, code)
    expect(tokens).toMatchObject({ status: 200, data: { token_type: 'Bearer', expires_in: 3600 } })
    expect(tokens.headers['Cache-Control']).toBe('no-store')
    const stored = JSON.stringify(db.collection('mcp_grants').docs)
    expect(stored).not.toContain(tokens.data.access_token)
    expect(stored).not.toContain(tokens.data.refresh_token)
    expect(stored).not.toContain(code)
    expect(await exchange(tool, code)).toMatchObject({ status: 400, data: { error: 'invalid_grant' } })
  })

  it('gives the grant to the approving user and their company', async () => {
    await connectTool(people.user)
    const [grant] = db.collection('mcp_grants').docs
    expect(String(grant.userId)).toBe(String(people.user._id))
    expect(String(grant.companyId)).toBe(String(people.company._id))
  })

  it.each([
    ['the wrong verifier', { code_verifier: randomBytes(32).toString('base64url') }],
    ['another tool', { client_id: 'someone-else' }],
    ['a different return address', { redirect_uri: 'https://claude.ai/other' }],
  ])('refuses a code with %s', async (_label, change) => {
    const response = await exchange(tool, codeFrom(await approve(people.user, tool)), change)
    expect(response.data.error).toBe('invalid_grant')
    expect(db.collection('mcp_grants').docs).toHaveLength(0)
  })

  it('refuses a code past its expiry', async () => {
    const code = codeFrom(await approve(people.user, tool))
    db.collection('oauth_codes').docs[0].expiresAt = new Date(Date.now() - 1000)
    expect((await exchange(tool, code)).data.error).toBe('invalid_grant')
  })

  it('rejects an unknown grant type', async () => {
    const response = await tokenRequest(oauthToken, { grant_type: 'password' })
    expect(response).toMatchObject({ status: 400, data: { error: 'unsupported_grant_type' } })
  })

  describe('refresh', () => {
    const refresh = (refreshToken, clientId = tool.params.client_id) =>
      tokenRequest(oauthToken, { grant_type: 'refresh_token', refresh_token: refreshToken, client_id: clientId })

    it('replaces both tokens, and ends the grant if an old refresh token comes back', async () => {
      tool = await connectTool(people.user)
      const second = await refresh(tool.tokens.refresh_token)
      expect(second.status).toBe(200)
      expect(second.data.refresh_token).not.toBe(tool.tokens.refresh_token)

      expect((await refresh(tool.tokens.refresh_token)).data.error).toBe('invalid_grant')
      expect(db.collection('mcp_grants').docs).toHaveLength(0)
      expect((await refresh(second.data.refresh_token)).data.error).toBe('invalid_grant')
    })

    it('refuses a refresh token past its expiry', async () => {
      tool = await connectTool(people.user)
      db.collection('mcp_grants').docs[0].refreshExpiresAt = new Date(Date.now() - 1000)
      expect((await refresh(tool.tokens.refresh_token)).data.error).toBe('invalid_grant')
    })

    it('refuses a refresh from another tool', async () => {
      tool = await connectTool(people.user)
      expect((await refresh(tool.tokens.refresh_token, 'x'.repeat(43))).data.error).toBe('invalid_grant')
    })

    it('stops once the user is deleted', async () => {
      tool = await connectTool(people.user)
      db.collection('users').docs.length = 0
      expect((await refresh(tool.tokens.refresh_token)).data.error).toBe('invalid_grant')
    })
  })
})
