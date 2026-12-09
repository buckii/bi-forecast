// Three months of transactions covering the grouping cases: an aliased name, a raw name only, no name at
// all, a shift that nets to zero across months, a client under half a dollar, and a missing amount.

const row = (type, amount, customer, clientNormalized) => ({ type, amount, customer, clientNormalized })

export const MONTH_KEYS = ['2026-01', '2026-02', '2026-03']

export const TRANSACTIONS_BY_MONTH = {
  '2026-01': [
    row('invoice', 3000, 'ACME Corp.', 'Acme'),
    row('journalEntry', -2000, 'Acme', 'Acme'),
    row('invoice', 500, 'Beta LLC'),
    row('delayedCharge', 120.25, 'Gamma'),
    row('invoice', 0.2, 'Tiny Co'),
    row('monthlyRecurring', 75),
  ],
  '2026-02': [
    row('journalEntry', 2000, 'Acme', 'Acme'),
    row('weightedSales', 333.333, 'Delta', 'Delta'),
    row('wonUnscheduled', 1000, 'Beta LLC'),
    row('invoice', undefined, 'Beta LLC'),
  ],
  '2026-03': [row('journalEntry', -400, 'Shift Co', 'Shift Co'), row('weightedSales', 333.333, 'Delta', 'Delta')],
}

export const transactionsAt = (monthKey) => TRANSACTIONS_BY_MONTH[monthKey]
