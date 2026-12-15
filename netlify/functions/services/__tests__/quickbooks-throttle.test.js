import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const QuickBooksService = require('../quickbooks.js')

const throttled = () => new Response('ThrottleExceeded', { status: 429 })
const request = () => new QuickBooksService('company').makeRequest('query', 'realm', 'token')

describe('QuickBooks throttling', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('waits and tries again when QuickBooks says there were too many requests', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(throttled())
      .mockResolvedValueOnce(Response.json({ ok: true }))
    vi.stubGlobal('fetch', fetchMock)

    const result = request()
    await vi.runAllTimersAsync()

    expect(await result).toEqual({ ok: true })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('gives up with the QuickBooks error when the throttling does not let up', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async () => throttled()),
    )

    const failure = expect(request()).rejects.toThrow('429')
    await vi.runAllTimersAsync()
    await failure
  })
})
