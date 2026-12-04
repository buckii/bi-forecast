// New-versus-existing clients and the per-year summary on Revenue by Year.

import { CLIENT_GROUPS, REVENUE_CATEGORIES } from './revenue-categories.js'

// Matches the server, which treats anything under half a dollar as nothing.
const ZERO_TOLERANCE = 0.5

const roundCents = (amount) => Math.round(amount * 100) / 100
const sum = (amounts) => roundCents(amounts.reduce((total, amount) => total + amount, 0))

/**
 * Each client tagged `new` or `existing`. A client is existing in a year when it brought in revenue
 * the calendar year before. Null until the prior year has loaded, so nobody is called new by default.
 */
export function classifyClients(yearData, priorYearData) {
  if (!yearData || !priorYearData) return null

  const priorClients = new Set(
    priorYearData.clients
      .filter((client) => client.total >= ZERO_TOLERANCE)
      .map((client) => client.client.toLowerCase()),
  )
  return yearData.clients.map((client) => ({
    ...client,
    status: priorClients.has(client.client.toLowerCase()) ? 'existing' : 'new',
  }))
}

/** One year's column on the summary table. New and existing are null until the prior year has loaded. */
export function summarizeYear(yearData, priorYearData, headcount) {
  const classified = classifyClients(yearData, priorYearData)
  const ofStatus = (status) => classified?.filter((client) => client.status === status) ?? null
  const newClients = ofStatus('new')
  const existingClients = ofStatus('existing')

  const newRevenue = newClients && sum(newClients.map((client) => client.total))
  const existingRevenue = existingClients && sum(existingClients.map((client) => client.total))
  // The remainder, so sub-dollar clients the server drops still count toward the year's total.
  const unattributedRevenue = classified
    ? roundCents(yearData.total - newRevenue - existingRevenue)
    : yearData.unattributed.total

  const categories = Object.fromEntries(
    REVENUE_CATEGORIES.map(({ value }) => [
      value,
      sum(yearData.accounts.filter((account) => account.category === value).map((account) => account.total)),
    ]),
  )

  const hasHeadcount = Number.isFinite(headcount) && headcount > 0
  return {
    year: yearData.year,
    total: yearData.total,
    newRevenue,
    existingRevenue,
    unattributedRevenue,
    newClientCount: newClients?.length ?? null,
    existingClientCount: existingClients?.length ?? null,
    categories,
    headcount: hasHeadcount ? headcount : null,
    revenuePerEmployee: hasHeadcount ? yearData.total / headcount : null,
  }
}

/** The overrides object after picking `category` for an account: picking its default removes the override. */
export function nextCategoryOverrides(overrides, account, category) {
  const next = { ...overrides }
  if (category === account.defaultCategory) delete next[account.id]
  else next[account.id] = category
  return next
}

/**
 * The stored headcounts with the displayed years' inputs laid over them. Years outside the range
 * are kept; an emptied input removes its year.
 */
export function mergeHeadcounts(stored, drafts) {
  const merged = { ...stored }
  for (const [year, draft] of Object.entries(drafts)) {
    const headcount = parseFloat(draft)
    if (Number.isFinite(headcount)) merged[year] = headcount
    else delete merged[year]
  }
  return merged
}

/** Percent change from the prior year's total, or null without one to compare against. */
export function growthPercent(total, priorTotal) {
  if (!Number.isFinite(priorTotal) || !priorTotal) return null
  return ((total - priorTotal) / Math.abs(priorTotal)) * 100
}

/**
 * The summary table's rows, grouped under their headings. Each row reads its value from a year's
 * column ({ summary, growth }); `share` rows also show the value as a share of the year's total.
 */
export function summaryRowGroups(categories) {
  return [
    {
      heading: 'Clients',
      rows: [
        ...CLIENT_GROUPS.map((group) => ({
          label: group.label,
          kind: 'money',
          share: true,
          value: ({ summary }) => summary[`${group.value}Revenue`],
        })),
        { label: 'New client count', kind: 'count', value: ({ summary }) => summary.newClientCount },
        { label: 'Existing client count', kind: 'count', value: ({ summary }) => summary.existingClientCount },
      ],
    },
    {
      heading: 'Type',
      rows: categories.map((category) => ({
        label: category.label,
        kind: 'money',
        share: true,
        value: ({ summary }) => summary.categories[category.value],
      })),
    },
    {
      heading: 'Total',
      rows: [
        { label: 'Total revenue', kind: 'money', strong: true, value: ({ summary }) => summary.total },
        { label: 'Growth vs prior year', kind: 'growth', value: ({ growth }) => growth },
        { label: 'Headcount', kind: 'headcount', value: ({ summary }) => summary.headcount },
        { label: 'Revenue per employee', kind: 'money', value: ({ summary }) => summary.revenuePerEmployee },
      ],
    },
  ]
}
