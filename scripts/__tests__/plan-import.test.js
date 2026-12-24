import { describe, expect, it } from 'vitest'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { planImport } = require('../plan-import.cjs')

const users = [
  { id: 'u1', name: 'Kaylyn Smith', email: 'kaylyn@example.com' },
  { id: 'u2', name: 'Brad Griffith', email: 'brad@example.com' },
  { id: 'u3', name: 'Scott One', email: 'scott1@example.com' },
  { id: 'u4', name: 'Scott Two', email: 'scott2@example.com' },
]
const exported = (clients) => ({ year: 2027, clients })

describe('planImport', () => {
  it('matches clients ignoring case and punctuation, and people by first name', () => {
    const result = planImport(
      exported([
        {
          client: 'Whit’s Flavors',
          owner: 'Kaylyn',
          projectLead: 'Brad Griffith',
          pod: 'Support',
          unidentified: 10000,
        },
      ]),
      users,
      ['WHITS FLAVORS'],
    )

    expect(result.clientPlans).toEqual([
      { client: 'WHITS FLAVORS', ownerId: 'u1', projectLeadId: 'u2', pod: 'Support', notes: '', lookForGrants: false },
    ])
    expect(result.entries).toMatchObject([{ client: 'WHITS FLAVORS', amount: 10000, month: null, ownerId: 'u1' }])
  })

  it('picks a user by email when two share a name', () => {
    const twins = [...users, { id: 'u5', name: 'Brad Griffith', email: 'brad.old@example.com' }]
    const result = planImport(exported([{ client: 'Acme', owner: 'brad@example.com' }]), twins, ['Acme'])
    expect(result.clientPlans[0].ownerId).toBe('u2')
  })

  it('reports a client BI Forecast does not have, and a name that matches nobody or two people', () => {
    const result = planImport(
      exported([
        { client: 'Nobody Inc', owner: 'Kaylyn' },
        { client: 'Acme', owner: 'Scott', projectLead: 'Noel' },
      ]),
      users,
      ['Acme'],
    )

    expect(result.unmatchedClients).toEqual(['Nobody Inc'])
    expect(result.unmatchedPeople).toEqual(['Scott', 'Noel'])
    expect(result.clientPlans[0]).toMatchObject({ ownerId: null, projectLeadId: null })
  })
})
