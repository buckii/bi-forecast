import { describe, expect, it } from 'vitest'
import { safeReturnPath } from '../return-path.js'

describe('safeReturnPath', () => {
  it('keeps a path inside the app, with its query', () => {
    const consent = '/oauth/authorize?client_id=abc&redirect_uri=https%3A%2F%2Fclaude.ai%2Fcb&state=x'
    expect(safeReturnPath(consent)).toBe(consent)
  })

  it.each([
    ['another site', 'https://evil.test/'],
    ['a protocol-relative address', '//evil.test/'],
    ['a backslash trick', '/\\evil.test'],
    ['a tab the browser would drop', '/\t/evil.test'],
    ['a script address', 'javascript:alert(1)'],
    ['the login page', '/login?redirect=/'],
    ['nothing', undefined],
    ['a repeated parameter', ['/a', '/b']],
  ])('sends %s to the dashboard', (_label, target) => {
    expect(safeReturnPath(target)).toBe('/')
  })
})
