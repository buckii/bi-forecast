import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'

vi.mock('vue-router', () => ({
  useRoute: () => ({ query: {}, params: {} }),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}))

vi.mock('chart.js', () => {
  const Chart = vi.fn(() => ({ destroy: vi.fn(), update: vi.fn(), toBase64Image: vi.fn() }))
  Chart.register = vi.fn()
  return { Chart, registerables: [] }
})

vi.mock('../../stores/auth', () => ({
  useAuthStore: () => ({ token: 'test-token', company: { settings: { pricePerPoint: 550 } } }),
}))

vi.mock('../../stores/revenue', () => ({
  useRevenueStore: () => ({ includeWeightedSales: true, revenueData: [], balances: {} }),
}))

import AiToolsCard from '../AiToolsCard.vue'
import AsOfDateSelector from '../AsOfDateSelector.vue'
import ComboBox from '../ComboBox.vue'
import EstimateTray from '../EstimateTray.vue'
import NewBusinessCard from '../NewBusinessCard.vue'
import ClientTransactionRow from '../ClientTransactionRow.vue'
import JournalEntryBulkEditModal from '../JournalEntryBulkEditModal.vue'
import JournalEntryCreateModal from '../JournalEntryCreateModal.vue'
import JournalEntryDetailModal from '../JournalEntryDetailModal.vue'
import JournalEntryPair from '../JournalEntryPair.vue'
import PaymentModal from '../PaymentModal.vue'
import PlanClientsTable from '../PlanClientsTable.vue'
import PlanClientTray from '../PlanClientTray.vue'
import PlanGoalTray from '../PlanGoalTray.vue'
import PlanSnapshotTray from '../PlanSnapshotTray.vue'
import StackedYearChart from '../StackedYearChart.vue'
import StatusModal from '../StatusModal.vue'
import ToastContainer from '../ToastContainer.vue'
import YearClientsTable from '../YearClientsTable.vue'
import YearlySummaryTable from '../YearlySummaryTable.vue'

const entry = {
  Id: '1',
  TxnDate: '2026-09-01',
  PrivateNote: 'Revenue spreading - Acme',
  Line: [
    {
      Amount: 450,
      Description: 'Acme',
      JournalEntryLineDetail: { PostingType: 'Debit', AccountRef: { name: 'Unearned Revenue', value: '246' } },
    },
  ],
}

const users = [{ id: 'u1', name: 'Noel', email: 'noel@example.com' }]
const usersById = new Map(users.map((user) => [user.id, user]))
const planRow = {
  client: 'Acme',
  priorYear: 900,
  identified: 1000,
  unidentified: 500,
  total: 1500,
  actualToDate: 200,
  types: { invoiced: 1000, unidentified: 500 },
  ownerId: 'u1',
  pod: 'Support',
}
const productEntry = {
  id: 'e1',
  client: null,
  pod: 'Product',
  product: 'Kiosk',
  amount: 5000,
  month: null,
  ownerId: 'u1',
}
const save = async () => {}

const components = [
  ['AiToolsCard', AiToolsCard, {}],
  ['ComboBox', ComboBox, { modelValue: 'u1', options: [{ value: 'u1', label: 'Noel' }], label: 'Owner' }],
  [
    'EstimateTray',
    EstimateTray,
    {
      open: true,
      entry: productEntry,
      year: 2027,
      pods: ['Product'],
      products: ['Kiosk'],
      users,
      currentUserId: 'u1',
      canEdit: true,
      onSave: save,
      onDelete: save,
    },
  ],
  ['NewBusinessCard', NewBusinessCard, { entries: [productEntry], pods: ['Product'], usersById }],
  [
    'PlanClientsTable',
    PlanClientsTable,
    {
      rows: [planRow],
      comparison: new Map([['Acme', { snapshotTotal: 2000, change: -500, status: 'behind' }]]),
      usersById,
    },
  ],
  [
    'PlanClientTray',
    PlanClientTray,
    {
      row: planRow,
      entries: [],
      year: 2027,
      pods: ['Support'],
      users,
      usersById,
      isAdmin: true,
      canEdit: true,
      onSave: save,
    },
  ],
  ['PlanGoalTray', PlanGoalTray, { open: true, year: 2027, goal: { revenue: 3000000, netMargin: 30 }, onSave: save }],
  ['PlanSnapshotTray', PlanSnapshotTray, { open: true, year: 2027, onSave: save }],
  ['AsOfDateSelector', AsOfDateSelector, { modelValue: '2026-09-01' }],
  [
    'ClientTransactionRow',
    ClientTransactionRow,
    { transaction: { id: '1', type: 'weightedSales', amount: 500, date: '2026-10-30', details: { totalValue: 4000 } } },
  ],
  ['JournalEntryBulkEditModal', JournalEntryBulkEditModal, { isOpen: false, entryId: null }],
  ['JournalEntryCreateModal', JournalEntryCreateModal, { isOpen: false }],
  ['JournalEntryDetailModal', JournalEntryDetailModal, { isOpen: false, entry }],
  [
    'JournalEntryPair',
    JournalEntryPair,
    {
      pair: {
        pairId: '1-2',
        amount: 450,
        description: 'Acme',
        debitEntry: entry,
        creditEntry: entry,
        netEffect: { fromMonth: '2026-09', toMonth: '2026-10', amount: 450 },
      },
    },
  ],
  ['PaymentModal', PaymentModal, { isOpen: false, invoice: { balance: 100, customerName: 'Acme' } }],
  [
    'StackedYearChart',
    StackedYearChart,
    { title: 'Revenue by type', years: [2025, 2026], series: [{ label: 'Project', color: '#000', values: [1, null] }] },
  ],
  ['StatusModal', StatusModal, { show: false, state: 'loading' }],
  ['ToastContainer', ToastContainer, {}],
  [
    'YearClientsTable',
    YearClientsTable,
    {
      clients: [{ client: 'Acme', status: 'new', total: 100, newRevenue: 100, categories: { project: 100 } }],
      categories: [{ value: 'project', label: 'Project' }],
    },
  ],
  [
    'YearlySummaryTable',
    YearlySummaryTable,
    {
      columns: [
        { year: 2025, loading: true, error: '', priorLoading: true, summary: null, growth: null },
        {
          year: 2026,
          loading: false,
          error: '',
          priorLoading: false,
          growth: 12.5,
          summary: {
            total: 100,
            newRevenue: 40,
            existingRevenue: 50,
            unattributedRevenue: 10,
            newClientCount: 1,
            existingClientCount: 2,
            categories: { project: 100 },
            headcount: null,
            revenuePerEmployee: null,
          },
        },
      ],
      categories: [{ value: 'project', label: 'Project' }],
      headcounts: { 2025: '', 2026: '4.5' },
      currentYear: 2026,
    },
  ],
]

describe('components mount', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    global.fetch = vi.fn(async () => ({ ok: true, json: async () => ({ data: {} }) }))
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  it.each(components)('%s renders without throwing', (_name, component, props) => {
    expect(() => mount(component, { props, global: { plugins: [createPinia()] } })).not.toThrow()
  })
})
