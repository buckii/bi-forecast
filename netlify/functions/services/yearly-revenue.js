const REVENUE_CATEGORIES = ['recurring', 'project', 'product', 'other', 'discounts']

// First match wins, so "Recurring Income - Product" is product and "Non-recurring" is project.
const DEFAULT_CATEGORY_RULES = [
  { category: 'discounts', words: ['discount'] },
  { category: 'product', words: ['product', 'software license', 'stripe', 'channel'] },
  { category: 'project', words: ['non-recurring'] },
  { category: 'recurring', words: ['recurring'] },
  { category: 'project', words: ['project', 'hourly', 'subcontract', 'workshop'] },
]

// Matches the other summary pages, which treat anything under half a dollar as nothing.
const ZERO_TOLERANCE = 0.5
const YEAR = /^\d{4}$/
const FIRST_YEAR = 2000
const YEARS_FORWARD = 3

/** @returns {string|null} what is wrong with the year, or null when it can be fetched */
function validateYear(year, lastYear = new Date().getUTCFullYear() + YEARS_FORWARD) {
  if (!YEAR.test(year || '')) return 'year must be YYYY'
  if (Number(year) < FIRST_YEAR || Number(year) > lastYear) {
    return `year must be between ${FIRST_YEAR} and ${lastYear}`
  }
  return null
}

/** @returns {string} one of REVENUE_CATEGORIES */
function defaultCategory(accountPath) {
  const path = accountPath.toLowerCase()
  const rule = DEFAULT_CATEGORY_RULES.find(({ words }) => words.some((word) => path.includes(word)))
  return rule ? rule.category : 'other'
}

function parseAmount(value) {
  const amount = parseFloat(String(value ?? '').replace(/[,$]/g, ''))
  return Number.isFinite(amount) ? amount : 0
}

const roundCents = (amount) => Math.round(amount * 100) / 100
const emptyCategories = () => Object.fromEntries(REVENUE_CATEGORIES.map((category) => [category, 0]))
const colKey = (column) => column.MetaData?.find((meta) => meta.Name === 'ColKey')?.Value

/**
 * One entry per top-level customer. A parent with sub-customers appears as its own column, then the
 * sub-customer columns, then a "Total" column carrying the parent's id, whose amounts include them all.
 */
function customerColumns(report) {
  const columns = report?.Columns?.Column
  if (!Array.isArray(columns) || !columns.length) {
    throw new Error('Unexpected Profit and Loss report: it has no columns')
  }

  const keys = columns.map(colKey)
  const lastIndex = new Map(keys.map((key, index) => [key, index]))
  const customers = []
  let unattributedIndex = null
  let totalIndex = null

  for (let index = 0; index < columns.length; index++) {
    if (columns[index].ColType !== 'Money') continue
    const key = keys[index]
    if (key === 'total') totalIndex = index
    else if (key === 'not_specified') unattributedIndex = index
    else {
      const lastColumn = key === undefined ? index : lastIndex.get(key)
      customers.push({ name: columns[index].ColTitle, index: lastColumn })
      index = lastColumn
    }
  }

  if (totalIndex === null) throw new Error('Unexpected Profit and Loss report: it has no total column')
  return { customers, unattributedIndex, totalIndex }
}

/** Every income account that carries postings, with its full path name and its amount per column. */
function incomeAccounts(rows, parentPath = '') {
  const accounts = []
  for (const row of rows || []) {
    const isSection = row.type === 'Section'
    const colData = isSection ? row.Header?.ColData : row.ColData
    if (!Array.isArray(colData)) continue

    const name = parentPath ? `${parentPath}:${colData[0]?.value}` : colData[0]?.value
    const amounts = colData.map((cell) => parseAmount(cell.value))
    if (amounts.some(Boolean)) accounts.push({ id: colData[0]?.id || name, name, amounts })
    if (isSection) accounts.push(...incomeAccounts(row.Rows?.Row, name))
  }
  return accounts
}

function hasNoData(report) {
  const rows = report?.Rows?.Row
  const noReportData = report?.Header?.Option?.find((option) => option.Name === 'NoReportData')?.Value
  return !Array.isArray(rows) || !rows.length || noReportData === 'true'
}

/**
 * The Profit and Loss by Customer for one year, as income accounts and per-customer amounts in the
 * accounts' own column order. A year with no income returns no accounts.
 * @returns {{customers: {name: string, index: number}[], unattributedIndex: number|null, totalIndex: number,
 *   accounts: {id: string, name: string, amounts: number[]}[], quickBooksTotal: number}}
 */
function parseProfitAndLossByCustomer(report) {
  const columns = customerColumns(report)
  if (hasNoData(report)) return { ...columns, accounts: [], quickBooksTotal: 0 }

  const income = report.Rows.Row.find((row) => row.group === 'Income')
  if (!income) throw new Error('Unexpected Profit and Loss report: it has no Income section')

  return {
    ...columns,
    accounts: incomeAccounts(income.Rows?.Row),
    quickBooksTotal: parseAmount(income.Summary?.ColData?.[columns.totalIndex]?.value),
  }
}

/**
 * The year's income by account and by client. `resolveClientName` maps a QuickBooks customer name to
 * its primary client name; names that resolve alike, ignoring case, become one client.
 */
function buildYearlyRevenue(report, { overrides = {}, resolveClientName = (name) => name } = {}) {
  const { customers, unattributedIndex, totalIndex, accounts, quickBooksTotal } = parseProfitAndLossByCustomer(report)

  const categorized = accounts.map((account) => {
    const fallback = defaultCategory(account.name)
    const override = overrides[account.id]
    return {
      ...account,
      defaultCategory: fallback,
      category: REVENUE_CATEGORIES.includes(override) ? override : fallback,
    }
  })

  const sumCategories = (index) => {
    const categories = emptyCategories()
    for (const account of categorized) categories[account.category] += account.amounts[index] || 0
    return categories
  }

  const clientsByKey = new Map()
  for (const customer of customers) {
    const client = resolveClientName(customer.name) || customer.name
    const key = client.toLowerCase()
    if (!clientsByKey.has(key)) clientsByKey.set(key, { client, categories: emptyCategories() })
    const merged = clientsByKey.get(key).categories
    for (const [category, amount] of Object.entries(sumCategories(customer.index))) merged[category] += amount
  }

  const finish = (categories) => {
    const rounded = Object.fromEntries(
      Object.entries(categories).map(([category, amount]) => [category, roundCents(amount)]),
    )
    return {
      total: roundCents(Object.values(categories).reduce((sum, amount) => sum + amount, 0)),
      categories: rounded,
    }
  }

  const clients = [...clientsByKey.values()]
    .filter(({ categories }) => Object.values(categories).some((amount) => Math.abs(amount) >= ZERO_TOLERANCE))
    .map(({ client, categories }) => ({ client, ...finish(categories) }))
    .sort((a, b) => b.total - a.total)

  const total = roundCents(accounts.reduce((sum, account) => sum + (account.amounts[totalIndex] || 0), 0))

  return {
    total,
    quickBooksTotal: roundCents(quickBooksTotal),
    accounts: categorized.map(({ id, name, category, defaultCategory: fallback, amounts }) => ({
      id,
      name,
      category,
      defaultCategory: fallback,
      total: roundCents(amounts[totalIndex] || 0),
    })),
    clients,
    unattributed: finish(unattributedIndex === null ? emptyCategories() : sumCategories(unattributedIndex)),
  }
}

module.exports = {
  REVENUE_CATEGORIES,
  buildYearlyRevenue,
  defaultCategory,
  parseProfitAndLossByCustomer,
  validateYear,
}
