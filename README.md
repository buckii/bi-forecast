# BI Forecast

A multi-tenant Progressive Web Application for revenue forecasting that integrates QuickBooks Online and Pipedrive to provide accurate 3-month forecasts with 12-month visibility, historical data tracking, and offline capabilities.

## Features

- **Multi-tenant SaaS**: Support multiple companies with domain-based access control
- **Progressive Web App**: Installable on mobile devices with manifest and service worker
- **Revenue Forecasting**: 6 components of monthly revenue calculation with real-time updates
- **Client Revenue Attribution**: Per-client revenue breakdown with alias management for accurate tracking
- **Historical Data**: Daily data archiving with date selector for historical views
- **API Integrations**: QuickBooks Online OAuth2 and Pipedrive API key authentication
- **Interactive Charts**: Chart.js visualizations with drill-down transaction details and reference lines
- **Client Detail Modal**: Click any month to see revenue breakdown by client
- **Exception Tracking**: Monitor overdue deals, past charges, and unscheduled items
- **Balance Monitoring**: Asset accounts and aged A/R reporting with payment recording
- **Receive Payment**: Find a client's open invoices by name and record one QuickBooks payment across several of them
- **Revenue by Client**: Client table by month or year for any range from the company's first year to two years ahead, with each client's first and last revenue highlighted, numbered rows and a cumulative % column, loaded on demand with a progress bar; the range lives in the URL so a link reopens it
- **Expenses by Vendor**: Month × vendor table from the QuickBooks Expenses by Vendor Summary, with CSV, PDF and Google Sheets export
- **Revenue by Year** ("Revenue by Month/Year" in the menu): Calendar-year revenue from new clients (their first 12 months) vs existing clients, recurring vs project vs product, and revenue per employee, from the QuickBooks Profit and Loss by customer
- **Claude Connector (MCP)**: Add `https://<your-site>/mcp` as a custom connector in claude.ai or Claude Desktop to ask about revenue by year and by client, and to compare two periods. Read-only; each person approves it once and can disconnect it in Settings → AI Tools. See `docs/mcp.md`
- **Mobile Responsive**: Optimized for mobile and desktop with touch interactions
- **Automated Cache Warm-up**: Transaction details are prefetched daily and after each QuickBooks refresh
- **Real-time Timestamps**: Live refresh status with tooltips showing exact refresh times
- **Multi-month Deal Distribution**: Proper weighted sales calculation across project durations
- **Weighted Sales Scenarios**: See the forecast with deal probabilities multiplied, or with deals above a chosen probability counted as won, without changing Pipedrive; a banner shows on every page while a scenario is on
- **Enhanced Transaction Details**: Comprehensive breakdowns with invoice-level details
- **Settings Management**: Configure client aliases and manage API connections

## Revenue Components

The application calculates monthly revenue from 6 components:

1. **Invoiced Revenue** - Posted invoices from QuickBooks Online
2. **Journal Entries** - Accounting adjustments affecting revenue
3. **Delayed Charges** - Unbilled charges using QBO's delayed charge feature
4. **Monthly Recurring** - Estimated recurring revenue from previous month
5. **Won Unscheduled** - Pipedrive deals won but not yet scheduled for invoicing
6. **Weighted Sales** - Open Pipedrive deals weighted by probability and distributed across project duration

## Tech Stack

### Frontend

- Vue.js 3 with Composition API
- Tailwind CSS for styling
- Chart.js for data visualizations
- Vue Router for navigation
- Pinia for state management
- PWA with service worker

### Backend

- Netlify Functions (serverless), all routed through one `createHandler` wrapper that owns CORS,
  method and role checks, authentication, body parsing and error mapping
- MongoDB Atlas for data storage
- JWT authentication
- Google SSO, verified against Google's published signing keys
- Encrypted OAuth token storage

### APIs

- QuickBooks Online REST API
- Pipedrive REST API
- Google Auth Library

## Setup

### Prerequisites

