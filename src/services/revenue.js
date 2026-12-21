import api from './api'

export default {
  async getCurrentData(bypassCache = false, scenarioParams = {}) {
    const query = new URLSearchParams(scenarioParams)
    if (bypassCache) query.set('nocache', 'true')
    return api.get(`/revenue-current${query.size ? `?${query}` : ''}`)
  },

  async getHistoricalData(date, scenarioParams = {}) {
    // Send date as YYYY-MM-DD string to avoid timezone issues
    const year = date.getFullYear()
    const month = String(date.getMonth() + 1).padStart(2, '0')
    const day = String(date.getDate()).padStart(2, '0')
    const dateStr = `${year}-${month}-${day}`
    return api.get(`/revenue-historical?${new URLSearchParams({ date: dateStr, ...scenarioParams })}`)
  },

  async refreshQuickbooks() {
    return api.post('/revenue-refresh-qbo')
  },

  async refreshPipedrive() {
    return api.post('/revenue-refresh-pipedrive')
  },
}
