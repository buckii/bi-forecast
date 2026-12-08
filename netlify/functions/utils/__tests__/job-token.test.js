import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import jwt from 'jsonwebtoken'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { authenticateJob, generateToken, getCurrentUser, signJobToken, verifyJobToken } = require('../auth.js')

const COMPANY_ID = '64b7f0c2a1b2c3d4e5f60718'

function withBearer(token) {
  return { headers: { authorization: `Bearer ${token}` } }
}

describe('job tokens', () => {
  beforeEach(() => {
    vi.stubEnv('JWT_SECRET', 'test-secret')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('accepts a job token and returns its company id', () => {
    expect(verifyJobToken(signJobToken(COMPANY_ID))).toBe(COMPANY_ID)
  })

  it('rejects a request with no authorization header', async () => {
    await expect(authenticateJob({ headers: {} })).rejects.toThrow('No valid authorization token provided')
  })

  it('rejects a malformed token', () => {
    expect(() => verifyJobToken('not-a-jwt')).toThrow('Invalid token')
  })

  it('rejects a session token presented as a job token', () => {
    const session = generateToken({ userId: 'u1', companyId: COMPANY_ID })

    expect(() => verifyJobToken(session)).toThrow('Invalid token')
  })

  it('rejects an expired job token', () => {
    const expired = jwt.sign({ companyId: COMPANY_ID, exp: Math.floor(Date.now() / 1000) - 60 }, 'test-secret', {
      audience: 'background-job',
    })

    expect(() => verifyJobToken(expired)).toThrow('Invalid token')
  })

  it('rejects a job token signed with another secret', () => {
    const forged = jwt.sign({ companyId: COMPANY_ID }, 'other-secret', { audience: 'background-job', expiresIn: '5m' })

    expect(() => verifyJobToken(forged)).toThrow('Invalid token')
  })

  it('rejects a job token presented as a session', async () => {
    await expect(getCurrentUser(withBearer(signJobToken(COMPANY_ID)))).rejects.toThrow('Invalid token')
  })
})