- Node.js 22+ (for local development)
- MongoDB Atlas account
- Google OAuth2 credentials
- QuickBooks Online developer account
- Pipedrive account with API access
- Netlify account (for deployment)

### Local Development

1. **Clone the repository**

   ```bash
   git clone https://github.com/your-org/bi-forecast.git
   cd bi-forecast
   ```

2. **Install dependencies**

   ```bash
   npm install
   ```

3. **Configure environment variables**

   ```bash
   cp .env.example .env
   # Edit .env with your actual values
   ```

4. **Required Environment Variables**

   ```
   MONGODB_URI=mongodb+srv://username:password@cluster.mongodb.net/?retryWrites=true&w=majority
   MONGODB_DB_NAME=bi-forecast
   JWT_SECRET=a-long-random-string-at-least-32-characters
   ENCRYPTION_KEY=your-super-secret-encryption-key
   GOOGLE_CLIENT_ID=your-google-oauth-client-id.apps.googleusercontent.com
   QBO_CLIENT_ID=your-quickbooks-client-id
   QBO_CLIENT_SECRET=your-quickbooks-client-secret
   QBO_REDIRECT_URI=http://localhost:8888/.netlify/functions/qbo-oauth-callback
   URL=http://localhost:8888

   # Optional - extra origins allowed to call the functions (comma separated).
   # Defaults to URL alone, and to '*' when neither is set.
   ALLOWED_ORIGINS=

   # Optional - return error details in responses. Off in production by default.
   EXPOSE_ERROR_DETAILS=false

   # Development only - bypass auth on localhost (NEVER use in production!)
   BYPASS_AUTH_LOCALHOST=true
   ```

   `JWT_SECRET` has no fallback value. A function that needs it fails loudly when it is missing.

5. **Start development server using Netlify**

   ```bash
   npm run dev
   ```

   This starts both the Vite dev server and Netlify Functions locally.

### Cloudflare Tunnel Setup (Optional)

For secure external access during development (useful for webhook testing or mobile device testing):

1. **Install cloudflared**

   ```bash
   # macOS
   brew install cloudflare/cloudflare/cloudflared

   # Linux
   wget -q https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64.deb
   sudo dpkg -i cloudflared-linux-amd64.deb

   # Windows
   # Download from https://github.com/cloudflare/cloudflared/releases
   ```

2. **Authenticate with Cloudflare**

   ```bash
   cloudflared tunnel login
   ```

3. **Create and configure tunnel**

   ```bash
   # Create tunnel
   cloudflared tunnel create bi-forecast-dev

   # Get tunnel ID (save this)
   cloudflared tunnel list
   ```

4. **Create config file** (`~/.cloudflared/config.yml`)

   ```yaml
   tunnel: YOUR_TUNNEL_ID
   credentials-file: /Users/YOUR_USERNAME/.cloudflared/YOUR_TUNNEL_ID.json

   ingress:
     - hostname: your-subdomain.yourdomain.com
       service: http://localhost:8888
     - service: http_status:404
   ```

5. **Run tunnel**

   ```bash
   # In a separate terminal
   cloudflared tunnel run bi-forecast-dev
   ```

6. **Update OAuth redirect URIs**
   - Add your tunnel URL to Google OAuth authorized origins
   - Update QBO redirect URI to use tunnel domain
   - Update `.env` with tunnel URL for `URL` variable

This allows secure HTTPS access to your local development server for webhook testing and mobile device debugging.

### Google OAuth Setup

1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Create a new project or select existing
3. Enable the Google+ API
4. Create OAuth 2.0 credentials
5. Add your domain to authorized origins
6. Add redirect URIs for your authentication flow

### QuickBooks Online Setup

