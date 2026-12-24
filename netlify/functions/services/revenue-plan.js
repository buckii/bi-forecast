// The working revenue plan for a year: every client's six components by month, plus the unidentified revenue
// people enter by hand, plus each client's owner, project lead, pod and notes.

const { clientName, roundCents, ZERO_TOLERANCE } = require('./client-revenue.js')

// What has actually been booked: the components that are QuickBooks postings, not projections.
const ACTUAL_COMPONENTS = ['invoiced', 'journalEntries']

const hasAmount = (amount) => Math.abs(amount || 0) >= ZERO_TOLERANCE

function add(target, key, amount) {
  target[key] = (target[key] || 0) + amount
}

function emptyRow(client) {
  return { client, months: {}, undated: 0, priorYear: 0 }
}

/**
 * @param {{month: string, transactions: Record<string, object[]>}[]} months as loadYearTransactions returns them
 * @param {(client: string) => object} rowFor
 */
function addTransactions(months, rowFor) {
  for (const { month, transactions } of months) {
    for (const [component, list] of Object.entries(transactions || {})) {
      for (const transaction of list || []) {
        const row = rowFor(clientName(transaction))
        row.months[month] = row.months[month] || {}
        add(row.months[month], component, Number(transaction.amount) || 0)
      }
    }
  }
}

/** Rounds every amount to cents and adds the totals each view reads. */
function finishRow(row, currentMonth) {
  const types = {}
  const months = {}
  let actualToDate = 0

  for (const [month, amounts] of Object.entries(row.months)) {
    const rounded = {}
    for (const [component, amount] of Object.entries(amounts)) {
      const cents = roundCents(amount)
      if (!cents) continue
      rounded[component] = cents
      add(types, component, cents)
      if (month < currentMonth && ACTUAL_COMPONENTS.includes(component)) actualToDate += cents
    }
    if (Object.keys(rounded).length) months[month] = rounded
  }

  const undated = roundCents(row.undated)
  if (undated) add(types, 'unidentified', undated)

  const unidentified = roundCents(types.unidentified || 0)
  const total = roundCents(Object.values(types).reduce((sum, amount) => sum + amount, 0))
  return {
    ...row,
    months,
    undated,
    types: Object.fromEntries(Object.entries(types).map(([component, amount]) => [component, roundCents(amount)])),
    identified: roundCents(total - unidentified),
    unidentified,
    total,
    priorYear: roundCents(row.priorYear),
    actualToDate: roundCents(actualToDate),
  }
}

/** Unidentified revenue counts in its month when it has one, otherwise only in the year's total. */
function addEntry(row, entry) {
  const amount = Number(entry.amount) || 0
  if (entry.month) {
    row.months[entry.month] = row.months[entry.month] || {}
    add(row.months[entry.month], 'unidentified', amount)
  } else {
    row.undated += amount
  }
}

/**
 * Builds the plan from loaded months and saved planning data.
 *
 * Unidentified entries with a client land on that client's row. Entries without one are new business, which
 * belongs to a pod and has no row here.
 *
 * @param {object} input
 * @param {{month: string, transactions: Record<string, object[]>}[]} input.months the plan year
 * @param {{month: string, transactions: Record<string, object[]>}[]} input.priorMonths the year before
 * @param {object[]} input.clientPlans saved client_plans documents for the year
 * @param {object[]} input.entries live unidentified_revenue documents for the year
 * @param {string} input.currentMonth 'YYYY-MM'; months before it count toward actual to date
 * @returns {object[]} one row per client, largest plan first
 */
function buildPlan({ months, priorMonths, clientPlans, entries, currentMonth }) {
  const rows = new Map()
  const rowFor = (client) => {
    if (!rows.has(client)) rows.set(client, emptyRow(client))
    return rows.get(client)
  }

  addTransactions(months, rowFor)

  const priorYearRows = new Map()
  addTransactions(priorMonths, (client) => {
    if (!priorYearRows.has(client)) priorYearRows.set(client, emptyRow(client))
    return priorYearRows.get(client)
  })
  for (const [client, prior] of priorYearRows) {
    const total = Object.values(prior.months).reduce(
      (sum, amounts) => sum + Object.values(amounts).reduce((monthSum, amount) => monthSum + amount, 0),
      0,
    )
    if (hasAmount(total)) rowFor(client).priorYear = total
  }

  for (const entry of entries) {
    if (entry.client) addEntry(rowFor(entry.client), entry)
  }

  const plansByClient = new Map(clientPlans.map((plan) => [plan.client, plan]))
  for (const client of plansByClient.keys()) rowFor(client)

  const clients = [...rows.values()]
    .map((row) => {
      const plan = plansByClient.get(row.client) || {}
      return {
        ...finishRow(row, currentMonth),
        ownerId: plan.ownerId || null,
        projectLeadId: plan.projectLeadId || null,
        pod: plan.pod || null,
        notes: plan.notes || '',
        lookForGrants: Boolean(plan.lookForGrants),
      }
    })
    .filter((row) => hasAmount(row.total) || hasAmount(row.priorYear) || plansByClient.has(row.client))
    .sort((first, second) => second.total - first.total || first.client.localeCompare(second.client))

  return clients
}

module.exports = { buildPlan }
