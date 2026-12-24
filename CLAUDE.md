# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Development Commands

### Code Quality

```bash
npm run lint             # ESLint: no-undef and unused vars (style is Prettier's job)
npm run format           # Prettier across the repo
npm run format:check     # Verify formatting without writing
```

### Local Development

```bash
npm run dev              # Start Netlify Dev (Vite + Functions)
npm run dev:local        # Start Vite only (no functions)
npm run tunnel           # Start Cloudflare tunnel for external access
```

### Testing

```bash
npm test                 # Run tests in watch mode
npm run test:run         # Run tests once
npm run test:ui          # Open Vitest UI
npm run test:coverage    # Generate coverage report
npm run reconcile        # With `npm run dev` up: Dashboard vs drill-down vs Show Detail, real data
npm run reconcile -- --fresh   # Same, against today's code instead of today's saved snapshot
```

### Build & Deploy

```bash
npm run build           # Build frontend for production
npm run deploy          # Build and deploy to Netlify production
```

## Architecture Overview

### Frontend (Vue 3)

- **Composition API**: All components use `<script setup>` syntax
- **State Management**: Pinia stores in `src/stores/`
- **Routing**: Vue Router with auth guards in `src/router/`
- **Composables**: Reusable logic in `src/composables/` (e.g., `useDataRefresh`, `useToast`)
- **Shared modules**: `src/lib/`
  - `format.js` - the only copies of `formatCurrency`, `formatCurrencyCents`, `formatWholeDollars`,
    `formatPoints`, `formatPercent`, `formatShare` and the date formatters. Import them; never redefine one in a component.
  - `metrics-formulas.js` - revenue and forecast math (see below)
  - `transaction-types.js` - the six revenue components: values, labels, badge and chart colors,
    filter defaults. The chart, the filter pills and the badges all read their colors here.
  - `client-totals.js` - the one client grouping (`clientNormalized`, falling back to `customer`),
    shared by the modal's Clients tab and the Revenue by Client page so a client lands on one row
  - `month-keys.js` - `YYYY-MM` arithmetic: `shiftMonth`, `monthSpan`, `monthsBetween`
  - `monthly-rows.js` - sorting and totals for month × name tables (`sortMonthlyRows`, `monthlyTotals`)
  - `google-sheets.js` - creates a Sheet in the user's Drive (GIS token client, `drive.file`
    scope, token held in memory only). Needs the Sheets API enabled on the Google Cloud project.
  - `api-fetch.js` - `requestJson`, the hand-rolled fetch path (attach token, unwrap `data`, throw
    the server's message). Calls through `services/api.js` (axios) additionally redirect to login
    on a 401; these do not.
  - `csv.js` - CSV writing that quotes only the fields that need it
  - `revenue-stack.js` - `stackRevenue`, the chart's bar stacking: negatives lower the base so the top is the net
  - `revenue-categories.js` - Revenue by Year's five revenue types and three client groups: labels and chart colors
  - `yearly-revenue.js` - the per-year summary on Revenue by Year; the server splits new and existing revenue
- **Composables**: a view keeps its wiring; the work lives in `src/composables/`. Dashboard uses
  `useDashboardMetrics`, `useComparison`, `useChartSharing`; the transaction modal uses
  `useTransactionDetails`, `useTypeFilter`, `useClientPieChart`, `useClientRevenueShare`,
  `useJournalEntryActions`; Settings uses `useClientAliases`, `useJournalAccountSettings`,
  `useCompanySettings`; Revenue by Year uses `useRevenueByYear`, `useRevenueSettings`.

### Backend (Netlify Functions)

- **Location**: `netlify/functions/`
- **Style**: CommonJS (not ES modules) for AWS Lambda compatibility
- **Services**: Shared business logic in `netlify/functions/services/`
  - `revenue-calculator.js` - Orchestrates a revenue calculation; the pieces below do the work
  - `revenue-sources.js` - Fetches the raw QuickBooks and Pipedrive data
  - `revenue-components.js` - The six revenue components as pure functions
  - `balances.js` - Cash, receivables ageing, expenses, unbilled windows
  - `transaction-components/` - Transaction-level detail per component, behind one dispatch map
  - `quickbooks.js` - QB API wrapper with caching
  - `pipedrive.js` - Pipedrive API wrapper
  - `transaction-details-cache.js` - Prefetching service; `startTransactionPrefetch` hands it to the background function
  - `archives.js` - Reads and writes `revenue_archives`, keyed by UTC midnight
  - `journal-entries.js` - Builds shift and spread entries
  - `journal-entry-pairs.js` - Detects revenue-shift pairs
  - `unearned-ledger.js` - Nets unearned revenue per client for the Unearned Revenue page
  - `qb-accounts.js` - Classifies QB journal entry lines as unearned or revenue
  - `yearly-revenue.js` - Parses the Profit and Loss by Customer and sorts income accounts into revenue types
- **Utils**: `netlify/functions/utils/`
  - `handler.js` - `createHandler`, the wrapper every endpoint uses
  - `dates.js` - UTC date-only helpers
  - `format.js` - Currency and percent formatting for function output
  - `google-token.js` - Google ID token verification
  - `auth.js` - sessions, plus `signJobToken` / `authenticateJob`: a 5-minute token (audience `background-job`)
    that a background function requires on every call. A job token is never accepted as a session.
  - `database.js`, `encryption.js`, `response.js`, `env-validation.js`

### Writing a function

Every endpoint goes through `createHandler`, which owns the CORS preflight, the method
check, authentication, the role check, JSON body parsing, and error mapping:

```javascript
const { createHandler, HttpError } = require('./utils/handler.js')

exports.handler = createHandler(
  { methods: 'POST', role: 'admin', errorMessage: 'Failed to add user' },
  async ({ user, company, body, query }) => {
    if (!body.email) throw new HttpError('Email is required', 400)
    return { message: 'Done' }
  },
)
```

Return the payload to wrap in `success()`, or a full response object to pass through.
Throw `HttpError` for a controlled status. A service can tag its own error with
`err.statusCode` and the wrapper honors it.

### Database (MongoDB)

Collections:

- `companies` - Multi-tenant company data
- `users` - User profiles with company associations
- `oauth_tokens` - Encrypted API credentials
- `revenue_archives` - Daily snapshots, written by the refresh endpoints (`scheduled-archive` has no schedule)
- `transaction_details_cache` - prefetch cache, last year through next year, keyed by UTC day (30-day TTL)
- `client_aliases` - Name mappings for revenue attribution
- `customer_names_cache` - QuickBooks customer names for journal entry matching, one per company, reused for an hour
- `oauth_clients`, `oauth_codes`, `mcp_grants` - AI tools connected over MCP (see `docs/mcp.md`). Indexes: `npm run indexes`
- `client_plans`, `unidentified_revenue`, `plan_snapshots` - the Revenue Plan (see its section below)

## Critical Patterns & Conventions

### Date Handling (Timezone Safety)

**ALWAYS** use date-only strings (`YYYY-MM-DD`) when passing dates between frontend and backend to avoid timezone shifts. Never use `.toISOString()` for dates.

```javascript
// ✅ CORRECT - Date-only string
const dateStr = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`
api.get(`/endpoint?date=${dateStr}`)

// ❌ WRONG - Will shift dates across timezones
api.get(`/endpoint?date=${date.toISOString()}`)
```

Backend parsing goes through `utils/dates.js`. Do not hand-roll it:

```javascript
const { parseDate, toDateString, monthStartString, addDays } = require('./utils/dates.js')

parseDate('2026-09-16') // UTC midnight
toDateString(date) // 'YYYY-MM-DD', UTC components
monthStartString('2026-01-31', 1) // '2026-02-01', never rolls a short month forward
```

Archive and cache documents are keyed by UTC midnight (`startOfDay`, `todayDate`). Local-time
`setHours(0, 0, 0, 0)` agrees with that only because Lambda runs in UTC, and disagrees on a
developer's machine.

**CRITICAL**: journal entry dates must land on the 1st of the month. Use `monthStartString`:

```javascript
// ✅ CORRECT
const dateStr = monthStartString(recognitionStartDate, i) // 'YYYY-MM-01'

// ❌ WRONG - local timezone plus setMonth() shifts the day
const recognitionDate = new Date(recognitionStartDate)
recognitionDate.setMonth(recognitionDate.getMonth() + i)
const dateStr = recognitionDate.toISOString().split('T')[0]
```

### API Optimization (Rate Limiting)

QuickBooks has a 500 req/min limit. The codebase uses several strategies:

1. **100-150ms spacing** between API calls in `revenue-calculator.js` and cache prefetching
2. **Throttle retries** - `makeRequest` waits and retries a 429 up to three times
3. **Data caching** - QBO/Pipedrive data cached in calculator instance
4. **Archive reuse** - Pipedrive refresh loads existing QB data from today's archive
5. **Pass cached data** - `getBalances()` accepts `monthsData` and `qboData` parameters
6. **Pagination** - Invoices, journal entries and customers page through `qbo.queryAllPages()`
7. **Fallback mode protection** - Pipedrive refresh detects incomplete QB data and prevents overwriting good archive data

When modifying revenue calculations, always pass cached data to avoid N+1 queries:

```javascript
const revenueResult = await calculator.calculateMonthlyRevenue(18, -6)
const balances = await calculator.getBalances(
  revenueResult.months, // Pass months to avoid re-fetching
  calculator.cachedQBOData, // Pass cached data
)
```

**QuickBooks Pagination**: the QB API returns at most 100 rows per query and says nothing when it
stops. Query through `qbo.queryAllPages(entity, clause, maxPages)`, or the `getInvoices` /
`getJournalEntries` / `getCustomers` wrappers on it. A single query over the Dashboard's 16-month
window once dropped every invoice older than the newest 100, and the chart showed June at $0.

**One rule, one place**: the Dashboard chart (`revenue-components.js`) and the drill-down fetchers
(`transaction-components/`) compute the same six components separately, so every rule they share
lives in one helper both call: `qb-accounts.js` for which lines count, `wonUnscheduledShare` /
`weightedSalesShare` for a deal's monthly share (to the cent, last month takes the remainder),
`isInMonth` for month membership (string compare, so no timezone can move a date).
`revenue-paths-reconcile.test.js` runs both paths over one fake QuickBooks and fails on any
difference; add a case there when adding a rule.

### Authentication Flow

- **Development**: `BYPASS_AUTH_LOCALHOST=true` skips auth on localhost
- **Production**: JWT tokens with 7-day expiry
- **OAuth Tokens**: AES-encrypted in MongoDB using `ENCRYPTION_KEY`
- **QuickBooks token refresh**: always through `QuickBooksService.refreshToken()`, which shares one
  in-flight refresh per company. Intuit rotates the refresh token, so two parallel refreshes fail
  one fetch, and its component silently shows $0.
- **Google sign-in**: `utils/google-token.js` verifies the ID token against Google's published
  signing keys before any claim is read. Decoding a token does not check its signature, so the
  issuer, audience and expiry are attacker-controlled until `jwt.verify` has run.
- **`JWT_SECRET`**: required, with no fallback value. A missing secret throws rather than
  signing sessions with a known string.
- A disconnected integration returns **424**, not 401, so the client shows the message instead
  of logging the user out.

### Revenue Calculation Components

6 components make up monthly revenue (in order):

1. Invoiced Revenue (QB invoices)
2. Journal Entries (QB accounting adjustments - revenue recognition)
3. Delayed Charges (QB unbilled items)
4. Monthly Recurring (baseline from previous month)
5. Won Unscheduled (Pipedrive won deals not yet scheduled)
6. Weighted Sales (Pipedrive open deals × probability, distributed across duration)

**Shared formulas (`src/lib/metrics-formulas.js`)**: Revenue/metrics math (current/3-month/year forecast, unbilled, cash, days-cash, days-of-work) lives in one pure ESM module so the Pinia store and the Dashboard produce identical numbers. It's ESM (named exports + default) and imported directly by the Vite frontend.

**Days of Work** (`daysOfWork`/`allDaysOfWork`): the horizon (in days from the as-of date) at which cumulative booked revenue can no longer sustain a given net margin — "how long until we run out of work if we win nothing more?". Walks forward month-by-month, accruing revenue against `monthlyExpenses`/month, and tracks the **cumulative surplus** (`revenue - k * expenses` per month, `k = 1/(1 - targetMargin)`; break-even → `targetMargin = 0`). The horizon is the **last** point at which that surplus is still ≥ 0 — the point beyond which cumulative revenue can never catch up — interpolated within the crossing month. Taking the last crossing rather than the first is deliberate: it spreads a strong month's revenue back over a lean one, so a single under-target month (typically the current one, already partly invoiced) does not collapse the horizon to ~0. Four variations: target-margin (uses `targetNetMargin` setting) vs break-even, and forecasted (incl. `weightedSales`) vs won (committed only). By this math the target-margin horizon is **shorter** than break-even (a higher margin needs more revenue). Returns `null` when expenses ≤ 0 / no data, `0` when nothing in the window can cover the current shortfall, and a window-length floor when the threshold is never crossed within available months.

**Do NOT import this module from a Netlify function.** A function reaching across the tree into ESM frontend code breaks the function bundler (the file ships as raw source and either fails to load under `"type": "module"`, or the bundler rewrites `import()` to `require()` and chokes on `export`). `metrics-plain.cjs` is therefore intentionally self-contained CommonJS with its own copy of the formulas it needs — keep that copy in lockstep with `metrics-formulas.js` so the plain-text metrics match the dashboard. (`.cjs` is also required so the function loads as CommonJS under the project's `"type": "module"`.)

**1-Year Forecast window**: The forecast starts on the **first of the month after** the as-of month and spans a full 12 months (e.g. as-of Jun 19 → Jul 1 – Jun 30). The current month's recurring is already billed (it shows up in `invoiced`, which the forecast excludes), so anchoring to the current month would only yield 11 months of recurring. Because the window reaches +12 months, every monthly-revenue fetch pulls 12 months forward: `calculateMonthlyRevenue(16, -3)` for live endpoints, `(19, -6)` for refresh/archive jobs. The `yearUnbilled` (Charges) window matches: first of next month through +12 months, anchored to month starts.

**Journal Entry Client Attribution**: Journal entries carry no `CustomerRef`, and the entries this app creates set no line-level `Entity` either, so the client has to be found in the description/private note text. `RevenueCalculator.matchClientFromText()` is the single matcher for this, used by the journal entry and recurring fetchers behind `transaction-details.js`.

It matches against two sources in order, and within each the **longest candidate first** (so "Vineyard Community Center" wins over a shorter name it contains). Any alias match wins over every customer name, because some old QuickBooks customers carry generic names like "Annual Support" that would otherwise swallow "ODVN annual support":

1. `clientAliasesMap` — the `client_aliases` collection (primary names + aliases)
2. `clientNamesMap` — real client names, from `qbo.getCustomers()` via `loadClientNames()`

Source 2 is why an unaliased client still groups correctly. `loadClientNames()` is best-effort: if QuickBooks is unavailable (archive-only mode, expired token) it logs and falls back to aliases alone. Customer names shorter than 4 characters are ignored, since they substring-match far too much free text; aliases have no minimum, so a 4-letter alias like ODVN still matches. A match is passed back through `resolveClientName()`, so an exact name that is itself an alias resolves to the primary.

An entry that matches no known name takes the text before "N pts" or "monthly share" as its client, the way this
app words its own entries, so it shows under that name. Only an entry with neither falls back to `'N/A'`. Call `loadClientNames()` alongside `loadClientAliases()` in any new entry point that attributes journal entries.

**Journal Entry Filtering**: account classification lives in `services/qb-accounts.js` so the
calculator and the endpoints cannot drift apart:

```javascript
const { hasUnearnedRevenue, isRevenueLine, revenueAmount } = require('./services/qb-accounts.js')

const entries = allEntries.filter(hasUnearnedRevenue)
const amount = revenueAmount(entry) // credits to revenue add, debits subtract
```

### Slack Sharing

Two endpoints post to the channel in `SLACK_CHANNEL_ID` using `services/slack.js`:

- `share-chart.js` - the forecast chart as a PNG (html2canvas capture from the Dashboard)
- `share-client-revenue.js` - the client breakdown as a **Block Kit message**, with the pie chart uploaded as a thread reply

**Share text, not pictures of text.** A rasterized table has to be zoomed to read, and its contents cannot be searched, copied, or read by a screen reader. Charts are fine as images; tabular data is not. `share-client-revenue.js` posts real text and attaches the chart to the thread via `uploadFile(..., threadTs)`.

**Slack limits `buildBlocks()` is written around** - exceeding any of these rejects the whole message:

- 3000 characters per section block → client lines chunk at `SECTION_CHAR_LIMIT` (2800)
- 50 blocks per message → at most `MAX_LISTED_CLIENTS` (100) clients are listed individually; the rest become an overflow line
- `text` is the notification/fallback string and is **required** even when `blocks` is supplied

**Deep links**: the shared message links back to the live view using the Dashboard's existing modal params — `modalMonth` + `modalTab=clients` for a single month, `modalStart`/`modalEnd` for a range, plus `date` for the as-of. `Dashboard.vue`'s `onMounted` restores them and the modal's `getInitialTab()` reads `modalTab` at setup. Do **not** use `exportStart`/`exportEnd` for this: that branch calls `handleExportDetail()`, which ignores the query values and auto-exports a CSV.

Clients below `threshold` (default $3,000) collapse into one rollup line, so the listed lines plus the rollup always reconcile against the stated total. The frontend sends `sortedClients`, which already reflects the modal's active type filters, so Slack matches what is on screen rather than a re-query.

`postBlocks()` and `uploadFile()` both use the existing `chat:write` / `files:write` scopes — adding Block Kit needed no re-auth. Note that `SLACK_CHANNEL_ID` is a single hardcoded channel; anything more sensitive than the current internal channel needs channel routing first.

### Revenue by Client (`/client-summary`)

A client table by month or by year (`group=year` in the URL), from 2000 through two years ahead. Nothing loads until the person picks a Quick range or presses Load, which
puts the range in the URL; a link with `?start=YYYY-MM&end=YYYY-MM` loads that range at once.
By month, each month is one `transaction-details-month` call that returns all six components, from the same
cache and `COMPONENT_FETCHERS` as the drill-down modal, and the browser groups them with
`client-totals.js`, so its numbers match the Clients tab and Show Detail. Two months are in flight at
once, because QuickBooks allows ten concurrent requests per company. Changing the range mid-load cancels
months the new range drops and keeps the ones it still needs. A cold month takes about 2 seconds.
By year, each year is one `transaction-details-year` call: `shareYearFetches` makes the same month fetchers read
from one fetch of the whole year, and it fills the same per-month cache. A cold All Years takes about 70 seconds.
Year ranges sit at the top of Quick ranges and switch to Year; All Years starts at `company.settings.firstYear`.
The table's `ranked` prop numbers the rows and adds Cumulative %, both in the order the rows are sorted.
Each client's first column with a number is marked green and its last red (`client-tenure.js`), counting every
type whatever the filters show. `client-invoice-dates` supplies all-time invoice dates, so a short range does not
mark a false start or end, and no red shows while revenue is planned or any Pipedrive deal is open. The dates come from a
`TransactionList` report, because QuickBooks' query language has no MIN, MAX or GROUP BY.
The picker opens on two quarters from `twoQuarterPeriod()` (`month-keys.js`), which keeps at least a
month and a half either side of today and moves forward on Feb 15, May 15, Aug 15 and Nov 15.

### Expenses by Vendor (`/expenses-by-vendor`)

The same month × name table as Revenue by Client (`MonthlySummaryTable.vue`, `useMonthlySummaryExport`),
filled by one call: `expenses-by-vendor` runs QuickBooks' `VendorExpenses` report with
`summarize_column_by=Month` and `services/vendor-expenses.js` turns it into rows. Month columns are
found by their `StartDate` metadata. Vendor rows carry no `type`; only the grand total section does.
The report uses the company's QuickBooks basis (cash today), which the page shows. No caching.

### Unearned Revenue (`/unearned-revenue`)

Shows whether unearned revenue nets to zero once every deferral and release posts, scheduled ones included, and
which clients leave something behind. One `GeneralLedger` report call returns every line on every account whose
name says unearned or deferred, inactive ones too, and `services/unearned-ledger.js` nets them in cents. A line on a
client sub-account belongs to that client; a line on the parent account goes through `matchClientFromText`, with
sub-account names added as known clients. The page is resolved only when the total and every client are zero. The
entries marked as unmatched are a best guess: a zero-net description series or an exact offsetting set of lines
nearby counts as matched. Only the totals are exact. No caching.

### Revenue by Year (`/revenue-by-year`)

The pickers run from `company.settings.firstYear` through three years ahead. One `revenue-by-year?year=YYYY` call per calendar year, at most four in flight, plus the year before
the range. Each runs QuickBooks' `ProfitAndLoss` with `summarize_column_by=Customers` and
`accounting_method=Accrual`; `services/yearly-revenue.js` reads the Income section only (not Other
Income) and rolls sub-customers into their parent through its "Total" column. The response carries
`total` and `quickBooksTotal`, and the page flags a year where they differ by more than a dollar.
Revenue from a client's first 12 calendar months, starting with the month of its first invoice or sales receipt, is
**new**, and the rest is **existing**, so one client can have both in a year (`services/new-clients.js`). A client whose
12 months end during the year needs the same report again, January through that month. Each client is counted once
a year: as new if it has at least six new months in it (it started in July of the year before or later). A client who
returns after a gap is existing. Revenue with no QuickBooks customer is Unattributed. Customer names go through the client
aliases, then merge ignoring case. Each income account counts toward one type (recurring, project,
product, other, discounts): a default from its name, overridden per account id in
`company.settings.revenueCategoryOverrides`. Headcount is entered on the page and stored in
`company.settings.headcountByYear`. No caching.

### Revenue Plan (`/revenue-plan`)

The working plan for a year: each client's six components from the same `loadYearTransactions` cache as Revenue by
Client, plus **unidentified** revenue, a seventh type that is only ever entered by hand (`unidentified_revenue`).
An estimate with a month counts in that month; one without counts only in the year's total. An estimate with no
client is new business and belongs to a pod, optionally split by product. `client_plans` holds each client's owner,
project lead, pod, notes and grants flag per year, keyed by the alias-resolved client name. Snapshots
(`plan_snapshots`) freeze the whole working plan under a name and never change; one per year can be the budget,
which the page compares with by default. Actual to date is invoiced plus journal entries in months before this one.
Who may write is decided in `services/plan-access.js` alone: admins anything, others only the notes and estimates
on clients they own or lead, and estimates they own. Unidentified revenue does not show on the Dashboard or the
other monthly views yet. `scripts/import-artifact-plan.cjs` imports the 2027 planning dashboard's export.

### Weighted sales scenarios

`services/deal-scenarios.js` names three: `actual` (Pipedrive's own `weighted_value`), `multiply` (probability ×
factor, at most 100%) and `threshold` (deals at or above a minimum count as 100%). `dealWeightedValue` in
`revenue-components.js` is the one place a scenario changes a number. A deal with no probability of its own takes its
stage's default, as Pipedrive's `weighted_value` already does. Caches and archives hold actual numbers only: each
weighted sales transaction keeps its deal's inputs and `applyScenario` recomputes it on the way out, and every archive
written by a refresh keeps its `openDeals` so the chart can be recomputed. The endpoints and MCP tools take
`scenario`, `scenario_factor` and `scenario_min`. The Dashboard's Weighted sales control (Off, Actual, ×N, ≥X%) keeps
the choice in this browser, and `ScenarioBanner` shows on every page while one is on.

### Transaction Caching Strategy

- **Prefetch Window**: last year through next year (36 months), the six around today first (`prefetchMonths`)
- **Trigger**: QB refresh and the daily `scheduled-prefetch` call `startTransactionPrefetch`, which POSTs to
  `prefetch-transaction-details-background`. An un-awaited promise dies when Lambda freezes after the response.
- **Fetchers**: the prefetch calls the same `COMPONENT_FETCHERS` as `transaction-details`, so a
  cached month and a live one carry the same client attribution
- **Purpose**: Instant chart drill-down without API calls
- **TTL**: 30 days in MongoDB

## File Organization

### Netlify Functions

- `auth-*.js` - Authentication endpoints
- `revenue-*.js` - Revenue data endpoints
- `qbo-*.js` - QuickBooks OAuth flow
- `scheduled-*.js` - Cron jobs, scheduled in `netlify.toml`: `scheduled-prefetch` at 00:05 and 09:05 UTC, because the cache starts empty each UTC day. `scheduled-archive` has no schedule.
- `*-background.js` - Netlify background functions (202 at once, 15-minute limit). Reachable by URL, so each
  authenticates with `authenticateJob`. `prefetch-transaction-details-background` warms the drill-down cache.
- `share-*.js` - Slack sharing endpoints
- `mcp.js`, `oauth-*.js`, `mcp-grants.js` - the MCP server and its OAuth sign-in. Read `docs/mcp.md` before changing them
- `utils/` - Shared utilities (handler wrapper, auth, dates, format, database, responses)
- `services/` - Business logic (keep functions thin, logic in services)

### Frontend

- `views/` - Page components (Dashboard, Settings, etc.)
- `components/` - Reusable UI components
- `stores/` - Pinia state (auth, revenue)
- `composables/` - Reusable composition functions
- `services/` - API client wrappers

## Testing

Tests use Vitest + Vue Test Utils. Run `npm run test:ui` for the best experience.

- `src/**/__tests__/*.test.js` - component, view, store and composable tests
- `netlify/functions/**/__tests__/*.test.js` - backend tests. These are ESM (`import`), even though
  the code under test is CommonJS; `require('vitest')` does not work under Vitest.
- `views-mount.test.js` and `components-mount.test.js` mount every view and component. Nothing else
  mounts most of them, so a setup-time error is otherwise invisible to the suite.

Verifying a backend refactor against real data: with `npm run dev` running, snapshot the read
endpoints before and after and diff them. That is how the revenue calculator was split without
changing a number.

## Important Environment Variables

Required for local development (see `.env.example`):

- `MONGODB_URI` - MongoDB connection string
- `JWT_SECRET` - For auth tokens
- `ENCRYPTION_KEY` - For encrypting OAuth tokens
- `GOOGLE_CLIENT_ID` - Google SSO
- `QBO_CLIENT_ID` / `QBO_CLIENT_SECRET` - QuickBooks OAuth
- `BYPASS_AUTH_LOCALHOST` - Set to "true" for local dev
- `URL` - the site's public address (Netlify sets it); OAuth and MCP addresses are built from it

## Common Gotchas

1. **Port conflicts**: Netlify dev uses port 8888. If running multiple instances, change `targetPort` in `netlify.toml`

2. **Weighted sales toggle**: Transaction details modal must sync with Dashboard toggle state. Always pass `includeWeightedSales`, and the scenario from `useDealScenarioStore().params` on every revenue request.

3. **Archive dates**: An archive exists only for days someone refreshed. A comparison date with no archive will 404.

4. **Client aliases**: Revenue attribution requires client name matching. Use the client aliases system for consistent tracking across QB and Pipedrive. Aliases are for genuine spelling variants only — a client spelled the same way in QB does **not** need an alias record to be attributed (see Journal Entry Client Attribution).

5. **Debouncing**: Refresh operations have 20-second debounce. Date inputs have 1-second debounce before loading data.

6. **Journal entry dates**: All auto-generated journal entries MUST be on the 1st of the month. Build them with `monthStartString` from `utils/dates.js`. See the Date Handling section.

7. **Days of cash offset**: `company.settings.daysCashOffset` comes off cash before `daysCash` / `daysCashPlusAR`
   divide. Pass it on every call, including `metrics-plain.cjs`, or the numbers disagree.

8. **Points divisor**: Use `company.settings.pricePerPoint` (default 550), never a hardcoded divisor, so point counts agree across the modals and the Slack share.

9. **Fallback mode**: If revenue calculator is in fallback mode (archive exists but has no QB data), Pipedrive refresh will NOT update the archive to preserve QB data integrity. Run QB Refresh first to get fresh QuickBooks data.

10. **Spread recognition must reconcile**: the recognition entries have to total the deferral
    exactly. The final month absorbs the rounding remainder
    (`deferralAmount - monthlyAmount * (monthsToDefer - 1)`); computing it from the invoice total
    instead leaves cents stranded in unearned revenue on every uneven division.

11. **Month parameters accept two shapes**: `transaction-details` takes
    either `YYYY-MM` or `YYYY-MM-DD`. The single-month path passes the caller's value straight
    through, because the prefetch cache keys single months as `YYYY-MM-01` and normalizing to a
    month key would miss every cached entry.

## Architecture Decisions

### Why CommonJS for functions?

AWS Lambda (which powers Netlify Functions) requires CommonJS. All `netlify/functions/**/*.js` files use `require()` and `module.exports`.

### Why separate refresh endpoints?

- `revenue-refresh-qbo.js` - Full QB refresh (8 API calls) - fetches fresh QuickBooks data
- `revenue-refresh-pipedrive.js` - PD only, reuses today's QB archive (2 API calls) - preserves QB data integrity
- Pipedrive refresh includes fallback mode detection to prevent overwriting good QB data with incomplete filtered data
- Allows targeted refreshes to minimize API usage

### Why a three-year transaction cache?

The chart drill-down needs the six months around today, which load first. Revenue by Client and the MCP tools
compare whole years, and a cold month costs 2 to 3 seconds, so the rest of last year through next year follows.

### Why archives instead of live calculation?

- Provides historical "point in time" views
- Reduces API calls (reuse archived data)
- Enables comparison features
