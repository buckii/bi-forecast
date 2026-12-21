import { describe, it, expect } from 'vitest'
import { buildUnearnedLedger, clientFromAccountName, findMatchedLines, parseGeneralLedger } from '../unearned-ledger.js'

const TODAY = '2026-06-15'

let nextId = 1
const line = (date, amount, description, accountName = '243 Unearned Revenue') => ({
  txnId: String(nextId++),
  txnType: 'Journal Entry',
  date,
  description,
  accountId: '246',
  accountName,
  cents: Math.round(amount * 100),
})

const clientFor = (entry) => entry.description.split(' ')[0] || null
const ledger = (lines) => buildUnearnedLedger(lines, { clientFor, today: TODAY })

describe('parseGeneralLedger', () => {
  it('reads lines from parent and sub-account sections by column type, credits positive', () => {
    const data = (date, id, memo, account, amount) => ({
      type: 'Data',
      ColData: [
        { value: amount },
        { value: date },
        { value: 'Journal Entry', id },
        { value: memo },
        { value: account.name, id: account.id },
      ],
    })
    const report = {
      Columns: {
        Column: [
          { ColType: 'subt_nat_amount' },
          { ColType: 'tx_date' },
          { ColType: 'txn_type' },
          { ColType: 'memo' },
          { ColType: 'account_name' },
        ],
      },
      Rows: {
        Row: [
          {
            type: 'Section',
            Header: { ColData: [{ value: '243 Unearned Revenue' }] },
            Rows: {
              Row: [data('2026-01-01', '10', 'Acme deferral', { name: '243 Unearned Revenue', id: '246' }, '500.00')],
            },
            Summary: { ColData: [{ value: 'Total' }] },
          },
          {
            type: 'Section',
            Rows: {
              Row: [
                data(
                  '2026-02-01',
                  '11',
                  'Acme release',
                  { name: '243 Unearned Revenue:Acme Unearned Revenue', id: '307' },
                  '-500.00',
                ),
              ],
            },
          },
        ],
      },
    }

    expect(parseGeneralLedger(report)).toEqual([
      {
        txnId: '10',
        txnType: 'Journal Entry',
        date: '2026-01-01',
        description: 'Acme deferral',
        accountId: '246',
        accountName: '243 Unearned Revenue',
        cents: 50000,
      },
      {
        txnId: '11',
        txnType: 'Journal Entry',
        date: '2026-02-01',
        description: 'Acme release',
        accountId: '307',
        accountName: '243 Unearned Revenue:Acme Unearned Revenue',
        cents: -50000,
      },
    ])
  })
})

describe('clientFromAccountName', () => {
  it.each([
    ['243 Unearned Revenue:Opportunity Port Unearned Revenue', 'Opportunity Port'],
    ['JWE Unearned Reveue', 'JWE'],
    ['Equity Resources Unearned Revenue (deleted)', 'Equity Resources'],
    ['Unearned Revenue - Ohio Energy Project', 'Ohio Energy Project'],
  ])('%s belongs to %s', (accountName, client) => {
    expect(clientFromAccountName(accountName)).toBe(client)
  })
})

describe('findMatchedLines', () => {
  it('matches a spread whose last month takes the rounding remainder', () => {
    const lines = [
      line('2026-03-31', 16666.68, 'Accelerate monthly share - Deferral (2 months)'),
      line('2026-01-01', -8333.34, 'Accelerate monthly share - Month 2 of 3'),
      line('2026-02-01', -8333.34, 'Accelerate monthly share - Month 3 of 3'),
    ]
    expect(findMatchedLines(lines).size).toBe(3)
  })

  it('leaves a recognition with no deferral unmatched', () => {
    const orphan = line('2024-11-01', -9350, 'Innovate 17 points invoiced in October, done in November')
    const lines = [
      line('2024-10-01', 5000, 'Innovate 9 pts shift'),
      line('2024-11-01', -5000, 'Innovate 9 pts shift'),
      orphan,
    ]
    const matched = findMatchedLines(lines)
    expect(matched.has(orphan)).toBe(false)
    expect(matched.size).toBe(2)
  })

  it('matches two deferrals released together under different descriptions', () => {
    const lines = [
      line('2025-01-31', 10000, 'Accelerate work done in Jan'),
      line('2025-02-28', 10000, 'Accelerate work done in Feb'),
      line('2025-02-28', -20000, 'Accelerate work done in Jan-Feb'),
    ]
    expect(findMatchedLines(lines).size).toBe(3)
  })
})

describe('buildUnearnedLedger', () => {
  it('is resolved once a future-dated recognition cancels the deferral', () => {
    const result = ledger([
      line('2026-05-20', 22000, 'Broadband 40 pts'),
      line('2026-08-01', -22000, 'Broadband 40 pts'),
    ])

    expect(result.summary).toMatchObject({
      net: 0,
      heldToday: 22000,
      scheduled: -22000,
      isResolved: true,
      unresolvedCount: 0,
    })
    expect(result.clients[0].lines[1].isFuture).toBe(true)
  })

  it('lists the client left with a balance first, with the leftover line flagged', () => {
    const result = ledger([
      line('2026-01-01', 1000, 'Acme 2 pts'),
      line('2026-02-01', -1000, 'Acme 2 pts'),
      line('2026-01-01', 22000, 'Broadband 40 pts invoiced Jan'),
    ])

    expect(result.summary).toMatchObject({ net: 22000, isResolved: false, unresolvedCount: 1, clientCount: 2 })
    expect(result.clients[0]).toMatchObject({ client: 'Broadband', net: 22000, isResolved: false, unmatchedCount: 1 })
    expect(result.clients[1]).toMatchObject({ client: 'Acme', isResolved: true })
  })

  it('is not resolved when the total is zero but two clients cancel each other out', () => {
    const result = ledger([line('2026-01-01', 500, 'Acme deferral'), line('2026-02-01', -500, 'Zenith release')])
    expect(result.summary).toMatchObject({ net: 0, isResolved: false, unresolvedCount: 2 })
  })

  it('puts lines with no client under Unattributed', () => {
    const result = ledger([line('2026-01-01', 100, ''), line('2026-02-01', -100, '')])
    expect(result.clients[0].client).toBe('Unattributed')
  })

  it('nets cents exactly, so float drift never reads as a leftover', () => {
    const result = ledger([
      line('2026-01-01', 0.3, 'Acme'),
      line('2026-02-01', -0.1, 'Acme'),
      line('2026-03-01', -0.2, 'Acme'),
    ])
    expect(result.summary.isResolved).toBe(true)
  })
})
