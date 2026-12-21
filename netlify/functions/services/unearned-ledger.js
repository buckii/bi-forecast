// Nets every deferral against its recognitions, per client, across every date the General Ledger holds, future
// ones included. Unearned revenue is resolved when everything scheduled leaves nothing behind.

const UNATTRIBUTED = 'Unattributed'
const ACCOUNT_CLIENT_SUFFIX = /\s*-?\s*unearned\s+rev\w*\s*(\(deleted\))?\s*-?\s*/i
const SERIES_NOISE = [
  /\s*-\s*deferral\s*\(\d+\s+months?\)/g,
  /\s*-?\s*\(?month\s+\d+\s+of\s+\d+\)?/g,
  /\bmonthly\s+share\s+of\b/g,
  /\bmonthly\s+share\b/g,
]

// How far apart a deferral and its recognitions can sit: a year's spread within one description, a quarter across two.
const SAME_SERIES_WINDOW_DAYS = 400
const ANY_SERIES_WINDOW_DAYS = 120
// Caps the search for a set of offsetting lines, which only a client with hundreds of open lines would reach.
const SEARCH_BUDGET = 20_000

const toCents = (amount) => Math.round(amount * 100)

/** Lines from a GeneralLedger report, amounts positive for a credit (money deferred). */
function parseGeneralLedger(report) {
  const columns = (report.Columns?.Column || []).map((column) => column.ColType)
  const at = (row, type) => row.ColData[columns.indexOf(type)] || {}
  const lines = []

  const walk = (rows) => {
    for (const row of rows) {
      if (row.Rows?.Row) walk(row.Rows.Row)
      if (row.type !== 'Data' || !row.ColData) continue
      lines.push({
        txnId: at(row, 'txn_type').id || '',
        txnType: at(row, 'txn_type').value || '',
        date: at(row, 'tx_date').value,
        description: at(row, 'memo').value || '',
        accountId: at(row, 'account_name').id || '',
        accountName: at(row, 'account_name').value || '',
        cents: toCents(Number(at(row, 'subt_nat_amount').value || 0)),
      })
    }
  }

  walk(report.Rows?.Row || [])
  return lines
}

/** "243 Unearned Revenue:Opportunity Port Unearned Revenue" is the report's name for the sub-account. */
function shortAccountName(accountName) {
  return accountName.split(':').at(-1)
}

/** A client sub-account names its client: "Opportunity Port Unearned Revenue" is Opportunity Port. */
function clientFromAccountName(accountName) {
  const client = shortAccountName(accountName).replace(ACCOUNT_CLIENT_SUFFIX, ' ').trim()
  return client || null
}

/** What a spread's deferral and its monthly recognitions have in common. */
function seriesKey(description) {
  const lower = description.toLowerCase()
  return SERIES_NOISE.reduce((text, pattern) => text.replace(pattern, ' '), lower)
    .replace(/[^a-z0-9.]+/g, ' ')
    .trim()
}

function groupBy(items, keyOf) {
  const groups = new Map()
  for (const item of items) {
    const key = keyOf(item)
    groups.set(key, [...(groups.get(key) || []), item])
  }
  return groups
}

const sumCents = (lines) => lines.reduce((total, line) => total + line.cents, 0)

function daysApart(first, second) {
  return Math.abs(Date.parse(first) - Date.parse(second)) / 86_400_000
}

/** The fewest-steps set of offsetting lines, nearest in date first, that exactly cancels the anchor; null if none. */
function findOffsettingSet(anchor, candidates) {
  const target = -anchor.cents
  const ordered = candidates
    .filter((line) => Math.sign(line.cents) === Math.sign(target))
    .toSorted((a, b) => daysApart(a.date, anchor.date) - daysApart(b.date, anchor.date))
  let budget = SEARCH_BUDGET

  const search = (start, remaining, chosen) => {
    if (remaining === 0) return chosen
    for (let i = start; i < ordered.length && budget-- > 0; i++) {
      const next = remaining - ordered[i].cents
      if (Math.sign(next) === -Math.sign(target)) continue
      const found = search(i + 1, next, [...chosen, ordered[i]])
      if (found) return found
    }
    return null
  }

  return search(0, target, [])
}

