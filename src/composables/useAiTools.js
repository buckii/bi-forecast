import { ref } from 'vue'
import api, { apiErrorMessage } from '../services/api'

export function useAiTools(toast) {
  const serverUrl = ref('')
  const tools = ref(null)
  const loadError = ref('')
  const confirmingId = ref(null)
  const removingId = ref(null)

  async function load() {
    loadError.value = ''
    try {
      const data = await api.get('/mcp-grants')
      serverUrl.value = data.serverUrl
      tools.value = data.grants
    } catch (error) {
      loadError.value = `Couldn't load connected AI tools: ${apiErrorMessage(error)}`
    }
  }

  async function copyUrl() {
    try {
      await navigator.clipboard.writeText(serverUrl.value)
      toast.success('Server address copied.')
    } catch {
      toast.error("Couldn't copy. Select the address and copy it.")
    }
  }

  async function disconnect(tool) {
    removingId.value = tool.id
    try {
      tools.value = (await api.delete('/mcp-grants', { params: { id: tool.id } })).grants
      toast.success(`${tool.clientName} is disconnected. Its next request will be refused.`)
    } catch (error) {
      toast.error(`Couldn't disconnect ${tool.clientName}: ${apiErrorMessage(error)}`)
    } finally {
      removingId.value = null
      confirmingId.value = null
    }
  }

  return { serverUrl, tools, loadError, confirmingId, removingId, load, copyUrl, disconnect }
}
