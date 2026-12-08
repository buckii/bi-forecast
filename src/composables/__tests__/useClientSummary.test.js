import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../stores/auth', () => ({ useAuthStore: () => ({ token: 'test-token' }) }))

const { useClientSummary } = await import('../useClientSummary.js')
const { monthsBetween } = await import('../../lib/month-keys.js')

const requestedMonths = () => [
  ...new Set(global.fetch.mock.calls.map(([url]) => new URL(url, 'http://x').searchParams.get('month'))),
]

const okResponse = (transactions = {}) => ({ ok: true, json: async () => ({ data: { transactions, fetchedAt: {} } }) })

async function load(summary, monthKeys, forceRefresh) {
  const pending = summary.load(monthKeys, forceRefresh)
  await vi.runAllTimersAsync()
  await pending
}

describe('useClientSummary', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    global.fetch = vi.fn(async () => okResponse())
  })

  it('fetches only the months it does not have when the period grows', async () => {
    const summary = useClientSummary()
    await load(summary, monthsBetween('2026-07', '2026-12'))
    global.fetch.mockClear()

    await load(summary, monthsBetween('2026-01', '2026-12'))

    expect(requestedMonths()).toEqual(['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06'])
    expect(Object.keys(summary.transactionsByMonth.value)).toHaveLength(12)
  })

  it('refetches every month in view on a refresh', async () => {
    const summary = useClientSummary()
    await load(summary, monthsBetween('2026-07', '2026-09'))
    global.fetch.mockClear()

    await load(summary, monthsBetween('2026-07', '2026-09'), true)

    expect(requestedMonths()).toHaveLength(3)
    expect(global.fetch.mock.calls.every(([url]) => url.includes('_refresh='))).toBe(true)
  })

  it('retries a month that failed on the next load', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    global.fetch = vi.fn(async (url) =>
      url.includes('month=2026-08')
        ? { ok: false, json: async () => ({ error: 'QuickBooks timed out' }) }
        : okResponse(),
    )
    const summary = useClientSummary()
    await load(summary, monthsBetween('2026-07', '2026-09'))
    expect(summary.failedMonths.value).toEqual(['2026-08'])

    global.fetch = vi.fn(async () => okResponse())
    await load(summary, monthsBetween('2026-07', '2026-09'))

    expect(requestedMonths()).toEqual(['2026-08'])
    expect(summary.failedMonths.value).toEqual([])
  })

  it('flattens every component of a month into one list', async () => {
    global.fetch = vi.fn(async () => okResponse({ invoiced: [{ id: 'invoice' }], weightedSales: [{ id: 'deal' }] }))
    const summary = useClientSummary()
    await load(summary, ['2026-07'])

    expect(summary.transactionsByMonth.value['2026-07'].map(({ id }) => id)).toEqual(['invoice', 'deal'])
  })

  describe('changing the period mid-load', () => {
    let responses

    beforeEach(() => {
      responses = new Map()
      global.fetch = vi.fn(
        (url, { signal }) =>
          new Promise((resolve, reject) => {
            const month = new URL(url, 'http://x').searchParams.get('month')
            responses.set(month, () => resolve(okResponse({ invoiced: [{ id: month }] })))
            signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
          }),
      )
    })

    it('carries over a month the new period still needs and aborts the one it dropped', async () => {
      const summary = useClientSummary()
      summary.load(['2026-07', '2026-08', '2026-09'])
      await vi.advanceTimersByTimeAsync(0)
      const firstSignals = global.fetch.mock.calls.map(([, { signal }]) => signal)

      const next = summary.load(['2026-08', '2026-10'])
      await vi.advanceTimersByTimeAsync(0)

      expect(firstSignals.map((signal) => signal.aborted)).toEqual([true, false])
      expect(requestedMonths()).toEqual(['2026-07', '2026-08', '2026-10'])

      responses.get('2026-08')()
      responses.get('2026-10')()
      await next

      expect(Object.keys(summary.transactionsByMonth.value).sort()).toEqual(['2026-08', '2026-10'])
      expect(summary.failedMonths.value).toEqual([])
      expect(summary.loading.value).toBe(false)
    })
  })
})
