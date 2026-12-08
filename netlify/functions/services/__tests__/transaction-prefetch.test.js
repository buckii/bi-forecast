import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { startTransactionPrefetch } = require('../transaction-details-cache.js')
const { verifyJobToken } = require('../../utils/auth.js')

const COMPANY_ID = '64b7f0c2a1b2c3d4e5f60718'

describe('startTransactionPrefetch', () => {
  let fetchMock

  beforeEach(() => {
    vi.stubEnv('JWT_SECRET', 'test-secret')
    vi.stubEnv('URL', 'https://forecast.example.com')
    fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 202 })
    vi.stubGlobal('fetch', fetchMock)
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('posts to the background function with a job token for the company', async () => {
    await startTransactionPrefetch(COMPANY_ID)

    const [url, options] = fetchMock.mock.calls[0]
    expect(url).toBe('https://forecast.example.com/.netlify/functions/prefetch-transaction-details-background')
    expect(options.method).toBe('POST')
    expect(verifyJobToken(options.headers.Authorization.replace('Bearer ', ''))).toBe(COMPANY_ID)
  })

  it('swallows a network error', async () => {
    fetchMock.mockRejectedValue(new Error('ECONNRESET'))

    await expect(startTransactionPrefetch(COMPANY_ID)).resolves.toBeUndefined()
    expect(console.error).toHaveBeenCalled()
  })

  it('swallows a failed status', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 500 })

    await expect(startTransactionPrefetch(COMPANY_ID)).resolves.toBeUndefined()
    expect(console.error).toHaveBeenCalled()
  })

  it('does not call out when URL is unset', async () => {
    vi.stubEnv('URL', '')

    await expect(startTransactionPrefetch(COMPANY_ID)).resolves.toBeUndefined()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
