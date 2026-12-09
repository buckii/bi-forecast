// Revenue by client over a range of months: the server's copy of src/lib/client-totals.js, plus loading the
// months within a time budget.

const { COMPONENT_NAMES } = require('./transaction-components/index.js')

// Matches the page, which leaves a cell under half a dollar blank.
const ZERO_TOLERANCE = 0.5

// Each component's transactions carry this `type`, the value src/lib/transaction-types.js filters on.
const COMPONENT_TYPES = {
  invoiced: 'invoice',
  journalEntries: 'journalEntry',
  delayedCharges: 'delayedCharge',
  monthlyRecurring: 'monthlyRecurring',
  wonUnscheduled: 'wonUnscheduled',
  weightedSales: 'weightedSales',
}
const TYPE_COMPONENTS = Object.fromEntries(Object.entries(COMPONENT_TYPES).map(([key, value]) => [value, key]))

// Sync functions get 60 seconds, a cold month takes 2 to 3.5, and an AI tool may give up sooner than Netlify.
const LOAD_BUDGET_MS = 15_000
// QuickBooks allows ten concurrent requests per company, and one month makes several.
const MONTHS_IN_FLIGHT = 2

const roundCents = (amount) => Math.round((Number(amount) || 0) * 100) / 100

function clientName(transaction) {
  return transaction.clientNormalized || transaction.customer || 'Unknown Client'
}

/** The `type` filter src/lib/client-totals.js takes, from a list of component names. */
const enabledTypesFor = (components) =>
  Object.fromEntries(COMPONENT_NAMES.map((component) => [COMPONENT_TYPES[component], components.includes(component)]))

/**
 * One row per client with an amount per month key and per component. A client whose every month is under
 * half a dollar is dropped, the same as the page.
 * @returns {{client: string, months: Record<string, number>, total: number, types: Record<string, number>}[]}
 */
function monthlyClientRows(transactionsByMonth, monthKeys, enabledTypes) {
  const rows = new Map()

  for (const monthKey of monthKeys) {
    for (const transaction of transactionsByMonth[monthKey] || []) {
      if (!enabledTypes[transaction.type]) continue
      const client = clientName(transaction)
      const amount = Number(transaction.amount) || 0
      const row = rows.get(client) || { client, months: {}, total: 0, types: {} }
      const component = TYPE_COMPONENTS[transaction.type] || transaction.type
      row.months[monthKey] = (row.months[monthKey] || 0) + amount
      row.types[component] = (row.types[component] || 0) + amount
      row.total += amount
      rows.set(client, row)
    }
  }

  return [...rows.values()].filter((row) =>
    Object.values(row.months).some((amount) => Math.abs(amount) >= ZERO_TOLERANCE),
  )
}

/**
 * Loads keys a few at a time and stops starting new ones once the budget is spent. Keys left over are
 * returned as `remaining`; a loaded month is cached, so the next call picks up where this one stopped.
 */
async function loadWithinBudget(
  keys,
  load,
  { now = Date.now, budgetMs = LOAD_BUDGET_MS, concurrency = MONTHS_IN_FLIGHT } = {},
) {
  const startedAt = now()
  const queue = [...keys]
  const loaded = {}

  const worker = async () => {
    while (queue.length && now() - startedAt < budgetMs) {
      const key = queue.shift()
      loaded[key] = await load(key)
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, queue.length) }, worker))

  const remaining = keys.filter((key) => !(key in loaded))
  return { loaded, remaining }
}

/** The answer when months are still loading: no totals, because part of a range gives wrong ones. */
const notReady = (monthKeys, remaining) => ({
  ready: false,
  loaded: monthKeys.length - remaining.length,
  remaining,
  message: 'Call again with the same arguments to continue. Months loaded so far are cached.',
})

/** Each month's transactions as one flat list, and the oldest time any of them was fetched. */
function flattenMonths(loaded) {
  const transactionsByMonth = {}
  let oldest = null
  for (const [monthKey, { transactions, fetchedAt }] of Object.entries(loaded)) {
    transactionsByMonth[monthKey] = Object.values(transactions || {}).flat()
    for (const time of Object.values(fetchedAt || {})) {
      const date = new Date(time)
      if (!oldest || date < oldest) oldest = date
    }
  }
  return { transactionsByMonth, fetchedAt: oldest && oldest.toISOString() }
}

/** A row rounded to cents, leaving out components that round to zero and months under half a dollar. */
function roundRow(row) {
  const atLeast = (amounts, minimum) =>
    Object.fromEntries(
      Object.entries(amounts)
        .map(([key, amount]) => [key, roundCents(amount)])
        .filter(([, amount]) => amount !== 0 && Math.abs(amount) >= minimum),
    )
  return {
    client: row.client,
    total: roundCents(row.total),
    types: atLeast(row.types, 0),
    months: atLeast(row.months, ZERO_TOLERANCE),
  }
}

module.exports = {
  COMPONENT_TYPES,
  TYPE_COMPONENTS,
  LOAD_BUDGET_MS,
  ZERO_TOLERANCE,
  clientName,
  enabledTypesFor,
  flattenMonths,
  loadWithinBudget,
  monthlyClientRows,
  notReady,
  roundCents,
  roundRow,
}
