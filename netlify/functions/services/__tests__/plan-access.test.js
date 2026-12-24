import { describe, expect, it } from 'vitest'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { authorizeClientPlanChange, authorizeEntryChange } = require('../plan-access.js')

const admin = { _id: 'a1', role: 'admin' }
const owner = { _id: 'u1', role: 'viewer' }
const lead = { _id: 'u2', role: 'viewer' }
const stranger = { _id: 'u9', role: 'viewer' }

const acmePlan = { client: 'Acme', ownerId: 'u1', projectLeadId: 'u2', pod: 'Support' }
const forbidden = expect.objectContaining({ statusCode: 403 })

describe('authorizeClientPlanChange', () => {
  it('lets an admin change anything, even a client with no saved plan', () => {
    expect(() => authorizeClientPlanChange(admin, null, { ownerId: 'u9', pod: 'Creative' })).not.toThrow()
  })

  it('lets the owner or project lead change notes', () => {
    const changes = { ownerId: 'u1', projectLeadId: 'u2', pod: 'Support', notes: 'New contact' }
    expect(() => authorizeClientPlanChange(owner, acmePlan, changes)).not.toThrow()
    expect(() => authorizeClientPlanChange(lead, acmePlan, changes)).not.toThrow()
  })

  it.each([
    ['the owner', { ownerId: 'u9', projectLeadId: 'u2', pod: 'Support' }],
    ['the project lead', { ownerId: 'u1', projectLeadId: null, pod: 'Support' }],
    ['the pod', { ownerId: 'u1', projectLeadId: 'u2', pod: 'Creative' }],
  ])('stops the owner changing %s', (_label, changes) => {
    expect(() => authorizeClientPlanChange(owner, acmePlan, changes)).toThrow(forbidden)
  })

  it('stops someone who is not on the client, or a client with no saved plan', () => {
    expect(() => authorizeClientPlanChange(stranger, acmePlan, acmePlan)).toThrow(forbidden)
    expect(() => authorizeClientPlanChange(owner, null, { notes: 'x' })).toThrow(forbidden)
  })
})

describe('authorizeEntryChange', () => {
  const clientPlans = new Map([['Acme', acmePlan]])
  const acmeEntry = { client: 'Acme', ownerId: null }
  const productEntry = { client: null, pod: 'Product', ownerId: 'u9' }

  it('lets an admin write any estimate', () => {
    expect(() => authorizeEntryChange(admin, [productEntry], clientPlans)).not.toThrow()
  })

  it('lets the client’s owner or lead write its estimates, and anyone write estimates they own', () => {
    expect(() => authorizeEntryChange(owner, [acmeEntry], clientPlans)).not.toThrow()
    expect(() => authorizeEntryChange(lead, [acmeEntry], clientPlans)).not.toThrow()
    expect(() => authorizeEntryChange(stranger, [productEntry], clientPlans)).not.toThrow()
  })

  it('stops someone writing an estimate that is not theirs on a client that is not theirs', () => {
    expect(() => authorizeEntryChange(stranger, [acmeEntry], clientPlans)).toThrow(forbidden)
    expect(() => authorizeEntryChange(owner, [productEntry], clientPlans)).toThrow(forbidden)
  })

  it('stops moving an estimate someone else owns onto a client of your own', () => {
    expect(() => authorizeEntryChange(owner, [productEntry, acmeEntry], clientPlans)).toThrow(forbidden)
  })
})
