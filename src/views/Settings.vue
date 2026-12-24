<template>
  <AppLayout>
    <div class="space-y-6">
      <h1 class="text-2xl font-bold text-gray-900 dark:text-gray-100">Settings</h1>

      <!-- Company Information -->
      <div class="card">
        <div class="flex items-center justify-between mb-4">
          <h2 class="text-lg font-semibold text-gray-900 dark:text-gray-100">Company Information</h2>
          <button @click="editingCompany = !editingCompany" class="btn-secondary text-sm">
            {{ editingCompany ? 'Cancel' : 'Edit' }}
          </button>
        </div>

        <div v-if="!editingCompany" class="space-y-4">
          <div>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300">Company Name</label>
            <p class="mt-1 text-sm text-gray-900 dark:text-gray-100">{{ company?.name || 'N/A' }}</p>
          </div>
          <div>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300">Domain</label>
            <p class="mt-1 text-sm text-gray-900 dark:text-gray-100">{{ company?.domain || 'N/A' }}</p>
          </div>
          <div>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300">First Year</label>
            <p class="mt-1 text-sm text-gray-900 dark:text-gray-100">{{ company?.settings?.firstYear || 'Not set' }}</p>
            <p class="text-xs text-gray-500 dark:text-gray-400">
              Where Revenue by Year and All Years on Revenue by Client start
            </p>
          </div>
        </div>

        <div v-else class="space-y-4">
          <div>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300">Company Name</label>
            <input type="text" v-model="editableCompanyName" class="input mt-1" placeholder="Enter company name" />
          </div>
          <div>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300">Domain</label>
            <p class="mt-1 text-sm text-gray-500 dark:text-gray-400">{{ company?.domain || 'N/A' }}</p>
            <p class="text-xs text-gray-400">Domain cannot be changed as it's linked to your Google account</p>
          </div>
          <div>
            <label for="first-year" class="block text-sm font-medium text-gray-700 dark:text-gray-300"
              >First Year</label
            >
            <input
              id="first-year"
              type="number"
              v-model.number="editableFirstYear"
              class="input mt-1"
              placeholder="2009"
              min="2001"
              step="1"
            />
            <p class="text-xs text-gray-500 dark:text-gray-400 mt-1">
              Where Revenue by Year and All Years on Revenue by Client start
            </p>
          </div>
          <div class="flex justify-end space-x-3">
            <button @click="editingCompany = false" class="btn-secondary">Cancel</button>
            <button @click="saveCompanyInfo" class="btn-primary">Save Changes</button>
          </div>
        </div>
      </div>

      <!-- Appearance Settings -->
      <div class="card">
        <h2 class="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-4">Appearance</h2>
        <label class="flex items-center cursor-pointer">
          <input
            type="checkbox"
            v-model="isDarkMode"
            @change="toggleDarkMode"
            class="rounded border-gray-300 text-primary-600 shadow-sm focus:border-primary-500 focus:ring focus:ring-primary-200 focus:ring-opacity-50"
          />
          <span class="ml-2 text-gray-700 dark:text-gray-300">Dark mode</span>
        </label>
      </div>

      <!-- API Connections -->
      <div class="card">
        <h2 class="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-4">API Connections</h2>
        <div class="space-y-4">
          <!-- QuickBooks Online -->
          <div class="flex items-center justify-between p-4 border dark:border-gray-600 rounded-lg">
            <div>
              <h3 class="font-medium text-gray-900 dark:text-gray-100">QuickBooks Online</h3>
              <p class="text-sm text-gray-500 dark:text-gray-400">
                Connect to sync invoices, journal entries, and delayed charges
              </p>
            </div>
            <div class="flex items-center space-x-3">
              <span class="text-sm" :class="qboConnected ? 'text-green-600' : 'text-gray-500'">
                {{ qboConnected ? 'Connected' : 'Not Connected' }}
              </span>
              <button
                @click="qboConnected ? disconnectQBO() : connectQBO()"
                :class="qboConnected ? 'btn-secondary' : 'btn-primary'"
              >
                {{ qboConnected ? 'Disconnect' : 'Connect' }}
              </button>
            </div>
          </div>

          <!-- Pipedrive -->
          <div class="flex items-center justify-between p-4 border dark:border-gray-600 rounded-lg">
            <div>
              <h3 class="font-medium text-gray-900 dark:text-gray-100">Pipedrive</h3>
              <p class="text-sm text-gray-500 dark:text-gray-400">Connect to sync deals and pipeline data</p>
            </div>
            <div class="flex items-center space-x-3">
              <span class="text-sm" :class="pipedriveConnected ? 'text-green-600' : 'text-gray-500'">
                {{ pipedriveConnected ? 'Connected' : 'Not Connected' }}
              </span>
              <button
                @click="pipedriveConnected ? (showPipedriveModal = false) : (showPipedriveModal = true)"
                :class="pipedriveConnected ? 'btn-secondary' : 'btn-primary'"
              >
                {{ pipedriveConnected ? 'Update' : 'Connect' }}
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- Journal Entry Accounts -->
      <div class="card">
        <div class="flex items-center justify-between mb-4">
          <div>
            <h2 class="text-lg font-semibold text-gray-900 dark:text-gray-100">Journal Entry Accounts</h2>
            <p class="text-sm text-gray-500 dark:text-gray-400 mt-1">
              Configure default QuickBooks accounts for journal entry creation
            </p>
          </div>
          <button @click="editingJournalAccounts = !editingJournalAccounts" class="btn-secondary text-sm">
            {{ editingJournalAccounts ? 'Cancel' : 'Edit' }}
          </button>
        </div>

        <div v-if="loadingJournalAccounts" class="text-center py-8">
          <div class="animate-spin h-8 w-8 border-4 border-primary-600 border-t-transparent rounded-full mx-auto"></div>
          <p class="text-sm text-gray-500 dark:text-gray-400 mt-2">Loading accounts...</p>
        </div>

        <div v-else-if="!editingJournalAccounts" class="space-y-4">
          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300">Unearned Revenue Account</label>
              <p class="mt-1 text-sm text-gray-900 dark:text-gray-100">
                {{
                  journalAccounts.unearnedRevenue
                    ? getAccountName(journalAccounts.unearnedRevenue, 'unearned')
                    : 'Not configured'
                }}
              </p>
            </div>
            <div>
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300">Project Income - Points</label>
              <p class="mt-1 text-sm text-gray-900 dark:text-gray-100">
                {{
                  journalAccounts.projectIncomePoints
                    ? getAccountName(journalAccounts.projectIncomePoints, 'revenue')
                    : 'Not configured'
                }}
              </p>
            </div>
            <div>
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300"
                >Recurring Income - Support</label
              >
              <p class="mt-1 text-sm text-gray-900 dark:text-gray-100">
                {{
                  journalAccounts.recurringIncomeSupport
                    ? getAccountName(journalAccounts.recurringIncomeSupport, 'revenue')
                    : 'Not configured'
                }}
              </p>
            </div>
            <div>
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300"
                >Recurring Income - Points</label
              >
              <p class="mt-1 text-sm text-gray-900 dark:text-gray-100">
                {{
                  journalAccounts.recurringIncomePoints
                    ? getAccountName(journalAccounts.recurringIncomePoints, 'revenue')
                    : 'Not configured'
                }}
              </p>
            </div>
          </div>
        </div>

        <div v-else class="space-y-4">
          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300">Unearned Revenue Account</label>
              <select v-model="editableJournalAccounts.unearnedRevenue" class="input mt-1">
                <option value="">Select account...</option>
                <option v-for="account in availableUnearnedAccounts" :key="account.value" :value="account.value">
                  {{ account.fullyQualifiedName }} (#{{ account.value }})
                </option>
              </select>
            </div>
            <div>
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300">Project Income - Points</label>
              <select v-model="editableJournalAccounts.projectIncomePoints" class="input mt-1">
                <option value="">Select account...</option>
                <option v-for="account in availableRevenueAccounts" :key="account.value" :value="account.value">
                  {{ account.fullyQualifiedName }} (#{{ account.value }})
                </option>
              </select>
            </div>
            <div>
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300"
                >Recurring Income - Support</label
              >
              <select v-model="editableJournalAccounts.recurringIncomeSupport" class="input mt-1">
                <option value="">Select account...</option>
                <option v-for="account in availableRevenueAccounts" :key="account.value" :value="account.value">
                  {{ account.fullyQualifiedName }} (#{{ account.value }})
                </option>
              </select>
            </div>
            <div>
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300"
                >Recurring Income - Points</label
              >
              <select v-model="editableJournalAccounts.recurringIncomePoints" class="input mt-1">
                <option value="">Select account...</option>
                <option v-for="account in availableRevenueAccounts" :key="account.value" :value="account.value">
                  {{ account.fullyQualifiedName }} (#{{ account.value }})
                </option>
              </select>
            </div>
          </div>
          <div class="flex justify-end space-x-3">
            <button @click="cancelJournalAccountsEdit" class="btn-secondary">Cancel</button>
            <button @click="saveJournalAccounts" class="btn-primary">Save Changes</button>
          </div>
        </div>
      </div>

      <!-- Financial Settings -->
      <div class="card">
        <div class="flex items-center justify-between mb-4">
          <h2 class="text-lg font-semibold text-gray-900 dark:text-gray-100">Financial Settings</h2>
          <button @click="editingFinancials = !editingFinancials" class="btn-secondary text-sm">
            {{ editingFinancials ? 'Cancel' : 'Edit' }}
          </button>
        </div>

        <div v-if="!editingFinancials" class="space-y-4">
          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300">Target Net Margin</label>
              <p class="mt-1 text-sm text-gray-900 dark:text-gray-100">{{ targetNetMargin }}%</p>
              <p class="text-xs text-gray-500 dark:text-gray-400">Used to calculate target revenue line on charts</p>
            </div>
            <div>
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300"
                >Monthly Expenses Override</label
              >
              <p class="mt-1 text-sm text-gray-900 dark:text-gray-100">
                {{ monthlyExpensesOverride ? formatCurrency(monthlyExpensesOverride) : 'Auto (from previous month)' }}
              </p>
              <p class="text-xs text-gray-500 dark:text-gray-400">
                Leave blank to use previous month's actual expenses
                <span v-if="!monthlyExpensesOverride && revenueStore.balances?.monthlyExpenses">
                  ({{ formatCurrency(revenueStore.balances.monthlyExpenses) }})
                </span>
              </p>
            </div>
            <div>
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300">Days of Cash Offset</label>
              <p class="mt-1 text-sm text-gray-900 dark:text-gray-100">
                {{ daysCashOffset ? formatCurrency(daysCashOffset) : 'None' }}
              </p>
              <p class="text-xs text-gray-500 dark:text-gray-400">Subtracted from cash before figuring Days Cash</p>
            </div>
            <div>
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300">Price Per Point</label>
              <p class="mt-1 text-sm text-gray-900 dark:text-gray-100">{{ formatCurrency(pricePerPoint) }}</p>
              <p class="text-xs text-gray-500 dark:text-gray-400">
                Used to calculate point values on transaction details
              </p>
            </div>
          </div>
        </div>

        <div v-else class="space-y-4">
          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300">Target Net Margin (%)</label>
              <input
                type="number"
                v-model.number="editableTargetNetMargin"
                class="input mt-1"
                placeholder="20"
                min="1"
                max="50"
                step="0.1"
              />
              <p class="text-xs text-gray-500 mt-1">Percentage (e.g., 20 for 20% margin)</p>
            </div>
            <div>
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300"
                >Monthly Expenses Override</label
              >
              <input
                type="number"
                v-model.number="editableMonthlyExpensesOverride"
                class="input mt-1"
                placeholder="Leave blank for auto"
                min="0"
                step="1000"
              />
              <p class="text-xs text-gray-500 mt-1">
                Leave blank to use previous month's actual expenses
                <span v-if="revenueStore.balances?.monthlyExpenses">
                  ({{ formatCurrency(revenueStore.balances.monthlyExpenses) }})
                </span>
              </p>
            </div>
            <div>
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300">Price Per Point ($)</label>
              <input
                type="number"
                v-model.number="editablePricePerPoint"
                class="input mt-1"
                placeholder="550"
                min="1"
                step="10"
              />
              <p class="text-xs text-gray-500 mt-1">Dollar amount per point (e.g., 550)</p>
            </div>
            <div>
              <label for="days-cash-offset" class="block text-sm font-medium text-gray-700 dark:text-gray-300"
                >Days of Cash Offset ($)</label
              >
              <input
                id="days-cash-offset"
                type="number"
                v-model.number="editableDaysCashOffset"
                class="input mt-1"
                placeholder="Leave blank for none"
                min="0"
                step="1000"
              />
              <p class="text-xs text-gray-500 mt-1">A debt balance to subtract from cash, e.g. 145000</p>
            </div>
          </div>
          <div class="flex justify-end space-x-3">
            <button @click="editingFinancials = false" class="btn-secondary">Cancel</button>
            <button @click="saveFinancialSettings" class="btn-primary">Save Changes</button>
          </div>
        </div>
      </div>

      <!-- Client Aliases -->
      <div class="card">
        <div class="flex items-center justify-between mb-4">
          <div>
            <h2 class="text-lg font-semibold text-gray-900 dark:text-gray-100">Client Aliases</h2>
            <p class="text-sm text-gray-500 dark:text-gray-400 mt-1">
              Map alternative client names to primary names for accurate revenue tracking
            </p>
            <p v-if="!isAdmin" class="text-sm text-gray-500 dark:text-gray-400 mt-1">
              Only an admin can change client aliases.
            </p>
          </div>
          <button v-if="isAdmin" @click="addNewClient" class="btn-primary text-sm">Add Client</button>
        </div>

        <div v-if="clientAliases.length === 0" class="text-center py-8 text-gray-500 dark:text-gray-400">
          <p>No client aliases configured yet.</p>
          <p class="text-sm mt-1">Click "Add Client" to create your first client mapping.</p>
        </div>

        <div v-else class="space-y-2">
          <div
            v-for="client in clientAliases"
            :key="'client-' + client._id"
            class="border dark:border-gray-600 rounded-lg overflow-hidden"
          >
            <!-- Client name button -->
            <button
              @click="toggleClientEdit(client._id)"
              class="w-full text-left px-4 py-3 transition-colors flex items-center justify-between"
              :class="
                editingClientId === client._id
                  ? 'bg-blue-50 dark:bg-blue-900/30 text-blue-900 dark:text-blue-100'
                  : 'bg-gray-50 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700'
              "
            >
              <span class="text-sm font-medium">{{ client.primaryName || '(New Client)' }}</span>
              <svg
                class="h-5 w-5 flex-shrink-0 transition-transform"
                :class="editingClientId === client._id ? 'transform rotate-180' : ''"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
              </svg>
            </button>

            <!-- Inline editing form -->
            <div
              v-if="editingClientId === client._id"
              class="p-4 bg-white dark:bg-gray-800 border-t dark:border-gray-700"
            >
              <div class="space-y-4">
                <div>
                  <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Primary Client Name
                  </label>
                  <input
                    type="text"
                    v-model="client.primaryName"
                    :readonly="!isAdmin"
                    class="input"
                    placeholder="e.g., Acme Corporation"
                    ref="clientNameInput"
                  />
                </div>

                <div>
                  <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Aliases / Alternative Names
                    <span class="text-xs text-gray-500 dark:text-gray-400">(comma-separated or one per line)</span>
                  </label>
                  <textarea
                    v-model="client.aliases"
                    :readonly="!isAdmin"
                    class="input"
                    rows="2"
                    placeholder="e.g., Acme, Acme Corp, ACME Corporation"
                  ></textarea>
                  <p class="text-xs text-gray-500 dark:text-gray-400 mt-1">
                    These names will be matched in journal entry descriptions
                  </p>
                </div>

                <div v-if="isAdmin" class="flex justify-end space-x-3 pt-2">
                  <button
                    @click="deleteClient(client._id)"
                    class="btn-secondary text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20"
                  >
                    Delete
                  </button>
                  <button @click="saveIndividualClient(client._id)" class="btn-primary">Save</button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <AiToolsCard />

      <!-- Data Management -->
      <div class="card">
        <h2 class="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-4">Data Management</h2>
        <div class="space-y-4">
          <div class="flex items-center justify-between">
            <div>
              <h3 class="font-medium text-gray-900 dark:text-gray-100">Archive Retention</h3>
              <p class="text-sm text-gray-500 dark:text-gray-400">Number of days to keep historical data</p>
            </div>
            <input type="number" v-model.number="archiveRetentionDays" class="input w-24" min="30" max="365" />
          </div>

          <div class="flex items-center justify-between">
            <div>
              <h3 class="font-medium text-gray-900 dark:text-gray-100">Refresh QBO Data</h3>
              <p class="text-sm text-gray-500 dark:text-gray-400" :title="formatRefreshTooltip(qboLastRefresh)">
                {{ formatLastRefresh(qboLastRefresh) }}
              </p>
            </div>
            <button @click="refreshQBO" :disabled="refreshingQBO" class="btn-primary flex items-center space-x-2">
              <div
                v-if="refreshingQBO"
                class="animate-spin h-4 w-4 border-2 border-white border-t-transparent rounded-full"
              ></div>
              <span>{{ refreshingQBO ? 'Refreshing...' : 'Refresh QBO' }}</span>
            </button>
          </div>

          <div class="flex items-center justify-between">
            <div>
              <h3 class="font-medium text-gray-900 dark:text-gray-100">Refresh Pipedrive Data</h3>
              <p class="text-sm text-gray-500 dark:text-gray-400" :title="formatRefreshTooltip(pipedriveLastRefresh)">
                {{ formatLastRefresh(pipedriveLastRefresh) }}
              </p>
            </div>
            <button
              @click="refreshPipedrive"
              :disabled="refreshingPipedrive"
              class="btn-primary flex items-center space-x-2"
            >
              <div
                v-if="refreshingPipedrive"
                class="animate-spin h-4 w-4 border-2 border-white border-t-transparent rounded-full"
              ></div>
              <span>{{ refreshingPipedrive ? 'Refreshing...' : 'Refresh Pipedrive' }}</span>
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Pipedrive Modal -->
    <div v-if="showPipedriveModal" class="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
      <div class="bg-white dark:bg-gray-800 rounded-lg p-6 w-96">
        <h3 class="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-4">Pipedrive API Key</h3>
        <div class="space-y-4">
          <div>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">API Token</label>
            <input
              type="password"
              v-model="pipedriveApiKey"
              class="input"
              placeholder="Enter your Pipedrive API token"
            />
          </div>
          <div class="flex justify-end space-x-3">
            <button @click="showPipedriveModal = false" class="btn-secondary">Cancel</button>
            <button @click="savePipedriveKey" class="btn-primary">Save</button>
          </div>
        </div>
      </div>
    </div>
  </AppLayout>
  <ToastContainer />
</template>

<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { formatCurrency } from '../lib/format.js'
import { useAuthStore } from '../stores/auth'
import { useRevenueStore } from '../stores/revenue'
import { useDarkMode } from '../composables/useDarkMode'
import { useDataRefresh } from '../composables/useDataRefresh'
import { useToast } from '../composables/useToast'
import { useClientAliases } from '../composables/useClientAliases.js'
import { useJournalAccountSettings } from '../composables/useJournalAccountSettings.js'
import { useCompanySettings } from '../composables/useCompanySettings.js'
import AiToolsCard from '../components/AiToolsCard.vue'
import AppLayout from '../components/AppLayout.vue'
import ToastContainer from '../components/ToastContainer.vue'

const authStore = useAuthStore()
const revenueStore = useRevenueStore()
const { isDarkMode, toggleDarkMode } = useDarkMode()
const toast = useToast()

const {
  clientAliases,
  editingClientId,
  toggleClientEdit,
  addNewClient,
  deleteClient,
  saveIndividualClient,
  loadClientAliases,
} = useClientAliases(toast)

const {
  editingJournalAccounts,
  loadingJournalAccounts,
  journalAccounts,
  editableJournalAccounts,
  availableRevenueAccounts,
  availableUnearnedAccounts,
  loadJournalAccounts,
  saveJournalAccounts,
  cancelJournalAccountsEdit,
  getAccountName,
} = useJournalAccountSettings(toast)

const {
  editingCompany,
  editableCompanyName,
  editableFirstYear,
  editingFinancials,
  targetNetMargin,
  monthlyExpensesOverride,
  daysCashOffset,
  pricePerPoint,
  editableTargetNetMargin,
  editableMonthlyExpensesOverride,
  editableDaysCashOffset,
  editablePricePerPoint,
  qboConnected,
  pipedriveConnected,
  showPipedriveModal,
  pipedriveApiKey,
  saveCompanyInfo,
  saveFinancialSettings,
  checkConnectionStatus,
  connectQBO,
  savePipedriveKey,
} = useCompanySettings((message) => alert(message))
const {
  refreshingQBO,
  refreshingPipedrive,
  qboLastRefresh,
  pipedriveLastRefresh,
  formatLastRefresh,
  formatRefreshTooltip,
  refreshQBO: baseRefreshQBO,
  refreshPipedrive: baseRefreshPipedrive,
} = useDataRefresh()

const archiveRetentionDays = ref(365)

// Journal Entry Accounts
const company = computed(() => authStore.company)
const isAdmin = computed(() => authStore.user?.role === 'admin')

function disconnectQBO() {
  // This would disconnect QBO
}

// Wrapper functions to add Settings-specific error handling
async function refreshQBO() {
  try {
    await baseRefreshQBO()
  } catch (error) {
    alert('Failed to refresh QBO data: ' + error.message)
  }
}

async function refreshPipedrive() {
  try {
    await baseRefreshPipedrive()
  } catch (error) {
    alert('Failed to refresh Pipedrive data: ' + error.message)
  }
}

// Watch for editing company to populate the field
watch(
  () => editingCompany.value,
  (isEditing) => {
    if (isEditing) {
      editableCompanyName.value = company.value?.name || ''
      editableFirstYear.value = company.value?.settings?.firstYear ?? null
    }
  },
)

// Watch for editing financials to populate the fields
watch(
  () => editingFinancials.value,
  (isEditing) => {
    if (isEditing) {
      editableTargetNetMargin.value = targetNetMargin.value
      editableMonthlyExpensesOverride.value = monthlyExpensesOverride.value
      editableDaysCashOffset.value = daysCashOffset.value
      editablePricePerPoint.value = pricePerPoint.value
    }
  },
)

// Watch for editing journal accounts to populate the fields
watch(
  () => editingJournalAccounts.value,
  (isEditing) => {
    if (isEditing) {
      editableJournalAccounts.value = { ...journalAccounts.value }
    }
  },
)

// Watch for company changes to update financial settings
watch(
  () => company.value,
  (newCompany) => {
    if (newCompany && newCompany.settings) {
      targetNetMargin.value = newCompany.settings.targetNetMargin || 20
      monthlyExpensesOverride.value = newCompany.settings.monthlyExpensesOverride || null
      daysCashOffset.value = newCompany.settings.daysCashOffset || null
      pricePerPoint.value = newCompany.settings.pricePerPoint || 550
    }
  },
  { immediate: true },
)

onMounted(async () => {
  await checkConnectionStatus()
  // fetchLastRefreshTimes() is automatically called by useDataRefresh composable

  // Initialize financial settings from company data
  if (company.value?.settings) {
    targetNetMargin.value = company.value.settings.targetNetMargin || 20
    monthlyExpensesOverride.value = company.value.settings.monthlyExpensesOverride || null
    daysCashOffset.value = company.value.settings.daysCashOffset || null
    pricePerPoint.value = company.value.settings.pricePerPoint || 550
  }

  // Load client aliases from separate collection
  await loadClientAliases()

  // Load journal entry accounts
  await loadJournalAccounts()
})
</script>
