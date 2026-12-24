// The MCP server's tools. Only those marked `writes` change anything, and only for a grant approved for editing.
// The company always comes from the signed-in user, never from an argument.

const { COMPONENT_NAMES } = require('./transaction-components/index.js')
const { editClientAliases, listClientAliases } = require('./client-aliases.js')
const { DEFAULT_THRESHOLD } = require('./client-compare.js')
const { clientDetail, compareClientRanges, revenueByClient, revenueByYear } = require('./client-reports.js')
const { parseScenario } = require('./deal-scenarios.js')
const {
  badArgument,
  booleanArg,
  componentList,
  integerInRange,
  monthRange,
  numberArg,
  requireObject,
  textArg,
} = require('./mcp-args.js')
const { validateYear } = require('./yearly-revenue.js')

const MAX_YEARS = 6
const MAX_LIMIT = 500
const MAX_OFFSET = 100_000

const month = (description) => ({ type: 'string', pattern: '^\\d{4}-\\d{2}$', description })
const typesSchema = {
  type: 'array',
  items: { type: 'string', enum: COMPONENT_NAMES },
  description: 'Revenue components to count. Default: all six.',
}
const rangeSchema = (label) => ({
  type: 'object',
  properties: {
    start: month(`First month of ${label}, YYYY-MM`),
    end: month(`Last month of ${label}, YYYY-MM`),
    types: typesSchema,
  },
  required: ['start', 'end'],
  additionalProperties: false,
})
const limitSchema = (fallback) => ({
  type: 'integer',
  minimum: 1,
  maximum: MAX_LIMIT,
  description: `Default ${fallback}`,
})
const scenarioSchemas = {
  scenario: {
    type: 'string',
    enum: ['actual', 'multiply', 'threshold'],
    description:
      'What-if probabilities for weightedSales. actual (default): Pipedrive as it stands. multiply: each ' +
      'probability times scenario_factor, at most 100%. threshold: deals at scenario_min% or more count as 100%.',
  },
  scenario_factor: { type: 'number', minimum: 1, maximum: 10, description: 'For multiply. Default 2' },
  scenario_min: { type: 'number', minimum: 0, maximum: 100, description: 'For threshold, a percent. Default 20' },
}
const offsetSchema = { type: 'integer', minimum: 0, description: 'Rows to skip, for the next page' }

const LOADING_NOTE =
  "Months come from today's cache or are fetched live (about 2 seconds each). When months are still loading the " +
  'answer is { ready: false, remaining } with no totals: call again with the same arguments to continue.'
const COMPONENTS_NOTE =
  'The six components: invoiced, journalEntries, delayedCharges, monthlyRecurring, wonUnscheduled (won Pipedrive ' +
  'deals not yet scheduled) and weightedSales (open Pipedrive deals times probability). Future months are mostly ' +
  'monthlyRecurring, wonUnscheduled and weightedSales. A deal with no probability of its own takes its stage default.'

function parseRange(range, field) {
  const value = requireObject(range, field)
  return { months: monthRange(value, field), components: componentList(value.types, `${field}.types`) }
}

const limitArg = (value, fallback, field = 'limit') =>
  integerInRange(value, { field, min: 1, max: MAX_LIMIT, fallback })
const offsetArg = (value) => integerInRange(value, { field: 'offset', min: 0, max: MAX_OFFSET, fallback: 0 })

function parseYears({ start_year: startYear, end_year: endYear, client_limit: clientLimit }) {
  const currentYear = new Date().getUTCFullYear()
  for (const [field, year] of [
    ['start_year', startYear],
    ['end_year', endYear],
  ]) {
    const problem = Number.isInteger(year) ? validateYear(String(year), currentYear) : 'must be a year like 2026'
    if (problem) throw badArgument(`${field} ${problem.replace(/^year /, '')}`)
  }
  if (endYear < startYear) throw badArgument('end_year must be on or after start_year')
  if (endYear - startYear + 1 > MAX_YEARS) throw badArgument(`At most ${MAX_YEARS} years at a time`)
  return { startYear, endYear, clientLimit: limitArg(clientLimit, 25, 'client_limit') }
}

const ALIAS_NAMES = { type: 'array', items: { type: 'string' }, maxItems: 50 }

