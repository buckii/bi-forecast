// The five revenue types and the three client groups on Revenue by Year. One list each, because the
// summary table, the charts, the clients table and the category picker all read them.

export const REVENUE_CATEGORIES = [
  { value: 'recurring', label: 'Recurring', chartColor: '#8b5cf6' },
  { value: 'project', label: 'Project', chartColor: '#3b82f6' },
  { value: 'product', label: 'Product', chartColor: '#10b981' },
  { value: 'other', label: 'Other', chartColor: '#f59e0b' },
  { value: 'discounts', label: 'Discounts', chartColor: '#ef4444' },
]

export const CLIENT_GROUPS = [
  { value: 'new', label: 'New clients', badge: 'New', chartColor: '#ec4899' },
  { value: 'existing', label: 'Existing clients', badge: 'Existing', chartColor: '#3b82f6' },
  { value: 'unattributed', label: 'Unattributed', chartColor: '#64748b' },
]

const categoryLabels = new Map(REVENUE_CATEGORIES.map((category) => [category.value, category.label]))

export function revenueCategoryLabel(value) {
  return categoryLabels.get(value) || value
}
