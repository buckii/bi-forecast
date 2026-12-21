// The read-only reports behind the MCP tools: revenue by client, a comparison of two ranges, one client's
// transactions, and revenue by year. Arguments arrive already checked.

const { ACTUAL, scenarioEcho } = require('./deal-scenarios.js')
const { loadMonthTransactions } = require('./month-transactions.js')
const {
  TYPE_COMPONENTS,
  clientName,
  enabledTypesFor,
  flattenMonths,
  loadWithinBudget,
  monthlyClientRows,
  notReady,
  roundCents,
  roundRow,
} = require('./client-revenue.js')
const { compareClients, matchKey } = require('./client-compare.js')
const { clipText, fitToSize, section } = require('./mcp-answers.js')
const { loadYearlyRevenue, summarizeYear } = require('./yearly-summary.js')

// A refresh refetches only months older than this, so a follow-up call continues instead of starting over.
const REFRESH_WINDOW_MS = 10 * 60 * 1000
const YEARS_IN_FLIGHT = 4
const MAX_SIMILAR = 10

const byMonthThenDate = (left, right) =>
  left.month.localeCompare(right.month) || String(left.date || '').localeCompare(String(right.date || ''))

/** Loads every month in `monthKeys`, or says which are still to come. */
async function loadRange(
  company,
  monthKeys,
  { refresh = false, scenario = ACTUAL, loadMonth, now = Date.now, budgetMs } = {},
) {
  const staleBefore = refresh ? new Date(now() - REFRESH_WINDOW_MS) : null
  const load = loadMonth || ((month) => loadMonthTransactions(company._id, month, { staleBefore, scenario }))
  const { loaded, remaining } = await loadWithinBudget(monthKeys, load, { now, budgetMs })
  return remaining.length ? { pending: notReady(monthKeys, remaining) } : flattenMonths(loaded)
}

const rangeOf = (months) => ({ start: months[0], end: months[months.length - 1] })

async function revenueByClient(company, { months, components, minTotal, limit, offset, refresh, scenario }, options) {
  const range = await loadRange(company, months, { ...options, refresh, scenario })
  if (range.pending) return range.pending

  const rows = monthlyClientRows(range.transactionsByMonth, months, enabledTypesFor(components))
    .map(roundRow)
    .filter((row) => minTotal === null || row.total >= minTotal)
    .sort((left, right) => right.total - left.total)

  const clients = section(rows, {
    limit,
    offset,
    more: (next) => `Pass offset: ${next} for the next clients, or a higher limit (up to 500).`,
  })
  const answer = {
    ready: true,
    ...rangeOf(months),
    types: components,
    ...scenarioEcho(scenario),
    fetched_at: range.fetchedAt,
    revenue_total: roundCents(rows.reduce((sum, row) => sum + row.total, 0)),
    clients,
  }
  return fitToSize(answer, [clients])
}

async function compareClientRanges(company, { a, b, threshold, limit }, options) {
  const monthKeys = [...new Set([...a.months, ...b.months])].sort()
  const range = await loadRange(company, monthKeys, options)
  if (range.pending) return range.pending

  const rowsFor = ({ months, components }) =>
    monthlyClientRows(range.transactionsByMonth, months, enabledTypesFor(components))
  const { missingInB, onlyInB, inBoth } = compareClients(rowsFor(a), rowsFor(b), threshold)
  const list = (rows, name) =>
    section(rows, { limit, offset: 0, more: () => `${name} has more; pass a higher limit (up to 500).` })
  const lists = [list(missingInB, 'missing_in_b'), list(onlyInB, 'only_in_b'), list(inBoth, 'in_both')]

  const answer = {
    ready: true,
    a: { ...rangeOf(a.months), types: a.components },
    b: { ...rangeOf(b.months), types: b.components },
    threshold,
    fetched_at: range.fetchedAt,
    missing_in_b: lists[0],
    only_in_b: lists[1],
    in_both: lists[2],
  }
  return fitToSize(answer, lists)
}

async function clientDetail(company, { client, months, components, limit, offset, scenario }, options) {
  const range = await loadRange(company, months, { ...options, scenario })
  if (range.pending) return range.pending

  const enabled = enabledTypesFor(components)
  const wanted = matchKey(client)
  const names = new Set()
  const rows = []

  for (const month of months) {
    for (const transaction of range.transactionsByMonth[month] || []) {
      if (!enabled[transaction.type]) continue
      const name = clientName(transaction)
      names.add(name)
      if (matchKey(name) !== wanted) continue
      rows.push({
        month,
        type: TYPE_COMPONENTS[transaction.type] || transaction.type,
        amount: roundCents(transaction.amount),
        date: transaction.date || null,
        description: clipText(transaction.description) || null,
        ...(transaction.docNumber && { doc_number: String(transaction.docNumber) }),
        ...(transaction.details?.probabilityDisplay && { probability: transaction.details.probabilityDisplay }),
      })
    }
  }
  rows.sort(byMonthThenDate)

  const transactions = section(rows, {
    limit,
    offset,
    more: (next) => `Pass offset: ${next} for the next transactions, or a higher limit (up to 500).`,
  })
  const answer = {
    ready: true,
    client,
    ...rangeOf(months),
    types: components,
    ...scenarioEcho(scenario),
    fetched_at: range.fetchedAt,
    revenue_total: roundCents(rows.reduce((sum, row) => sum + row.amount, 0)),
    transactions,
  }
  if (!rows.length) {
    answer.similar = [...names].filter((name) => name.toLowerCase().includes(wanted)).slice(0, MAX_SIMILAR)
    answer.message = 'No transactions for that client name in this range. similar lists names that contain it.'
  }
  return fitToSize(answer, [transactions])
}

async function revenueByYear(company, { startYear, endYear, clientLimit }, { loadYear } = {}) {
  const load = loadYear || ((year) => loadYearlyRevenue(company, year))
  const years = Array.from({ length: endYear - startYear + 1 }, (_, index) => startYear + index)
  const { loaded } = await loadWithinBudget(years, load, { budgetMs: Infinity, concurrency: YEARS_IN_FLIGHT })

  const lists = []
  const summaries = years.map((year) => {
    const summary = summarizeYear(loaded[year])
    const clients = section(summary.clients, {
      limit: clientLimit,
      more: () => 'Pass a higher client_limit (up to 500), or a narrower year range.',
    })
    lists.push(clients)
    return {
      year,
      total: summary.total,
      quickbooks_total: summary.quickBooksTotal,
      by_type: summary.byType,
      new_clients: summary.newClients,
      existing_clients: summary.existingClients,
      unattributed: summary.unattributed,
      clients,
    }
  })
  const fetchedTimes = years.map((year) => loaded[year].fetchedAt).sort()

  const answer = {
    start: `${startYear}-01`,
    end: `${endYear}-12`,
    fetched_at: fetchedTimes[0],
    report_basis: loaded[endYear].reportBasis,
    years: summaries,
  }
  return fitToSize(answer, lists)
}

module.exports = { clientDetail, compareClientRanges, revenueByClient, revenueByYear }