const MCP_TOOLS = [
  {
    name: 'revenue_by_year',
    description:
      'Revenue per calendar year from the QuickBooks Profit and Loss by Customer (accrual): total, the QuickBooks ' +
      'total, totals by revenue type (recurring, project, product, other, discounts), new vs existing vs ' +
      'unattributed clients, and each client with its total, new_revenue and status. Revenue from the 12 months ' +
      "starting with a client's first invoice or sales receipt is new and the rest is existing, so one client can " +
      'have both in a year. Each client is counted once per year, as new if its first month was July of the year ' +
      'before or later. Clients are listed 25 per year unless client_limit says otherwise.',
    inputSchema: {
      type: 'object',
      properties: {
        start_year: { type: 'integer', description: 'First year' },
        end_year: { type: 'integer', description: `Last year, at most ${MAX_YEARS} years after start_year` },
        client_limit: limitSchema(25),
      },
      required: ['start_year', 'end_year'],
      additionalProperties: false,
    },
    run: (company, args, options) => revenueByYear(company, parseYears(args), options),
  },
  {
    name: 'revenue_by_client',
    description:
      "Revenue per client over up to 24 months, the same numbers as the Revenue by Client page: each client's " +
      `total, its amount per month and its total per component, largest first. ${COMPONENTS_NOTE} ${LOADING_NOTE}`,
    inputSchema: {
      type: 'object',
      properties: {
        start: month('First month, YYYY-MM'),
        end: month('Last month, YYYY-MM, at most 24 months from start'),
        types: typesSchema,
        min_total: { type: 'number', description: 'Only clients whose total is at least this' },
        limit: limitSchema(50),
        offset: offsetSchema,
        refresh: { type: 'boolean', description: 'Refetch months not fetched in the last 10 minutes' },
        ...scenarioSchemas,
      },
      required: ['start', 'end'],
      additionalProperties: false,
    },
    run: (company, args, options) =>
      revenueByClient(
        company,
        {
          months: monthRange(args),
          components: componentList(args.types),
          minTotal: numberArg(args.min_total, { field: 'min_total', fallback: null }),
          limit: limitArg(args.limit, 50),
          offset: offsetArg(args.offset),
          refresh: booleanArg(args.refresh, 'refresh'),
          scenario: parseScenario(args),
        },
        options,
      ),
  },
  {
    name: 'compare_clients',
    description:
      'Compares clients across two ranges, matching names ignoring case and spacing. missing_in_b: clients in A ' +
      'whose total in B is under threshold. only_in_b: clients in B whose total in A is under it. in_both: the ' +
      "rest. Every client shows each side's total and total per component, so a client in B only through " +
      'weightedSales is visible. Example, clients we invoiced in 2026 who are not on the 2027 plan: ' +
      'a = { start: "2026-01", end: "2026-12", types: ["invoiced"] }, b = { start: "2027-01", end: "2027-12" }. ' +
      `${LOADING_NOTE}`,
    inputSchema: {
      type: 'object',
      properties: {
        a: rangeSchema('range A'),
        b: rangeSchema('range B'),
        threshold: { type: 'number', description: `Total that counts as present. Default ${DEFAULT_THRESHOLD}` },
        limit: limitSchema(50),
      },
      required: ['a', 'b'],
      additionalProperties: false,
    },
    run: (company, args, options) =>
      compareClientRanges(
        company,
        {
          a: parseRange(args.a, 'a'),
          b: parseRange(args.b, 'b'),
          threshold: numberArg(args.threshold, { field: 'threshold', fallback: DEFAULT_THRESHOLD }),
          limit: limitArg(args.limit, 50),
        },
        options,
      ),
  },
  {
    name: 'client_detail',
    description:
      'The individual transactions behind one client over up to 24 months: month, component, amount, date, ' +
      'description and document number. The client name is matched ignoring case, against the names ' +
      `revenue_by_client shows. ${LOADING_NOTE}`,
    inputSchema: {
      type: 'object',
      properties: {
        client: { type: 'string', description: 'Client name as revenue_by_client shows it' },
        start: month('First month, YYYY-MM'),
        end: month('Last month, YYYY-MM, at most 24 months from start'),
        types: typesSchema,
        limit: limitSchema(100),
        offset: offsetSchema,
        ...scenarioSchemas,
      },
      required: ['client', 'start', 'end'],
      additionalProperties: false,
    },
    run: (company, args, options) =>
      clientDetail(
        company,
        {
          client: textArg(args.client, 'client'),
          months: monthRange(args),
          components: componentList(args.types),
          limit: limitArg(args.limit, 100),
          offset: offsetArg(args.offset),
          scenario: parseScenario(args),
        },
        options,
      ),
  },
  {
    name: 'client_aliases',
    description:
      'The client aliases: each primary client name with the other spellings that count as that client, ignoring ' +
      'case, in QuickBooks, Pipedrive and journal entry descriptions. search narrows to names containing it.',
    inputSchema: {
      type: 'object',
      properties: { search: { type: 'string', description: 'Part of a primary name or alias' } },
      additionalProperties: false,
    },
    run: async (company, args) => {
      const search = args.search === undefined ? '' : textArg(args.search, 'search').toLowerCase()
      const matches = (name) => name.toLowerCase().includes(search)
      const clients = (await listClientAliases(company._id)).filter(
        (client) => matches(client.primary_name) || client.aliases.some(matches),
      )
      return { count: clients.length, clients }
    },
  },
  {
    name: 'edit_client_aliases',
    writes: true,
    description:
      "Adds or removes other spellings of one client's name, creating the client's alias entry when it has none. " +
      'A name can belong to one client only, so a name already used by another client is refused with that ' +
      "client's name. Revenue tools show the change once a month is fetched again: pass refresh: true to them.",
    inputSchema: {
      type: 'object',
      properties: {
        primary_name: { type: 'string', description: 'The name the client is shown under' },
        add: { ...ALIAS_NAMES, description: 'Spellings to count as this client' },
        remove: { ...ALIAS_NAMES, description: 'Spellings to stop counting as this client' },
      },
      required: ['primary_name'],
      additionalProperties: false,
    },
    run: (company, args) =>
      editClientAliases(company._id, { primaryName: args.primary_name, add: args.add, remove: args.remove }),
  },
]

/** Runs one tool for the signed-in user's company. `options` lets tests swap the loaders and the clock. */
async function callTool(company, name, args = {}, options = {}) {
  const tool = MCP_TOOLS.find((candidate) => candidate.name === name)
  if (!tool) throw badArgument(`No tool named ${name}. Use one of ${MCP_TOOLS.map((each) => each.name).join(', ')}`)

  const input = requireObject(args ?? {}, 'arguments')
  const allowed = Object.keys(tool.inputSchema.properties)
  const unknown = Object.keys(input).filter((key) => !allowed.includes(key))
  if (unknown.length) throw badArgument(`${name} does not take ${unknown.join(', ')}; it takes ${allowed.join(', ')}`)

  if (tool.writes && !options.canEdit) {
    throw Object.assign(
      new Error(`${name} needs an admin whose connection allows editing: disconnect it in Settings and connect again`),
      { statusCode: 403 },
    )
  }
  return tool.run(company, input, options)
}

module.exports = { MCP_TOOLS, callTool }
