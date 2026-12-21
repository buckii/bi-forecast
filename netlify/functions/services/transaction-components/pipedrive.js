// Transaction-level detail behind the Pipedrive revenue components.

const { format } = require('date-fns')
const { ACTUAL, isActual, scenarioProbability } = require('../deal-scenarios.js')
const {
  dealWeightedValue,
  monthsBetweenKeys,
  weightedSalesShare,
  wonUnscheduledShare,
} = require('../revenue-components.js')

async function getWonUnscheduledTransactions(calculator, monthDate, asOf = null) {
  try {
    // Warn if using fallback mode (Pipedrive doesn't support historical filtering)
    if (asOf && calculator.isUsingFallback) {
      console.warn(`[Won Unscheduled] ⚠️ Pipedrive historical data not available for ${asOf} - using current data`)
    }

    const wonUnscheduledDeals = await calculator.pipedrive.getWonUnscheduledDeals()
    const monthStr = format(monthDate, 'yyyy-MM')
    const transactions = []

    for (const deal of wonUnscheduledDeals) {
      const amount = wonUnscheduledShare(deal, monthStr)
      if (amount === null) continue

      const duration = Math.max(1, deal.duration || 1)
      const startDate = deal.projectStartDate || deal.wonTime || deal.expectedCloseDate
      const monthlyLabel = `$${Math.round(amount).toLocaleString()}/month`

      transactions.push({
        id: `wu-${deal.id}`,
        type: 'wonUnscheduled',
        docNumber: deal.id,
        date: deal.wonTime || deal.expectedCloseDate,
        amount,
        customer: deal.orgName || 'Unknown Organization',
        clientRaw: deal.orgName || 'Unknown Organization',
        clientNormalized: calculator.resolveClientName(deal.orgName || 'Unknown Organization'),
        description: deal.title,
        details: {
          totalValue: deal.value,
          duration: duration,
          durationMonths: `${duration} month${duration !== 1 ? 's' : ''}`,
          durationSource: 'Custom field: Project Duration',
          monthlyValue: amount,
          projectStartDate: deal.projectStartDate,
          wonTime: deal.wonTime,
          currentMonth: `Month ${monthsBetweenKeys(startDate, monthStr) + 1} of ${duration}`,
          calculation: `$${deal.value?.toLocaleString()} ÷ ${duration} month${duration !== 1 ? 's' : ''} = ${monthlyLabel}`,
        },
      })
    }

    return transactions
  } catch (error) {
    console.error('Error getting won unscheduled transactions:', error)
    return []
  }
}

/** "49% (stage default)", or under a scenario "98% (scenario: ×2 of 49%, stage default)". */
function probabilityLabel(deal, scenario) {
  const own = deal.probability || 0
  const source = deal.probabilitySource === 'stage' ? 'stage default' : null
  if (isActual(scenario)) return source ? `${own}% (${source})` : `${own}%`

  const rule =
    scenario.type === 'multiply'
      ? `×${scenario.factor} of ${own}%`
      : `${scenario.min}% or more counts as 100%, was ${own}%`
  return `${scenarioProbability(own, scenario)}% (scenario: ${[rule, source].filter(Boolean).join(', ')})`
}

/** One open deal's share of a 'YYYY-MM' month, as a weighted sales transaction, or null outside its spread. */
function weightedSalesTransaction(deal, monthKey, scenario, client) {
  const amount = weightedSalesShare(deal, monthKey, scenario)
  if (amount === null) return null

  const duration = Math.max(1, deal.duration || 1)
  const totalWeightedValue = dealWeightedValue(deal, scenario)
  const monthsLabel = `${duration} month${duration !== 1 ? 's' : ''}`
  const probabilityDisplay = probabilityLabel(deal, scenario)

  return {
    id: `ws-${deal.id}`,
    type: 'weightedSales',
    docNumber: deal.id,
    date: deal.expectedCloseDate,
    amount,
    customer: client.raw,
    clientRaw: client.raw,
    clientNormalized: client.normalized,
    description: deal.title,
    details: {
      month: monthKey,
      totalValue: deal.value,
      probability: deal.probability,
      probabilitySource: deal.probabilitySource,
      probabilityDisplay,
      totalWeightedValue: Math.round(totalWeightedValue),
      monthlyWeightedValue: amount,
      expectedCloseDate: deal.expectedCloseDate,
      stageId: deal.stageId,
      duration,
      durationMonths: monthsLabel,
      durationSource: deal.duration > 1 ? 'Custom field: Project Duration' : 'Default (single month)',
      calculation: `$${deal.value?.toLocaleString()} × ${probabilityDisplay} ÷ ${monthsLabel} = $${Math.round(amount).toLocaleString()}/month`,
      fullCalculation:
        duration > 1
          ? `Total: $${Math.round(totalWeightedValue).toLocaleString()} over ${duration} months`
          : 'Single month deal',
    },
  }
}

const byAmountDescending = (first, second) => second.amount - first.amount

async function getWeightedSalesTransactions(calculator, monthDate, asOf = null) {
  try {
    // Warn if using fallback mode (Pipedrive doesn't support historical filtering)
    if (asOf && calculator.isUsingFallback) {
      console.warn(`[Weighted Sales] ⚠️ Pipedrive historical data not available for ${asOf} - using current data`)
    }

    const openDeals = await loadOpenDeals(calculator)
    const monthKey = format(monthDate, 'yyyy-MM')

    return openDeals
      .map((deal) => {
        const raw = deal.orgName || 'Unknown Organization'
        const client = { raw, normalized: calculator.resolveClientName(raw) }
        return weightedSalesTransaction(deal, monthKey, ACTUAL, client)
      })
      .filter(Boolean)
      .sort(byAmountDescending)
  } catch (error) {
    console.error('Error getting weighted sales transactions:', error)
    return []
  }
}

/**
 * Weighted sales transactions recomputed under a scenario. Caches hold the actual numbers with each deal's
 * inputs, so a scenario is applied on the way out and never stored.
 */
function applyScenario(transactions, scenario, monthKey = null) {
  if (isActual(scenario)) return transactions

  return transactions
    .map((transaction) => {
      const { details } = transaction
      const deal = {
        id: transaction.docNumber,
        title: transaction.description,
        value: details.totalValue,
        probability: details.probability,
        probabilitySource: details.probabilitySource,
        expectedCloseDate: details.expectedCloseDate,
        duration: details.duration,
        stageId: details.stageId,
      }
      const client = { raw: transaction.clientRaw, normalized: transaction.clientNormalized }
      return weightedSalesTransaction(deal, details.month || monthKey, scenario, client)
    })
    .filter(Boolean)
    .sort(byAmountDescending)
}

async function loadOpenDeals(calculator) {
  try {
    // Try to use cached data first, fall back to fresh API call
    let openDeals = []
    try {
      const pipedriveData = await calculator.getCachedPipedriveData()
      openDeals = pipedriveData?.openDeals || []
    } catch (cacheError) {
      openDeals = await calculator.pipedrive.getOpenDeals()
    }
    return openDeals
  } catch (error) {
    console.error('Error loading open deals:', error)
    return []
  }
}

module.exports = { getWonUnscheduledTransactions, getWeightedSalesTransactions, loadOpenDeals, applyScenario }
