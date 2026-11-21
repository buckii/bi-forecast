import { describe, expect, it, vi } from 'vitest'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const QuickBooksService = require('../quickbooks.js')

const TOKEN_DOC = { _id: 'token', refreshToken: 'encrypted', realm: 'realm' }

function deferred() {
  let resolve
  const promise = new Promise((done) => (resolve = done))
  return { promise, resolve }
}

describe('QuickBooks token refresh', () => {
  it('shares one refresh across concurrent callers for a company', async () => {
    const service = new QuickBooksService('company-a')
    const pending = deferred()
    const requestNewToken = vi.spyOn(service, 'requestNewToken').mockReturnValue(pending.promise)

    const callers = [service.refreshToken(TOKEN_DOC), service.refreshToken(TOKEN_DOC), service.refreshToken(TOKEN_DOC)]
    pending.resolve({ accessToken: 'fresh', realmId: 'realm' })

    expect(await Promise.all(callers)).toEqual(Array(3).fill({ accessToken: 'fresh', realmId: 'realm' }))
    expect(requestNewToken).toHaveBeenCalledTimes(1)
  })

  it('refreshes again once the earlier refresh has settled, even after a failure', async () => {
    const service = new QuickBooksService('company-b')
    const requestNewToken = vi
      .spyOn(service, 'requestNewToken')
      .mockRejectedValueOnce(new Error('invalid_grant'))
      .mockResolvedValueOnce({ accessToken: 'fresh', realmId: 'realm' })

    await expect(service.refreshToken(TOKEN_DOC)).rejects.toThrow('invalid_grant')
    await expect(service.refreshToken(TOKEN_DOC)).resolves.toEqual({ accessToken: 'fresh', realmId: 'realm' })
    expect(requestNewToken).toHaveBeenCalledTimes(2)
  })

  it('keeps companies separate', async () => {
    const first = new QuickBooksService('company-c')
    const second = new QuickBooksService('company-d')
    vi.spyOn(first, 'requestNewToken').mockResolvedValue({ accessToken: 'c', realmId: 'realm' })
    vi.spyOn(second, 'requestNewToken').mockResolvedValue({ accessToken: 'd', realmId: 'realm' })

    const [tokenC, tokenD] = await Promise.all([first.refreshToken(TOKEN_DOC), second.refreshToken(TOKEN_DOC)])

    expect([tokenC.accessToken, tokenD.accessToken]).toEqual(['c', 'd'])
  })
})