/** Lines accounted for by a zero-net series, or by a set of opposite lines that cancels one exactly. */
function findMatchedLines(lines) {
  const matched = new Set()
  const unmatched = () => lines.filter((line) => !matched.has(line))

  const matchZeroSeries = () => {
    for (const series of groupBy(unmatched(), (line) => seriesKey(line.description)).values()) {
      if (series.length > 1 && sumCents(series) === 0) series.forEach((line) => matched.add(line))
    }
  }

  const matchOffsets = (isCandidate) => {
    for (const anchor of unmatched()) {
      if (matched.has(anchor)) continue
      const candidates = unmatched().filter((line) => line !== anchor && isCandidate(anchor, line))
      const offsets = findOffsettingSet(anchor, candidates)
      if (offsets) [anchor, ...offsets].forEach((line) => matched.add(line))
    }
  }

  matchZeroSeries()
  matchOffsets(
    (anchor, line) =>
      seriesKey(anchor.description) === seriesKey(line.description) &&
      daysApart(anchor.date, line.date) <= SAME_SERIES_WINDOW_DAYS,
  )
  matchOffsets((anchor, line) => daysApart(anchor.date, line.date) <= ANY_SERIES_WINDOW_DAYS)
  return matched
}

function lineView(line, { matched, today, isSubAccount }) {
  return {
    txnId: line.txnId,
    date: line.date,
    description: line.description,
    subAccountName: isSubAccount(line) ? shortAccountName(line.accountName) : null,
    amount: line.cents / 100,
    isFuture: line.date > today,
    isMatched: matched,
  }
}

function clientView(client, lines, { today, isSubAccount }) {
  const netCents = sumCents(lines)
  const matched = netCents === 0 ? new Set(lines) : findMatchedLines(lines)
  const sorted = lines.toSorted((a, b) => a.date.localeCompare(b.date) || a.txnId.localeCompare(b.txnId))

  return {
    client,
    net: netCents / 100,
    isResolved: netCents === 0,
    lineCount: lines.length,
    unmatchedCount: lines.length - matched.size,
    firstDate: sorted[0].date,
    lastDate: sorted.at(-1).date,
    lines: sorted.map((line) => lineView(line, { matched: matched.has(line), today, isSubAccount })),
  }
}

/**
 * @param {object[]} lines from parseGeneralLedger
 * @param {{ clientFor: (line: object) => string|null, today: string, isSubAccount?: (line: object) => boolean }} options
 */
function buildUnearnedLedger(lines, { clientFor, today, isSubAccount = () => false }) {
  const byClient = groupBy(lines, (line) => clientFor(line) || UNATTRIBUTED)
  const clients = [...byClient]
    .map(([client, clientLines]) => clientView(client, clientLines, { today, isSubAccount }))
    .sort(
      (a, b) => a.isResolved - b.isResolved || Math.abs(b.net) - Math.abs(a.net) || a.client.localeCompare(b.client),
    )

  const netCents = sumCents(lines)
  const heldTodayCents = sumCents(lines.filter((line) => line.date <= today))
  const unresolvedCount = clients.filter((client) => !client.isResolved).length

  return {
    summary: {
      net: netCents / 100,
      heldToday: heldTodayCents / 100,
      scheduled: (netCents - heldTodayCents) / 100,
      isResolved: netCents === 0 && unresolvedCount === 0,
      clientCount: clients.length,
      unresolvedCount,
      lineCount: lines.length,
    },
    clients,
  }
}

module.exports = { parseGeneralLedger, clientFromAccountName, seriesKey, findMatchedLines, buildUnearnedLedger }
