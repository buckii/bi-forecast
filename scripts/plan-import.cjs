// Turns the 2027 planning dashboard's export into client_plans and unidentified_revenue documents.

const IMPORT_SOURCE = 'planning-dashboard'
const IMPORT_DESCRIPTION = 'From the 2027 planning dashboard'

/** Lowercase letters and digits only, so "Whit’s Flavors, Inc." and "whits flavors inc" compare equal. */
const comparable = (name) =>
  String(name || '')
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

/** The user with this email, else the one user whose name or email starts with `name`; null when none or several do. */
function findUser(name, users) {
  if (!name) return null
  const byEmail = users.find((user) => user.email?.toLowerCase() === name.toLowerCase())
  if (byEmail) return byEmail
  const wanted = comparable(name)
  const matches = users.filter(
    (user) =>
      comparable(user.name) === wanted ||
      comparable(user.name).startsWith(`${wanted} `) ||
      comparable(user.email).startsWith(wanted),
  )
  return matches.length === 1 ? matches[0] : null
}

/**
 * @param {{year: number, clients: object[]}} exported the dashboard's rows, with people by name
 * @param {{id: string, name: string, email: string}[]} users BI Forecast users in the company
 * @param {string[]} clientNames every client name the working plan shows
 */
function planImport(exported, users, clientNames) {
  const clientsByName = new Map(clientNames.map((name) => [comparable(name), name]))
  const unmatchedPeople = new Set()
  const unmatchedClients = []
  const clientPlans = []
  const entries = []

  const userId = (name) => {
    const user = findUser(name, users)
    if (name && !user) unmatchedPeople.add(name)
    return user ? user.id : null
  }

  for (const row of exported.clients) {
    const client = clientsByName.get(comparable(row.client))
    if (!client) {
      unmatchedClients.push(row.client)
      continue
    }
    const ownerId = userId(row.owner)
    clientPlans.push({
      client,
      ownerId,
      projectLeadId: userId(row.projectLead),
      pod: row.pod || null,
      notes: row.notes || '',
      lookForGrants: Boolean(row.lookForGrants),
    })
    if (row.unidentified) {
      entries.push({
        client,
        pod: null,
        product: null,
        amount: row.unidentified,
        month: null,
        description: IMPORT_DESCRIPTION,
        ownerId,
      })
    }
  }

  return { clientPlans, entries, unmatchedPeople: [...unmatchedPeople], unmatchedClients }
}

module.exports = { IMPORT_SOURCE, planImport }
