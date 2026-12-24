// The revenue plan's totals and its comparison with a saved snapshot.

import { TRANSACTION_TYPES } from './transaction-types.js'

export const UNIDENTIFIED = 'unidentified'

export const PLAN_COMPONENTS = [
  ...TRANSACTION_TYPES.map((type) => ({ component: type.component, label: type.filterLabel, color: type.chartColor })),
  { component: UNIDENTIFIED, label: 'Unidentified', color: '#0d9488' },
]

// A client is on track while its plan is within 10% of the snapshot's, and behind once it is 25% short.
const WATCH_SHORTFALL = 0.1
const BEHIND_SHORTFALL = 0.25

export const STATUS_LABELS = { onTrack: 'On track', watch: 'Watch', behind: 'Behind', new: 'New' }

const roundCents = (amount) => Math.round(amount * 100) / 100
const sum = (items, amountOf) => roundCents(items.reduce((total, item) => total + (amountOf(item) || 0), 0))

export const isNewBusiness = (entry) => !entry.client

/** The year's totals across every client and the new business with no client yet. */
export function planTotals(clients, entries) {
  const newBusiness = sum(entries.filter(isNewBusiness), (entry) => entry.amount)
  const identified = sum(clients, (row) => row.identified)
  const unidentified = roundCents(sum(clients, (row) => row.unidentified) + newBusiness)
  return {
    priorYear: sum(clients, (row) => row.priorYear),
    actualToDate: sum(clients, (row) => row.actualToDate),
    identified,
    unidentified,
    newBusiness,
    total: roundCents(identified + unidentified),
  }
}

/** What the snapshot expected through the month before `currentMonth`. Undated estimates have no month to count. */
function plannedToDate(row, currentMonth) {
  return sum(
    Object.entries(row.months || {}).filter(([month]) => month < currentMonth),
    ([, amounts]) => Object.values(amounts).reduce((total, amount) => total + amount, 0),
  )
}

export function planStatus(current, planned) {
  if (!planned) return current > 0 ? 'new' : null
  const shortfall = (planned - current) / Math.abs(planned)
  if (shortfall >= BEHIND_SHORTFALL) return 'behind'
  if (shortfall >= WATCH_SHORTFALL) return 'watch'
  return 'onTrack'
}

/**
 * Each client's working plan beside a snapshot's, keyed by client name. A client only in the snapshot shows
 * with a current plan of zero, so revenue that has dropped out is still seen.
 * @returns {Map<string, {snapshotTotal: number, change: number, plannedToDate: number, status: string|null}>}
 */
export function compareClients(clients, snapshotClients, currentMonth) {
  const current = new Map(clients.map((row) => [row.client, row]))
  const comparison = new Map()

  for (const snapshotRow of snapshotClients) {
    const total = current.get(snapshotRow.client)?.total || 0
    comparison.set(snapshotRow.client, {
      snapshotTotal: snapshotRow.total,
      change: roundCents(total - snapshotRow.total),
      plannedToDate: plannedToDate(snapshotRow, currentMonth),
      status: planStatus(total, snapshotRow.total),
    })
  }
  for (const row of clients) {
    if (comparison.has(row.client)) continue
    comparison.set(row.client, {
      snapshotTotal: 0,
      change: row.total,
      plannedToDate: 0,
      status: planStatus(row.total, 0),
    })
  }
  return comparison
}

/** Clients the snapshot had that the working plan no longer lists, as empty rows to show beside the rest. */
export function droppedClients(clients, snapshotClients) {
  const names = new Set(clients.map((row) => row.client))
  return snapshotClients
    .filter((row) => !names.has(row.client))
    .map((row) => ({
      client: row.client,
      priorYear: row.priorYear,
      identified: 0,
      unidentified: 0,
      total: 0,
      actualToDate: 0,
      ownerId: row.ownerId,
      pod: row.pod,
    }))
}

/**
 * New business grouped by pod, then by product within each pod. Estimates with no product sit in the pod's own
 * line, listed first.
 * @returns {{pod: string, total: number, products: {product: string|null, total: number, entries: object[]}[]}[]}
 */
export function newBusinessByPod(entries, pods) {
  return pods
    .map((pod) => {
      const podEntries = entries.filter((entry) => isNewBusiness(entry) && entry.pod === pod)
      const products = new Map()
      for (const entry of podEntries) {
        const key = entry.product || null
        if (!products.has(key)) products.set(key, { product: key, total: 0, entries: [] })
        const group = products.get(key)
        group.entries.push(entry)
        group.total = roundCents(group.total + entry.amount)
      }
      const sorted = [...products.values()].sort((first, second) =>
        first.product === null ? -1 : second.product === null ? 1 : first.product.localeCompare(second.product),
      )
      return { pod, total: sum(podEntries, (entry) => entry.amount), products: sorted }
    })
    .filter((group) => group.products.length)
}

/** Whether the user may change this client's notes and estimates: an admin, or its owner or project lead. */
export function canEditClient(user, row) {
  if (!user) return false
  if (user.role === 'admin') return true
  return Boolean(row) && [row.ownerId, row.projectLeadId].includes(String(user.id))
}

/** Whether the user may change this estimate, by the same rule the server applies. */
export function canEditEntry(user, entry, clientRow) {
  if (!user) return false
  if (user.role === 'admin' || entry.ownerId === String(user.id)) return true
  return Boolean(entry.client) && canEditClient(user, clientRow)
}
