import { beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ get: vi.fn(), delete: vi.fn() }))
vi.mock('../../services/api', () => ({
  default: api,
  apiErrorMessage: (error) => error.response?.data?.error || error.message,
}))

import { useAiTools } from '../useAiTools.js'

const TOOL = { id: 'g1', clientName: 'Claude', connectedAt: '2026-12-01T10:00:00Z', lastUsedAt: null }

describe('useAiTools', () => {
  let toast

  beforeEach(() => {
    vi.clearAllMocks()
    toast = { success: vi.fn(), error: vi.fn() }
  })

  it('stays null until the list arrives, so nothing shows a false empty state', async () => {
    let resolve
    api.get.mockReturnValue(new Promise((done) => (resolve = done)))
    const aiTools = useAiTools(toast)
    const loading = aiTools.load()
    expect(aiTools.tools.value).toBeNull()
    resolve({ serverUrl: 'https://forecast.test/mcp', grants: [] })
    await loading
    expect(aiTools.tools.value).toEqual([])
    expect(aiTools.serverUrl.value).toBe('https://forecast.test/mcp')
  })

  it('disconnects one tool and shows the list the server returns', async () => {
    api.delete.mockResolvedValue({ grants: [] })
    const aiTools = useAiTools(toast)
    aiTools.tools.value = [TOOL]
    aiTools.confirmingId.value = 'g1'
    await aiTools.disconnect(TOOL)
    expect(api.delete).toHaveBeenCalledWith('/mcp-grants', { params: { id: 'g1' } })
    expect(aiTools.tools.value).toEqual([])
    expect(aiTools.confirmingId.value).toBeNull()
  })

  it('keeps the tool listed and says why when disconnecting fails', async () => {
    api.delete.mockRejectedValue({ response: { data: { error: 'That tool is already disconnected' } } })
    const aiTools = useAiTools(toast)
    aiTools.tools.value = [TOOL]
    await aiTools.disconnect(TOOL)
    expect(aiTools.tools.value).toEqual([TOOL])
    expect(toast.error).toHaveBeenCalledWith("Couldn't disconnect Claude: That tool is already disconnected")
  })
})
