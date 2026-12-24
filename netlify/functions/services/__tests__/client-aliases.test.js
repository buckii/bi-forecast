import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'

const require = createRequire(import.meta.url)
const { planAliasEdit } = require('../client-aliases.js')

const records = [
  { primaryName: 'Connect The Dots', aliases: ['CTD'] },
  { primaryName: 'Blacklight Network Inc.', aliases: ['Blacklight'] },
]

describe('planAliasEdit', () => {
  it("adds to a client's aliases, skipping names it already has in any case", () => {
    const plan = planAliasEdit(records, {
      primaryName: 'connect the dots',
      add: ['Connect the Dots Consulting', 'ctd', 'CONNECT THE DOTS'],
    })
    expect(plan).toMatchObject({
      primaryName: 'Connect The Dots',
      aliases: ['CTD', 'Connect the Dots Consulting'],
      added: ['Connect the Dots Consulting'],
    })
    expect(plan.record).toBe(records[0])
  })

  it('creates an entry for a client that has none', () => {
    const plan = planAliasEdit(records, { primaryName: ' Franklin Park Conservatory ', add: ['Franklin Park'] })
    expect(plan).toMatchObject({ record: null, primaryName: 'Franklin Park Conservatory', aliases: ['Franklin Park'] })
  })

  it('removes a name in any case', () => {
    const plan = planAliasEdit(records, { primaryName: 'Blacklight Network Inc.', remove: ['blacklight'] })
    expect(plan).toMatchObject({ aliases: [], removed: ['Blacklight'] })
  })

  it.each([
    ['an alias of another client', { primaryName: 'Connect The Dots', add: ['Blacklight'] }, /Blacklight Network Inc/],
    ["another client's name", { primaryName: 'Connect The Dots', add: ['blacklight network inc.'] }, /Blacklight/],
    ['a new client named as an alias', { primaryName: 'CTD', add: ['C.T.D.'] }, /already a name for Connect The Dots/],
    ['removing a name it does not have', { primaryName: 'Connect The Dots', remove: ['Dots'] }, /not an alias/],
    ['nothing to change', { primaryName: 'Connect The Dots' }, /add or remove/],
    ['a blank name', { primaryName: 'Connect The Dots', add: ['  '] }, /1 to 200 characters/],
  ])('refuses %s', (_label, edit, message) => {
    expect(() => planAliasEdit(records, edit)).toThrow(
      expect.objectContaining({ statusCode: 400, message: expect.stringMatching(message) }),
    )
  })
})
