import { formatCurrencyCents } from './format.js'

/** "+$1,000.00" for money deferred, "−$1,000.00" for money released. */
export function signedAmount(amount) {
  if (!amount) return formatCurrencyCents(0)
  return `${amount > 0 ? '+' : '−'}${formatCurrencyCents(Math.abs(amount))}`
}

/** What a client's leftover means for revenue. */
export function leftoverLabel(net) {
  return net > 0 ? 'deferred and never released' : 'released with no deferral'
}

export function netAmountClass(net) {
  return net ? 'text-red-600 dark:text-red-400' : 'text-gray-500 dark:text-gray-400'
}
