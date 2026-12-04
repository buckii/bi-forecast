import { computed, ref } from 'vue'
import { requestJson } from '../lib/api-fetch.js'
import { mergeHeadcounts, nextCategoryOverrides } from '../lib/yearly-revenue.js'
import { useAuthStore } from '../stores/auth'
import { useToast } from './useToast.js'

/** Headcount by year and revenue type overrides, both kept in company settings. */
export function useRevenueSettings(years) {
  const authStore = useAuthStore()
  const toast = useToast()

  const storedHeadcounts = computed(() => authStore.company?.settings?.headcountByYear || {})
  const storedOverrides = computed(() => authStore.company?.settings?.revenueCategoryOverrides || {})

  // year -> the input's text, only for years someone has typed in
  const headcountDrafts = ref({})
  const savingHeadcount = ref(false)
  const savingCategory = ref(false)

  const headcountText = (year) => headcountDrafts.value[year] ?? String(storedHeadcounts.value[year] ?? '')
  const headcountFor = (year) => {
    const headcount = parseFloat(headcountText(year))
    return Number.isFinite(headcount) ? headcount : null
  }
  const headcountDirty = computed(() =>
    years.value.some(
      (year) => year in headcountDrafts.value && headcountFor(year) !== (storedHeadcounts.value[year] ?? null),
    ),
  )

  function setHeadcount(year, text) {
    headcountDrafts.value = { ...headcountDrafts.value, [year]: text }
  }

  function saveSettings(body) {
    return requestJson('company-update', { token: authStore.token, method: 'POST', body })
  }

  async function saveHeadcounts() {
    savingHeadcount.value = true
    try {
      const displayedDrafts = Object.fromEntries(
        years.value.filter((year) => year in headcountDrafts.value).map((year) => [year, headcountDrafts.value[year]]),
      )
      await saveSettings({ headcountByYear: mergeHeadcounts(storedHeadcounts.value, displayedDrafts) })
      await authStore.fetchCurrentUser()
      headcountDrafts.value = {}
      toast.success('Headcount saved.')
    } catch (err) {
      console.error('Error saving headcount:', err)
      toast.error(`Headcount was not saved: ${err.message}`, 0)
    } finally {
      savingHeadcount.value = false
    }
  }

  /** @returns {Promise<boolean>} whether the change was saved */
  async function saveCategory(account, category) {
    savingCategory.value = true
    try {
      await saveSettings({ revenueCategoryOverrides: nextCategoryOverrides(storedOverrides.value, account, category) })
      await authStore.fetchCurrentUser()
      toast.success('Type saved. Every year is updating.')
      return true
    } catch (err) {
      console.error('Error saving revenue type:', err)
      toast.error(`Type was not saved: ${err.message}`, 0)
      return false
    } finally {
      savingCategory.value = false
    }
  }

  return {
    headcountText,
    headcountFor,
    headcountDirty,
    setHeadcount,
    saveHeadcounts,
    savingHeadcount,
    saveCategory,
    savingCategory,
  }
}