1. Create a [QuickBooks Developer Account](https://developer.intuit.com/)
2. Create a new app in the Developer Dashboard
3. Configure OAuth 2.0 redirect URIs
4. Get your Client ID and Client Secret
5. Set up sandbox company for testing

### Pipedrive Setup

1. Go to your Pipedrive account settings
2. Navigate to API section
3. Generate a new API token
4. Configure custom fields with the IDs specified in REQUIREMENTS.md

### Deployment

#### Netlify Deployment

1. **Connect to Netlify**

   ```bash
   # Install Netlify CLI
   npm install -g netlify-cli

   # Login and link site
   netlify login
   netlify init
   ```

2. **Configure Environment Variables**
   - Go to Netlify dashboard > Site settings > Environment variables
   - Add all variables from `.env.example`
   - Update URLs to production values

3. **Enable Scheduled Functions**
   - Schedules are set in `netlify.toml`; after a deploy, check the Functions tab shows `scheduled-prefetch` as Scheduled

4. **Deploy**
   ```bash
   npm run deploy
   ```

## Current Implementation Status

### ✅ Fully Implemented Features

#### Dashboard

- Interactive 24-month revenue chart with Chart.js and horizontal reference lines
- Negative revenue (e.g. a reversing journal entry) lowers the bar's base and is drawn hatched, so the top of each bar lands on the month's net total
- Chart totals strip: per-revenue-type and grand totals (plus per-month average) for the months currently plotted; clicking a type or its legend entry hides it and drops it from the total
- Quick Ranges menu including a "Next 3 Months" range (first of next month through +3)
- Historical date selector for viewing past forecasts
- Key metrics cards (current month, 3-month, 1-year totals, 30-day unbilled, days cash, days of work)
- Days of Work card: horizon (in days) until booked revenue can no longer sustain the target margin / break-even, shown won vs forecasted — "how long until we run out of work if we win nothing more?". Later months' revenue is spread back over leaner ones (the horizon is the last point cumulative revenue still clears the bar), so an under-target current month does not zero the card
- Days Cash card combines cash-only and cash + AR runway side by side; a Days of Cash Offset (e.g. a debt balance) comes off both the days and the dollar amounts, and an info icon says how much
- 1-Year Forecast spans the first of next month through +12 months (e.g. Jul 1 – Jun 30), so monthly recurring is counted for a full 12 months rather than 11 (the current month's recurring is already billed as invoiced)
- Weighted sales control (Off, Actual, ×N, ≥X%) with real-time recalculation
- Transaction details modal with drill-down functionality and discrepancy detection
- Real-time refresh timestamps with loading indicators and tooltips
- Mobile-responsive design with touch interactions
- Company financial settings (target net margin, monthly expenses override, days of cash offset)

#### Revenue Calculation Engine

- All 6 revenue components implemented and tested
- Real-time calculations with QuickBooks and Pipedrive data
- Multi-month deal distribution for accurate weighted sales forecasting
- Historical archive system with daily snapshots
- Manual refresh capabilities with real-time status indicators
- Enhanced transaction details with comprehensive invoice breakdowns

#### Authentication & Security

- Google SSO with domain validation, verifying the ID token signature against Google's published keys
- JWT token management with secure storage
- Encrypted OAuth tokens in MongoDB
- Company-level data isolation

#### API Integrations

- QuickBooks Online OAuth2 flow fully functional
- Pipedrive API key authentication and validation
- Automated daily data refresh via Netlify scheduled functions
- Real-time API connection status monitoring

#### Exception Management

- Overdue deals tracking from Pipedrive
- Past delayed charges identification
- Won unscheduled deals monitoring
- Exception resolution workflows

#### Balance Monitoring

- Asset account balances from QuickBooks
- Aged A/R reporting with configurable buckets
- Real-time balance updates with sync timestamps
- Receive Payment: search open invoices by client, oldest checked automatically; one payment marks every checked invoice paid

#### Progressive Web App

- PWA manifest configured for installation
- Service worker ready for implementation
- Mobile-optimized interface
- Responsive design across all screen sizes

### Usage

1. **Initial Setup**
   - Sign in with Google (creates company from email domain)
   - Connect QuickBooks via OAuth2 in Settings
   - Add Pipedrive API key in Settings
   - System automatically refreshes data

2. **Daily Operations**
   - View real-time revenue dashboard
   - Select historical dates to compare past forecasts
   - Monitor exceptions for items needing attention
   - Check asset balances and A/R aging
   - Toggle weighted sales to see impact on forecasts
   - Drill down into specific transactions via chart clicks

## Architecture

### Database Collections

- **companies** - Multi-tenant company data with financial settings
- **users** - User profiles with company associations
- **oauth_tokens** - Encrypted API credentials per company
- **revenue_archives** - Daily snapshots of all revenue data with enhanced calculations
- **transaction_details_cache** - Prefetched transaction details for last year through next year with 30-day TTL
- **exceptions** - Tracked exception items
- **oauth_clients**, **oauth_codes**, **mcp_grants** - AI tools connected over MCP; tokens are stored only as hashes. Indexes come from `npm run indexes`
- **customer_names_cache** - QuickBooks customer names used to attribute journal entries, one per company, reused for an hour
- **client_aliases** - Client name mappings for accurate revenue attribution across systems (spelling variants only; exact names are matched automatically from the QuickBooks customer list)

### Netlify Functions (API Endpoints)

#### Authentication

- `auth-google.js` - Google OAuth login
- `auth-current.js` - Get current user session
- `auth-logout.js` - Logout (client-side token removal)

#### Revenue Data

- `revenue-current.js` - Current revenue forecast calculations with data caching
- `revenue-historical.js` - Historical archived data retrieval
- `revenue-refresh-qbo.js` - Manual QuickBooks data refresh with optimized API calls and background transaction caching
- `revenue-refresh-pipedrive.js` - Manual Pipedrive data refresh reusing existing QB data to minimize API calls
- `transaction-details.js` - Drill-down transaction data with cache-first retrieval
- `transaction-details-month.js` - All six components' transactions for one `?month=YYYY-MM`, cache-first, for Revenue by Client
- `transaction-details-year.js` - The same for all twelve months of one `?year=YYYY`, from one set of QuickBooks calls
- `client-invoice-dates.js` - Each client's first and last invoice date, and whether revenue is planned
- `expenses-by-vendor.js` - Monthly vendor expenses for `?start=YYYY-MM&end=YYYY-MM` (up to 24 months) from the QuickBooks `VendorExpenses` report
- `revenue-by-year.js` - One calendar year's income by account and by client for `?year=YYYY`, from the QuickBooks `ProfitAndLoss` report summarized by customer
- `invoices-list.js` - Open invoices, every page, live or as of an archived date
- `payment-record.js` - One QuickBooks payment applied across one or more invoices of the same customer
- `metrics-plain.cjs` - **Unauthenticated** plain-text endpoint returning 10 key metrics, one rounded integer per line for spreadsheet paste: 30d unbilled, 1-year forecast, 3-month forecast, 3-month won, AR, days cash, then days of work — won @ target margin, forecasted @ target margin, won @ break-even, forecasted @ break-even. Accepts optional `?as_of=YYYY-MM-DD` for historical snapshots. Selects the archive stamped during the as-of day (matching the dashboard's data) rather than a stale prior archive
- `services/transaction-details-cache.js` - Transaction details prefetching and caching service (last year through next year)
- `services/revenue-calculator.js` - Core revenue calculation engine with data caching and API call optimization

#### OAuth & API Management

- `qbo-oauth-start.js` - Initiate QuickBooks OAuth flow
- `qbo-oauth-callback.js` - Handle QuickBooks OAuth callback
- `pipedrive-connect.js` - Save and validate Pipedrive API key

#### Company & Settings

- `company-update.js` - Company settings management
- `settings-status.js` - API connection status checks
- `client-aliases.js` - Client alias data retrieval
- `settings.js` - Client alias management and updates

#### Slack Sharing

- `share-chart.js` - Post the forecast chart to Slack as a PNG
- `share-client-revenue.js` - Post the client revenue breakdown as a formatted Block Kit message, with the pie chart attached as a thread reply
- `services/slack.js` - Slack API wrapper (messages, Block Kit, threaded file uploads)

#### MCP Server

- `mcp.js` - Read-only MCP endpoint at `/mcp` with four tools: `revenue_by_year`, `revenue_by_client`, `compare_clients`, `client_detail`
- `oauth-register.js`, `oauth-authorize.js`, `oauth-token.js`, `oauth-metadata.js`, `oauth-resource.js` - The OAuth sign-in an AI tool connects through
- `mcp-grants.js` - Lists and disconnects the signed-in user's connected tools
- `services/mcp-tools.js`, `services/client-reports.js` - Tool definitions and the reports behind them

#### Scheduled Tasks

- `scheduled-prefetch.js` - Starts the transaction prefetch for every company at 00:05 and 09:05 UTC (schedule in `netlify.toml`)
- `prefetch-transaction-details-background.js` - Background function that fills the transaction cache; requires a server-signed job token
- `scheduled-archive.js` - Archives a day's data. Not on a schedule today; archives are written by the refresh endpoints

#### Development & Testing

- `qbo-test.js` - QuickBooks API testing
- `qb-raw-data.js` - Raw QuickBooks data analysis
- `test-september-data.js` - September data validation

## Code Quality

- **Prettier** is the source of truth for formatting: `npm run format`, `npm run format:check`
- **ESLint** covers what a formatter cannot — a name used but never imported or defined:
  `npm run lint`
- **Vitest** for tests: `npm run test:run`. Every view and component has a mount test, because a
  setup-time error is otherwise invisible to the rest of the suite.

## Security

- Google ID tokens are verified against Google's published signing keys (`utils/google-token.js`)
- JWT-based authentication with 7-day expiry; `JWT_SECRET` is required and has no fallback
- Encrypted OAuth tokens in database using AES encryption
- Domain-based company isolation
- Responses are limited to `ALLOWED_ORIGINS`, or the site's own `URL` when that is unset
- Error details are logged but withheld from responses in production
- Input validation and sanitization
- Rate limiting (handled by Netlify)

## Recent Enhancements

### API Optimization & Performance Improvements (Latest)

- **QuickBooks API Rate Limit Prevention**: Eliminated N+1 query patterns and added 100ms spacing between API calls
- **Data Caching**: QBO and Pipedrive data cached in RevenueCalculator instance and reused across operations
- **Optimized Refresh Operations**:
  - QB refresh reduced from ~14 to ~8 API calls (43% reduction)
  - Pipedrive refresh reduced from ~16 to ~2 API calls (87.5% reduction) by reusing existing QB data
- **Extended Transaction Cache**: Prefetch window expanded from 3 to 6 months (prev 2, current, next 3)
- **20-Second Debounce**: Prevents accidental rapid refresh clicks with helpful countdown messages
- **Consolidated Refresh UI**: Single "Refresh All Data" button replaces separate QB/Pipedrive buttons
- **Profit & Margin Display**: This Month and 3-Month Forecast cards now show estimated profit and net margin %
- **Data Verification**: Chart subtitle displays actual data dates from API to verify loaded data
- **Improved Error Handling**: Friendly modal messages when comparison dates have no archived data
- **Auto-clearing Invalid Dates**: Comparison dates automatically cleared when no data exists
- **Fixed Date Input Debouncing**: Loading spinners only appear after 1 second of no typing

### Transaction Details Caching & Comparison Views

- **Transaction Caching System**: Prefetches and caches transaction details for 6 months (prev 2, current, next 3) in MongoDB
- **Background Prefetching**: Runs automatically during QBO and Pipedrive refresh operations without blocking user
- **Instant Chart Drill-down**: Chart clicks now load transaction details instantly from cache
- **Comparison Date Selector**: View historical forecasts side-by-side with current data
- **Loading Indicators**: Clear visual feedback when changing date ranges to prevent UI flashing
- **Smart Chart Updates**: Chart properly recreates when comparison datasets are added or removed
- **Enhanced Transaction Modal**:
  - Tabbed interface for Transactions and Clients views
  - Transaction type filtering with toggle checkboxes
  - Sorting options (amount, date, customer, description)
  - Point value display alongside dollar amounts using configurable price per point
- **Price Per Point Setting**: Company-level configuration for point-to-dollar conversion in transaction details
- **Improved QBO Integration**: Fixed delayed charges parsing to correctly identify uninvoiced items

### Client Revenue Attribution

- **Client Breakdown Modal**: Click any month on the revenue chart to see revenue by client
- **Client Alias System**: Map alternative client names to primary names for accurate tracking across systems
- **Settings Management**: Inline edit forms for managing client aliases with toast notifications
- **Journal Entry Matching**: Entity references first, then description text matched against both client aliases and real client names (longest match wins), so a client with no alias record still groups with its own invoices
- **Export/Import Tools**: Scripts for migrating client aliases from development to production
- **Comprehensive Attribution**: All 6 revenue components attributed to specific clients
- **Share to Slack**: Post the breakdown as real, selectable Slack text rather than a screenshot — clients at or above a threshold (default $3,000) are listed individually, smaller ones roll up into a single reconciling line, and the pie chart is attached as a thread reply

### Chart & Visualization Improvements

- **Horizontal Reference Lines**: Chart now displays monthly expense levels and target revenue lines based on configured net margins
- **Fixed Chart Totals**: Eliminated duplicate calculations that caused incorrect total labels above bars
- **Enhanced Tooltips**: Absolute datetime tooltips on hover for refresh timestamps

### Multi-month Deal Distribution

- **Accurate Weighted Sales**: Fixed multi-month Pipedrive deals to properly distribute weighted sales across their full project duration
- **Consistent Transaction Details**: Transaction details modal now uses the same multi-month logic as the main chart, eliminating discrepancies
- **Debug Improvements**: Added comprehensive logging and discrepancy warnings

### Company Financial Settings

- **Target Net Margin**: Configurable company-wide target net margin percentage (1-50%)
- **Monthly Expenses Override**: Optional override for monthly expenses used in cash flow calculations
- **Days of Cash Offset**: Optional dollar amount (e.g. a debt balance) subtracted from cash before dividing by monthly expenses. Applies to Days Cash, Days Cash + AR, the comparison column and `metrics-plain`
- **Reference Line Integration**: Chart reference lines automatically update based on company settings

### User Experience Enhancements

- **Real-time Refresh Status**: Live timestamps showing when data was last refreshed with relative time display
- **Loading Indicators**: Spinner animations on refresh buttons and payment recording to prevent double-clicks
- **Enhanced Transaction Details**: Monthly recurring breakdowns now show individual invoices instead of generic "Baseline" entries
- **Sorted Invoice Lists**: Monthly recurring invoices sorted by dollar amount (highest first)
- **Toast Notifications**: Non-intrusive feedback for user actions replacing browser alerts

### Development Experience

- **Localhost Auth Bypass**: Optional authentication bypass for local API testing
- **ID-based Tracking**: Prevents focus jumping issues during form editing

### Code Quality & Architecture

- **Eliminated Duplication**: Consolidated duplicate revenue calculator implementations
- **Reusable Composables**: Created `useDataRefresh` and `useToast` composables for common patterns
- **Consistent Error Handling**: Standardized error handling across refresh operations
- **Client Alias Resolution**: Centralized logic for mapping client names across all revenue components
- **Single Client Matcher**: `matchClientFromText()` is shared by the transaction-details modal and the by-client totals, so both views attribute journal entries identically

## Future Enhancements

- Journal entry tool for revenue deferrals
- Real-time bank balance integration (Plaid)
- Date comparison views for forecast analysis
- ML-based forecast predictions
- Email alert integrations (Slack sharing and failure alerts are shipped)
- Budget vs actual comparisons
- Advanced export capabilities (CSV, Excel)
- Client-level historical trends and analytics

## Contributing

1. Fork the repository
2. Create feature branch (`git checkout -b feature/amazing-feature`)
3. Commit changes (`git commit -m 'Add amazing feature'`)
4. Push branch (`git push origin feature/amazing-feature`)
5. Open Pull Request

## License

This project is proprietary software. All rights reserved.
