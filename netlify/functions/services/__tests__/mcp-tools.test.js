import { describe, expect, it } from 'vitest'
import { createRequire } from 'node:module'
import { transactionsAt } from './fixtures/client-months.js'

const require = createRequire(import.meta.url)
const { MCP_TOOLS, callTool } = require('../mcp-tools.js')
const { MAX_RESPONSE_CHARS } = require('../mcp-answers.js')

const company = { _id: 'company' }
const FETCHED_AT = new Date('2026-12-01T10:00:00Z')
const monthOf = (month, invoices) => ({
  month,
  transactions: { invoiced: invoices },
  fetchedAt: { invoiced: FETCHED_AT },
})
const fixtureMonth = async (month) => monthOf(month, transactionsAt(month) || [])

const rejection = (name, args) => callTool(company, name, args, { loadMonth: fixtureMonth })

it('refuses a tool that writes unless the connection allows editing', async () => {
  await expect(callTool(company, 'edit_client_aliases', { primary_name: 'Acme', add: ['ACME'] })).rejects.toMatchObject(
    {
      statusCode: 403,
      message: expect.stringMatching(/needs an admin/),
    },
  )
})

describe('callTool rejects arguments a person can fix', () => {
  it.each([
    ['revenue_by_client', { start: '2026-13', end: '2026-12' }, /start must be a month like/],
    ['revenue_by_client', { start: '2025-01', end: '2027-01' }, /covers 25 months; the most is 24/],
    ['revenue_by_client', { start: '2026-01', end: '2026-02', types: ['invoices'] }, /types has invoices; use any of/],
    ['compare_clients', { a: { start: '2026-01', end: '2026-12' } }, /b.start must be a month/],
    ['revenue_by_year', { start_year: 2020, end_year: 2026 }, /At most 6 years/],
    ['revenue_by_client', { start: '2026-01', end: '2026-02', company: 'other' }, /does not take company/],
    ['delete_everything', {}, /No tool named delete_everything/],
    ['client_detail', { client: 'A', start: '2026-01', end: '2026-02', scenario: 'triple' }, /scenario must be one of/],
    [
      'revenue_by_client',
      { start: '2026-01', end: '2026-02', scenario: 'multiply', scenario_factor: 0 },
      /from 1 to 10/,
    ],
  ])('%s %j', async (name, args, message) => {
    await expect(rejection(name, args)).rejects.toMatchObject({
      statusCode: 400,
      message: expect.stringMatching(message),
    })
  })

  it('says which scenario it applied', async () => {
    const args = { start: '2026-01', end: '2026-02', scenario: 'threshold', scenario_min: 30 }
    const answer = await callTool(company, 'revenue_by_client', args, { loadMonth: fixtureMonth })
    expect(answer).toMatchObject({ scenario: 'threshold', scenario_min: 30 })
  })

  it('takes no company or user argument on any tool', () => {
    for (const tool of MCP_TOOLS) expect(Object.keys(tool.inputSchema.properties)).not.toContain('company')
  })
})

describe('slow loads', () => {
  it('answers not ready with no totals, then completes once every month is cached', async () => {
    let clock = 0
    const cached = new Set()
    const loadMonth = async (month) => {
      if (!cached.has(month)) clock += 3000
      cached.add(month)
      return fixtureMonth(month)
    }
    const call = () =>
      callTool(company, 'revenue_by_client', { start: '2026-01', end: '2026-12' }, { loadMonth, now: () => clock })

    const first = await call()
    expect(first).toMatchObject({ ready: false, loaded: 5, message: expect.stringContaining('Call again') })
    expect(first.remaining).toHaveLength(7)
    expect(first).not.toHaveProperty('clients')

    let answer = first
    for (let attempt = 0; attempt < 3 && !answer.ready; attempt++) answer = await call()
    expect(answer.ready).toBe(true)
    expect(answer.fetched_at).toBe(FETCHED_AT.toISOString())
    expect(answer.clients.items[0]).toMatchObject({ client: 'Acme', total: 3000 })
  })
})

describe('answer size', () => {
  const busyMonth = async (month) =>
    monthOf(
      month,
      Array.from({ length: 400 }, (_, index) => ({
        type: 'invoice',
        amount: 1000 + index,
        customer: `A client with a fairly long name number ${index}`,
      })),
    )

  it('stays under the limit, says it was cut, and names the argument for more', async () => {
    const args = { start: '2025-01', end: '2026-12', limit: 500 }
    const answer = await callTool(company, 'revenue_by_client', args, { loadMonth: busyMonth })

    expect(JSON.stringify(answer).length).toBeLessThanOrEqual(MAX_RESPONSE_CHARS)
    expect(answer.clients).toMatchObject({ total: 400, truncated: true })
    expect(answer.clients.more).toContain(`offset: ${answer.clients.returned}`)
  })

  it('keeps the default answer under the limit too', async () => {
    const answer = await callTool(
      company,
      'revenue_by_client',
      { start: '2025-01', end: '2026-12' },
      { loadMonth: busyMonth },
    )
    expect(JSON.stringify(answer).length).toBeLessThanOrEqual(MAX_RESPONSE_CHARS)
  })
})
