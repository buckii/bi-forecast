# Letting an AI tool read revenue

The app is an MCP server at `<URL>/mcp` (production: `https://forecast.buckeyeinnovation.com/mcp`) and tells a tool its
name is BI Forecast. Claude (claude.ai and Claude Desktop) connects with OAuth, a signed-in
user approves it once on a consent page, and the tool can then read revenue through the tools below. One tool changes
something, and only for an admin (see Editing).

`URL` is Netlify's own variable for the site's main address. Every address below is built from it, so a connector
must use the address Settings shows, not the `netlify.app` one.

## Tools

In `services/mcp-tools.js`; the reports are in `services/client-reports.js` and the aliases in `services/client-aliases.js`.

| Tool                  | Answers                                                                                          |
| --------------------- | ------------------------------------------------------------------------------------------------ |
| `revenue_by_year`     | Up to 6 years: totals, totals by revenue type, new vs existing clients, and each client's amount |
| `revenue_by_client`   | Up to 24 months: one row per client with an amount per month and per revenue component           |
| `compare_clients`     | Two ranges, each with its own components: clients missing from B, only in B, and in both         |
| `client_detail`       | One client's transactions over a range                                                           |
| `client_aliases`      | Each primary client name with its other spellings, optionally filtered by `search`               |
| `edit_client_aliases` | Adds or removes spellings of one client, creating its entry if needed. Admin connections only    |

- Month tools use `loadMonthTransactions` (`services/month-transactions.js`), the same loader and cache as Revenue by
  Client, and all six components unless `types` narrows them. The grouping in `services/client-revenue.js` is a server
  copy of `src/lib/client-totals.js`; `client-revenue.test.js` runs both over one fixture and fails on a difference.
  The page and `revenue_by_year` load each year through `services/yearly-summary.js`, so they share one new vs existing split.
- A cold month takes 2 to 3 seconds, so a long range may not finish in one call. No month starts after
  `LOAD_BUDGET_MS` (15 seconds); the tool then answers `ready: false` with the months still to load and no totals,
  and the same call again continues from the cache.
- `revenue_by_client` and `client_detail` take `scenario` (`actual`, `multiply`, `threshold`) with `scenario_factor`
  (1-10) or `scenario_min` (0-100), echo what they applied, and `client_detail` gives each weighted sales row its
  `probability`. `revenue_by_year` comes from the QuickBooks Profit and Loss alone, so no scenario applies to it.
- Every answer carries `fetched_at`, the oldest fetch among the months it used. `refresh: true` refetches months older
  than 10 minutes.
- An answer stays under 40,000 characters. A cut list says `truncated: true`, gives its total, and names the argument
  that fetches more.
- `compare_clients` matches names trimmed and ignoring case, nothing looser. A client spelled differently in
  QuickBooks and Pipedrive shows as missing on one side and extra on the other until it has an alias.

## Connecting

1. The user copies the server address from Settings → AI Tools (`AiToolsCard.vue`) and adds it in the AI tool as a
   custom connector.
2. The tool calls `/mcp` with no token and gets a 401 whose `WWW-Authenticate` header points at
   `/.well-known/oauth-protected-resource/mcp` (`oauth-resource.js`). That names this app as where to sign in,
   described at `/.well-known/oauth-authorization-server` (`oauth-metadata.js`).
3. The tool registers itself at `/api/oauth-register`. Anyone can register: a client is only a name and the addresses
   it may return to, and it gets nothing until a user approves it. A return address must be `https` on one of
   `AI_TOOL_HOSTS` (`claude.ai`, `claude.com`), or `http` on localhost for a desktop tool (its port may
   differ each time), and at most 2,000 characters. Registering is limited to 10 a minute per IP (`netlify.toml`). A
   client is forgotten 90 days after it registered.
4. The tool sends the user to `/oauth/authorize` (`AuthorizeView.vue`). A signed-out user goes through `/login` and
   comes back to the same address; `safeReturnPath()` only allows a path inside the app. The page shows the tool's
   name, where it returns to, the company, and what can be read. Anyone can pick a name, so the return address is what
   the user checks. `/oauth/*` is sent with `X-Frame-Options: DENY` so no other site can frame it.
5. A request that doesn't check out (unknown client, a return address that wasn't registered exactly, no S256 PKCE) is
   explained on the page and never redirected.
6. Allow calls `POST oauth-authorize`, which needs the app session, and returns the redirect with a one-time code that
   lasts 5 minutes. Any signed-in user with a company can connect a tool; no role is needed.
7. The tool trades the code at `/api/oauth-token` with its PKCE verifier for an access token (1 hour) and a refresh
   token. Clients have no secret, so PKCE is required.

In claude.ai: Settings → Connectors → Add custom connector, paste the server address, then Connect. Claude Desktop
uses the same connectors.

## Tokens and grants (`services/oauth-server.js`)

- `mcp_grants`: `userId`, `companyId`, `clientId`, `clientName`, `accessHash`, `accessExpiresAt`, `refreshHash`,
  `prevRefreshHash`, `refreshExpiresAt`, `createdAt`, `lastUsedAt`. `oauth_clients` and `oauth_codes` hold the
  registrations and the pending codes.
- Tokens and codes are random, and only their keyed hashes (HMAC with `JWT_SECRET`) are stored. Changing `JWT_SECRET`
  disconnects every tool.
- On every `/mcp` call the user and company are read again from the grant. The grant holds while the user exists and
  still belongs to the company it was given for. The company never comes from a tool argument.
- An access token is accepted only by `findMcpGrant()`, which only `mcp.js` calls. `/mcp` never takes the app's
  session token, `getCurrentUser` never takes an MCP token, and `BYPASS_AUTH_LOCALHOST` does not apply to `/mcp`.
- Each refresh replaces both tokens. A refresh token that turns up a second time was copied, so the grant is removed
  and the tool has to be connected again. A grant not refreshed for 30 days expires.
- Settings → AI Tools (`mcp-grants.js`) lists the user's own tools with when each last read anything. Disconnect
  removes the grant, and the tool's next call gets a 401. Signing out of the app does not end a grant.
- Indexes, including the TTLs that clear expired codes, grants, and clients, are created by `npm run indexes`
  (`scripts/indexes.cjs`).

`mcp.js` answers each POST with one JSON reply and keeps no session between calls. `services/mcp-server.js` lists the
tools from `services/mcp-tools.js` as read-only and turns a thrown error into a tool error: its message when its status
is under 500, a generic sentence otherwise.

## Editing

A tool marked `writes` is listed and run only when the grant's `canEdit` is true. That needs both an admin who saw
"Because you're an admin, it can change" on the consent page (the code and then the grant record `canEdit`), and a
user who is still an admin on this call. A connection approved before this existed, or by a viewer later made admin,
stays read-only until it is connected again. `edit_client_aliases` refuses a name that already belongs to another
client, so a name always resolves to one client. Revenue tools see the change once a month is fetched again
(`refresh: true`, or the next day's cache).

## Redirects

Netlify applies only the top-level `[[redirects]]` in `netlify.toml`, in order. The API and MCP rules come first and
the app's `/*` fallback last; the `/src`, `/@vite`, `/@id`, `/@fs` and `/node_modules` pass-throughs ahead of it keep
Vite's files reachable under `netlify dev`.

## Not built

- Tools that change anything other than client aliases.
- Calls from a web page on another site (no CORS headers), which only browser-based test tools need.
- Tools with their own app scheme as a return address, or on a web host not in `AI_TOOL_HOSTS`.
