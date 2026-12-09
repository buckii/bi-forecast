// Comparing two sets of client rows, such as the clients invoiced this year against next year's plan.

const { roundCents } = require('./client-revenue.js')

const DEFAULT_THRESHOLD = 0.5

const matchKey = (client) => String(client).trim().toLowerCase()

/** Rows keyed by trimmed, lowercased name, merging rows that differ only in case or spacing. */
function byMatchKey(rows) {
  const clients = new Map()
  for (const row of rows) {
    const key = matchKey(row.client)
    const merged = clients.get(key) || { client: row.client.trim(), total: 0, types: {} }
    merged.total += row.total
    for (const [type, amount] of Object.entries(row.types || {}))
      merged.types[type] = (merged.types[type] || 0) + amount
    clients.set(key, merged)
  }
  return clients
}

const roundTypes = (types = {}) =>
  Object.fromEntries(
    Object.entries(types)
      .map(([type, amount]) => [type, roundCents(amount)])
      .filter(([, amount]) => amount !== 0),
  )

const side = (entry) => ({ total: roundCents(entry?.total || 0), types: roundTypes(entry?.types) })

/**
 * Clients in A whose total in B is under `threshold`, clients in B whose total in A is under it, and the
 * clients with at least that much on both sides. Each carries both sides' totals by component.
 */
function compareClients(rowsA, rowsB, threshold = DEFAULT_THRESHOLD) {
  const clientsA = byMatchKey(rowsA)
  const clientsB = byMatchKey(rowsB)
  const missingInB = []
  const onlyInB = []
  const inBoth = []

  for (const [key, entryA] of clientsA) {
    const entryB = clientsB.get(key)
    const row = { client: entryA.client, a: side(entryA), b: side(entryB) }
    if ((entryB?.total || 0) < threshold) missingInB.push(row)
    else if (entryA.total >= threshold) inBoth.push(row)
  }
  for (const [key, entryB] of clientsB) {
    if ((clientsA.get(key)?.total || 0) >= threshold) continue
    if (clientsA.has(key) && entryB.total < threshold) continue
    onlyInB.push({ client: entryB.client, a: side(clientsA.get(key)), b: side(entryB) })
  }

  const byA = (left, right) => right.a.total - left.a.total
  return {
    missingInB: missingInB.sort(byA),
    onlyInB: onlyInB.sort((left, right) => right.b.total - left.b.total),
    inBoth: inBoth.sort(byA),
  }
}

module.exports = { DEFAULT_THRESHOLD, compareClients, matchKey }
