// The per-year summary on Revenue by Year.

import { CLIENT_GROUPS, REVENUE_CATEGORIES } from './revenue-categories.js'

const roundCents = (amount) => Math.round(amount * 100) / 100
const sum = (amounts) => roundCents(amounts.reduce((total, amount) => total + amount, 0))

/**
 * One year's column on the summary table. The server splits each client's revenue, so a client partway through
 * its first 12 months adds to both new and existing but is counted once, under its status.
 */
export function summarizeYear(yearData, headcount) {
  const { clients } = yearData
  const countOf = (status) => clients.filter((client) => client.status === status).length
  const newRevenue = sum(clients.map((client) => client.newRevenue))
  const existingRevenue = sum(clients.map((client) => client.total - client.newRevenue))
  // The remainder, so sub-dollar clients the server drops still count toward the year's total.
  const unattributedRevenue = roundCents(yearData.total - newRevenue - existingRevenue)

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
    newClientCount: countOf('new'),
    existingClientCount: countOf('existing'),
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
