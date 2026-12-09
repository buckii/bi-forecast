// Checking tool arguments. Every rejection is a 400 whose message says what to send instead.

const { COMPONENT_NAMES } = require('./transaction-components/index.js')
const { isMonthKey, monthSpan, monthsBetween } = require('../utils/month-keys.js')

const MAX_RANGE_MONTHS = 24

function badArgument(message) {
  const err = new Error(message)
  err.statusCode = 400
  return err
}

function requireObject(value, field) {
  if (value === undefined) return {}
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw badArgument(`${field} must be an object`)
  return value
}

/** Every month from start through end, both 'YYYY-MM', at most 24. */
function monthRange({ start, end } = {}, field = '') {
  const prefix = field ? `${field}.` : ''
  if (!isMonthKey(start)) throw badArgument(`${prefix}start must be a month like 2026-01`)
  if (!isMonthKey(end)) throw badArgument(`${prefix}end must be a month like 2026-12`)
  const span = monthSpan(start, end)
  if (span < 1) throw badArgument(`${prefix}end must be on or after ${prefix}start`)
  if (span > MAX_RANGE_MONTHS) throw badArgument(`${prefix}start to ${prefix}end covers ${span} months; the most is 24`)
  return monthsBetween(start, end)
}

/** The component names asked for, or all six. */
function componentList(types, field = 'types') {
  if (types === undefined) return [...COMPONENT_NAMES]
  if (!Array.isArray(types) || !types.length) throw badArgument(`${field} must be a list of component names`)
  const unknown = types.filter((type) => !COMPONENT_NAMES.includes(type))
  if (unknown.length) throw badArgument(`${field} has ${unknown.join(', ')}; use any of ${COMPONENT_NAMES.join(', ')}`)
  return [...new Set(types)]
}

function integerInRange(value, { field, min, max, fallback }) {
  if (value === undefined) return fallback
  if (!Number.isInteger(value) || value < min || value > max) {
    throw badArgument(`${field} must be a whole number from ${min} to ${max}`)
  }
  return value
}

function numberArg(value, { field, fallback }) {
  if (value === undefined) return fallback
  if (typeof value !== 'number' || !Number.isFinite(value)) throw badArgument(`${field} must be a number`)
  return value
}

function booleanArg(value, field) {
  if (value === undefined) return false
  if (typeof value !== 'boolean') throw badArgument(`${field} must be true or false`)
  return value
}

function textArg(value, field) {
  if (typeof value !== 'string' || !value.trim()) throw badArgument(`${field} is required`)
  return value.trim()
}

module.exports = {
  MAX_RANGE_MONTHS,
  badArgument,
  booleanArg,
  componentList,
  integerInRange,
  monthRange,
  numberArg,
  requireObject,
  textArg,
}
