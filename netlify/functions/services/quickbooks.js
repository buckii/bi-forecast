// Using built-in fetch API
const { getCollection } = require('../utils/database.js')
const { addDays, monthStartString, toDateString } = require('../utils/dates.js')
const { decrypt, encrypt } = require('../utils/encryption.js')

const QB_PAGE_SIZE = 100
// Spacing between pages keeps a long pagination under QuickBooks' 500 requests a minute.
const PAGE_DELAY_MS = 100
// 5,000 rows: several years of invoices at the current pace, well past the 19-month archive window.
const DEFAULT_MAX_PAGES = 50
// Waits before retrying a throttled request; together they stay inside a function's 60 seconds.
const THROTTLE_DELAYS_MS = [3_000, 7_000, 15_000]
// Refresh early so a token cannot lapse between the expiry check and the request that uses it.
const TOKEN_EXPIRY_MARGIN_MS = 5 * 60 * 1000
// A customer added within the hour can miss journal entry name matching until the saved list expires.
const CUSTOMER_NAMES_TTL_MS = 60 * 60 * 1000
// Intuit rotates the refresh token, so a second refresh racing the first with the old one is rejected.
const refreshesInFlight = new Map()

// 424, not 401: a disconnected integration must surface its message, not log the user out.
function notConnectedError() {
  const err = new Error('QuickBooks not connected. Please connect your QuickBooks account.')
  err.statusCode = 424
  return err
}

class QuickBooksService {
  constructor(companyId) {
    this.companyId = companyId
    // Use sandbox URL if QBO_SANDBOX env var is set, otherwise use production
    this.baseUrl =
      process.env.QBO_SANDBOX === 'true'
        ? 'https://sandbox-quickbooks.api.intuit.com'
        : 'https://quickbooks.api.intuit.com'
  }

  async getAccessToken() {
    const tokensCollection = await getCollection('oauth_tokens')
    const tokenDoc = await tokensCollection.findOne({
      companyId: this.companyId,
      service: 'qbo',
    })

    if (!tokenDoc) {
      throw notConnectedError()
    }

    // Check if token is expired and refresh if needed
    if (Date.now() > new Date(tokenDoc.expiresAt).getTime() - TOKEN_EXPIRY_MARGIN_MS) {
      return await this.refreshToken(tokenDoc)
    }

    return {
      accessToken: decrypt(tokenDoc.accessToken),
      realmId: tokenDoc.realm,
    }
  }

  refreshToken(tokenDoc) {
    const key = String(this.companyId)
    if (!refreshesInFlight.has(key)) {
      refreshesInFlight.set(
        key,
        this.requestNewToken(tokenDoc).finally(() => refreshesInFlight.delete(key)),
      )
    }
    return refreshesInFlight.get(key)
  }

  async requestNewToken(tokenDoc) {
    const refreshToken = decrypt(tokenDoc.refreshToken)

    const response = await fetch('https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Authorization: `Basic ${Buffer.from(`${process.env.QBO_CLIENT_ID}:${process.env.QBO_CLIENT_SECRET}`).toString('base64')}`,
      },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
      }),
    })

    if (!response.ok) {
      throw new Error(`Failed to refresh QuickBooks token: ${response.status} ${await response.text()}`)
    }

    const tokenData = await response.json()

    // Update token in database
    const tokensCollection = await getCollection('oauth_tokens')
    await tokensCollection.updateOne(
      { _id: tokenDoc._id },
      {
        $set: {
          accessToken: encrypt(tokenData.access_token),
          refreshToken: encrypt(tokenData.refresh_token),
          expiresAt: new Date(Date.now() + tokenData.expires_in * 1000),
          updatedAt: new Date(),
        },
      },
    )

    return {
      accessToken: tokenData.access_token,
      realmId: tokenDoc.realm,
    }
  }

  async makeRequest(endpoint, realmId, accessToken, retryCount = 0, options = {}) {
    const url = `${this.baseUrl}/v3/company/${realmId}/${endpoint}`

    const fetchOptions = {
      method: options.method || 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
        ...(options.headers || {}),
      },
    }

    // Add body for POST/PUT requests
    if (options.body) {
      fetchOptions.body = options.body
    }

    let response = await fetch(url, fetchOptions)
    for (const delay of THROTTLE_DELAYS_MS) {
      if (response.status !== 429) break
      await new Promise((resolve) => setTimeout(resolve, delay))
      response = await fetch(url, fetchOptions)
    }

    if (!response.ok) {
      // Capture intuit_tid header for error tracking
      const intuitTid = response.headers.get('intuit_tid')
      const errorText = await response.text()

      console.error('QuickBooks API Error:', {
        status: response.status,
        intuit_tid: intuitTid,
        url: url,
        error: errorText,
        retryCount: retryCount,
      })

      // If we get 401 or 403 (authentication errors) and haven't retried yet,
      // try to refresh the token and retry the request
      if ((response.status === 401 || response.status === 403) && retryCount === 0) {
        try {
          // Force refresh the token by getting a new one
          const tokensCollection = await getCollection('oauth_tokens')
          const tokenDoc = await tokensCollection.findOne({
            companyId: this.companyId,
            service: 'qbo',
          })

          if (tokenDoc) {
            // Force refresh by calling refreshToken directly
            const refreshedAuth = await this.refreshToken(tokenDoc)

            // Retry the request with the new token and same options
            return await this.makeRequest(
              endpoint,
              refreshedAuth.realmId,
              refreshedAuth.accessToken,
              retryCount + 1,
              options,
            )
          }
        } catch (refreshError) {
          console.error('[QBO] Token refresh failed:', refreshError.message)
          // Fall through to throw the original error
        }
      }

      const apiError = new Error(
        `QuickBooks API error: ${response.status} ${errorText}${intuitTid ? ` (intuit_tid=${intuitTid})` : ''}`,
      )
      // A stale SyncToken means someone else edited the record first.
      if (/stale object/i.test(errorText)) apiError.statusCode = 409
      throw apiError
    }

    return await response.json()
  }

  /**
   * Every row of a query, page by page. QuickBooks returns at most 100 rows per query and says
   * nothing when it stops, so a single query silently drops the oldest rows of a busy date range.
   */
  async queryAllPages(entity, clause, maxPages = DEFAULT_MAX_PAGES) {
    const { accessToken, realmId } = await this.getAccessToken()
    const rows = []

    for (let page = 0; page < maxPages; page++) {
      const startPosition = page * QB_PAGE_SIZE + 1
      const query = `SELECT * FROM ${entity} ${clause} STARTPOSITION ${startPosition} MAXRESULTS ${QB_PAGE_SIZE}`
      const data = await this.makeRequest(`query?query=${encodeURIComponent(query)}`, realmId, accessToken)
      const pageRows = data.QueryResponse?.[entity] || []
      rows.push(...pageRows)

      if (pageRows.length < QB_PAGE_SIZE) return rows
      await new Promise((resolve) => setTimeout(resolve, PAGE_DELAY_MS))
    }

    console.warn(`[QBO] ${entity} stopped at ${maxPages} pages (${rows.length} rows); older rows were not fetched`)
    return rows
  }

  async getInvoices(startDate, endDate, maxPages) {
    return this.queryAllPages(
      'Invoice',
      `WHERE TxnDate >= '${startDate}' AND TxnDate <= '${endDate}' ORDER BY TxnDate DESC`,
      maxPages,
    )
  }

  /**
   * Every transaction of one type, 'Invoice' or 'SalesReceipt', as a report of date, customer and amount: one quick
   * call, where the full records take a minute.
   */
  async getTransactionList(type) {
    const { accessToken, realmId } = await this.getAccessToken()
    const endDate = `${new Date().getFullYear() + 2}-12-31`
    return this.makeRequest(
      `reports/TransactionList?start_date=2000-01-01&end_date=${endDate}&transaction_type=${type}&columns=tx_date,name,subt_nat_amount`,
      realmId,
      accessToken,
    )
  }

  async getJournalEntries(startDate, endDate, maxPages) {
    return this.queryAllPages(
      'JournalEntry',
      `WHERE TxnDate >= '${startDate}' AND TxnDate <= '${endDate}' ORDER BY TxnDate DESC`,
      maxPages,
    )
  }

  /** Every liability account, inactive ones too: a deleted account still carries its old entries. */
  async getAllLiabilityAccounts() {
    const { accessToken, realmId } = await this.getAccessToken()
    const query =
      "SELECT * FROM Account WHERE AccountType = 'Other Current Liability' AND Active IN (true, false) MAXRESULTS 1000"
    const data = await this.makeRequest(`query?query=${encodeURIComponent(query)}`, realmId, accessToken)
    return data.QueryResponse?.Account || []
  }

  /** Every line ever posted to these accounts, future-dated ones included, in one report call. */
  async getGeneralLedger(accountIds, endDate) {
    const { accessToken, realmId } = await this.getAccessToken()
    const columns = 'tx_date,txn_type,doc_num,memo,account_name,subt_nat_amount'
    const endpoint =
      `reports/GeneralLedger?start_date=2000-01-01&end_date=${endDate}&accounting_method=Accrual` +
      `&account=${accountIds.join(',')}&columns=${columns}`
    return this.makeRequest(endpoint, realmId, accessToken)
  }

  async getDelayedCharges(startDate, endDate) {
    const { accessToken, realmId } = await this.getAccessToken()

    try {
      // Use TransactionList report - QB doesn't support direct DelayedCharge queries
      // Explicitly request columns including inv_date to filter uninvoiced charges
      const columns = ['tx_date', 'txn_type', 'doc_num', 'name', 'account_name', 'inv_date', 'subt_nat_amount']
      const reportUrl = `reports/TransactionList?start_date=${startDate}&end_date=${endDate}&transaction_list=Charge&columns=${columns.join(',')}`
      const reportData = await this.makeRequest(reportUrl, realmId, accessToken)

      // Parse the report with the specified column structure
      const delayedCharges = this.parseChargeReportBasic(reportData)

      return delayedCharges
    } catch (error) {
      console.error('[QBO] Error fetching delayed charges:', error.message)
      // Return empty array instead of failing
      return []
    }
  }

  async getProfitAndLoss(startDate, endDate) {
    const { accessToken, realmId } = await this.getAccessToken()

    const endpoint = `reports/ProfitAndLoss?start_date=${startDate}&end_date=${endDate}&summarize_column_by=Month`
    const data = await this.makeRequest(endpoint, realmId, accessToken)

    return this.parseReportData(data)
  }

  async getVendorExpenses(startDate, endDate) {
    const { accessToken, realmId } = await this.getAccessToken()
    const endpoint = `reports/VendorExpenses?start_date=${startDate}&end_date=${endDate}&summarize_column_by=Month`
    return this.makeRequest(endpoint, realmId, accessToken)
  }

  /** The whole year, or January through `lastMonth` ('YYYY-MM'). */
  async getProfitAndLossByCustomer(year, lastMonth = `${year}-12`) {
    const endDate = toDateString(addDays(monthStartString(`${lastMonth}-01`, 1), -1))
    const { accessToken, realmId } = await this.getAccessToken()
    const endpoint =
      `reports/ProfitAndLoss?start_date=${year}-01-01&end_date=${endDate}` +
      '&summarize_column_by=Customers&accounting_method=Accrual'
    return this.makeRequest(endpoint, realmId, accessToken)
  }

  async getMonthlyExpenses(year, month) {
    const startDate = `${year}-${month.toString().padStart(2, '0')}-01`
    const lastDay = new Date(year, month, 0).getDate()
    const endDate = `${year}-${month.toString().padStart(2, '0')}-${lastDay}`

    const { accessToken, realmId } = await this.getAccessToken()
    const endpoint = `reports/ProfitAndLoss?start_date=${startDate}&end_date=${endDate}`
    const data = await this.makeRequest(endpoint, realmId, accessToken)

    return this.parseExpensesFromProfitLoss(data)
  }

  parseExpensesFromProfitLoss(reportData) {
    let totalIncome = 0
    let netOperatingIncome = 0

    try {
      const rows = reportData.Rows?.Row || []

      for (const row of rows) {
        // Extract Total Income from Income group Summary
        if (row.group === 'Income' && row.Summary?.ColData) {
          const amount = row.Summary.ColData[1]?.value || '0'
          totalIncome = Math.abs(parseFloat(amount.replace(/[,$]/g, '')) || 0)
        }

        // Extract Net Operating Income from NetOperatingIncome group Summary
        if (row.group === 'NetOperatingIncome' && row.Summary?.ColData) {
          const amount = row.Summary.ColData[1]?.value || '0'
          netOperatingIncome = parseFloat(amount.replace(/[,$]/g, '')) || 0
        }
      }

      // Calculate expenses as the difference
      const totalExpenses = totalIncome - netOperatingIncome

      return Math.max(0, totalExpenses)
    } catch (error) {
      console.error('Error parsing expenses from P&L:', error)
      return 0
    }
  }

  async getAgedReceivables() {
    const { accessToken, realmId } = await this.getAccessToken()

    try {
      const endpoint = 'reports/AgedReceivables'
      const data = await this.makeRequest(endpoint, realmId, accessToken)

      // Try to parse the report data
      let result
      try {
        result = this.parseAgedReceivables(data)
      } catch (parseError) {
        return await this.getAgedReceivablesFromInvoices()
      }

      // If parsing returned empty data, try alternative approach
      if (result.total === 0 && result.details.length === 0) {
        return await this.getAgedReceivablesFromInvoices()
      }

      return result
    } catch (error) {
      console.error('QuickBooks aged receivables error:', error.message)

      // Try fallback approach
      try {
        return await this.getAgedReceivablesFromInvoices()
      } catch (fallbackError) {
        console.error('Fallback aged receivables also failed:', fallbackError.message)

        // Return empty but valid structure
        return {
          current: 0,
          days_1_15: 0,
          days_16_30: 0,
          days_31_45: 0,
          days_45_plus: 0,
          total: 0,
          details: [],
        }
      }
    }
  }

  async getCustomers(maxPages) {
    return this.queryAllPages('Customer', 'WHERE Active = true', maxPages)
  }

  /** Active customers' display and company names, saved for an hour because the list takes seconds to page through. */
  async getCustomerNames() {
    const cache = await getCollection('customer_names_cache')
    const cached = await cache.findOne({ _id: this.companyId })
    if (cached && Date.now() - cached.updatedAt.getTime() < CUSTOMER_NAMES_TTL_MS) return cached.names

    const names = (await this.getCustomers())
      .flatMap((customer) => [customer.DisplayName, customer.CompanyName])
      .filter(Boolean)
    await cache.updateOne({ _id: this.companyId }, { $set: { names, updatedAt: new Date() } }, { upsert: true })
    return names
  }

  async getAccounts() {
    const { accessToken, realmId } = await this.getAccessToken()

    // Only show Checking, Savings, and UndepositedFunds account types for balances
    const query =
      "SELECT * FROM Account WHERE AccountSubType IN ('Checking', 'Savings', 'UndepositedFunds') AND Active = true"
    const data = await this.makeRequest(`query?query=${encodeURIComponent(query)}`, realmId, accessToken)

    return data.QueryResponse?.Account || []
  }

  async getLiabilityAccounts() {
    const { accessToken, realmId } = await this.getAccessToken()

    const query =
      "SELECT * FROM Account WHERE AccountType IN ('Accounts Payable', 'Other Current Liability', 'Long Term Liability', 'Credit Card') AND Active = true"
    const data = await this.makeRequest(`query?query=${encodeURIComponent(query)}`, realmId, accessToken)

    return data.QueryResponse?.Account || []
  }

  parseChargeReportBasic(reportData) {
    // Extract basic delayed charge info from Transaction List Report
    // Each row represents ONE delayed charge (not line items)
    const delayedCharges = []

    try {
      const rows = reportData.Rows?.Row || []

      const processRows = (rowsToProcess) => {
        if (!Array.isArray(rowsToProcess)) return

        for (const row of rowsToProcess) {
          if (row.type === 'Section' && row.Rows) {
            processRows(row.Rows)
          } else if (row.type === 'Data' && row.ColData) {
            const colData = row.ColData || []

            // Based on requested columns (7 columns):
            // [0] = tx_date, [1] = txn_type, [2] = doc_num, [3] = name (customer),
            // [4] = account_name, [5] = inv_date, [6] = subt_nat_amount
            const date = colData[0]?.value || ''
            const transactionType = colData[1]?.value || ''
            const docNumber = colData[2]?.value || ''
            const customerName = colData[3]?.value || ''
            const invoiceDate = colData[5]?.value || ''
            const amount = colData[6]?.value || '0.00'

            // Only include uninvoiced charges (inv_date is empty)
            const isNotInvoiced = !invoiceDate || invoiceDate.trim() === '' || invoiceDate === '0-00-00'

            if (isNotInvoiced && (transactionType === 'Charge' || !transactionType)) {
              delayedCharges.push({
                DocNumber: docNumber,
                TxnDate: date,
                TotalAmt: parseFloat(amount.replace(/[$,]/g, '') || '0'),
                CustomerRef: {
                  name: customerName || 'Unknown Customer',
                  value: colData[3]?.id || '',
                },
                Id: `dc-${docNumber}`,
                Line: [],
              })
            }
          }
        }
      }

      processRows(rows)

      return delayedCharges
    } catch (error) {
      console.error('[QBO] Error parsing charge report:', error.message)
      return []
    }
  }

  parseChargeReport(reportData) {
    // Initialize map to group line items by delayed charge DocNumber
    const chargeMap = new Map()

    try {
      // QuickBooks reports have a complex nested structure
      // The actual data is in reportData.Rows.Row
      // Each row represents a LINE ITEM, not a full delayed charge
      const rows = reportData.Rows?.Row || []

      // Recursive function to process all rows and sub-rows
      const processRows = (rowsToProcess, depth = 0) => {
        if (!Array.isArray(rowsToProcess)) {
          return
        }

        for (const row of rowsToProcess) {
          if (row.type === 'Section' && row.Rows) {
            processRows(row.Rows, depth + 1)
          } else if (row.type === 'Data' && row.ColData) {
            // This is a data row containing ONE LINE ITEM from a delayed charge
            const colData = row.ColData || []

            // Extract key values based on ACTUAL column structure returned by QB API:
            // Col[0]=tx_date, Col[1]=txn_type, Col[2]=doc_num, Col[3]=name, Col[4]=sales_cust1, Col[5]=account_name, Col[6]=category, Col[7]=inv_date, Col[8]=subt_nat_amount
            const date = colData[0]?.value || '' // tx_date - Transaction Date
            const transactionType = colData[1]?.value || '' // txn_type - Transaction Type
            const docNumber = colData[2]?.value || '' // doc_num - Doc Number
            const customerName = colData[3]?.value || '' // name - Customer Name
            const account = colData[5]?.value || '' // account_name - Account Name
            const category = colData[6]?.value || '' // Category/Item
            const invoiceDate = colData[7]?.value || '' // inv_date - Invoice Date
            const amount = colData[8]?.value || '0.00' // subt_nat_amount - Amount

            // Since we're filtering for charges only at the API level, all transactions should be charges
            // But let's verify the transaction type if it's provided
            if (!transactionType || transactionType === 'Charge' || transactionType === '') {
              // Include charges that have NOT been invoiced yet
              // Invoice Date is empty or '0-00-00' means not yet invoiced
              const isNotInvoiced = !invoiceDate || invoiceDate.trim() === '' || invoiceDate === '0-00-00'

              if (isNotInvoiced) {
                // Get or create the delayed charge entry
                if (!chargeMap.has(docNumber)) {
                  chargeMap.set(docNumber, {
                    Id: colData[2]?.id || `dc-${docNumber}`,
                    DocNumber: docNumber || `DC-${Date.now()}`,
                    TxnDate: date,
                    TotalAmt: 0, // Will be calculated from line items
                    CustomerRef: {
                      name: customerName || 'Unknown Customer',
                      value: colData[3]?.id || '',
                    },
                    Line: [],
                  })
                }

                // Add this line item to the charge
                const charge = chargeMap.get(docNumber)
                const lineAmount = parseFloat(amount.replace(/[$,]/g, '') || '0')

                charge.Line.push({
                  Amount: lineAmount,
                  Description: category || account || '', // Use category (item) or account as description
                  DetailType: 'SalesItemLineDetail',
                  SalesItemLineDetail: {
                    ItemRef: {
                      name: category || '',
                      value: colData[6]?.id || '',
                    },
                    IncomeAccountRef: {
                      name: account || '',
                      value: colData[5]?.id || '',
                    },
                  },
                })

                // Update total
                charge.TotalAmt += lineAmount
              }
            }
          }
        }
      }

      processRows(rows)

      // Convert map to array
      const delayedCharges = Array.from(chargeMap.values())

      return delayedCharges
    } catch (error) {
      console.error('[QBO] Error parsing charge report:', error.message)
      return []
    }
  }

  parseReportData(reportData) {
    // Fallback method for other reports
    const rows = reportData?.report?.Rows || []
    const parsedData = []

    for (const row of rows) {
      if (row.type === 'Data' && row.ColData) {
        parsedData.push({
          name: row.ColData[0]?.value || '',
          amount: parseFloat(row.ColData[1]?.value || 0),
          date: row.ColData[2]?.value || null,
        })
      }
    }

    return parsedData
  }

  parseAgedReceivables(reportData) {
    const summary = {
      current: 0,
      days_1_15: 0,
      days_16_30: 0,
      days_31_45: 0,
      days_45_plus: 0,
      total: 0,
      details: [],
    }

    try {
      const rows = reportData.Rows?.Row || []

      // Log first few rows for debugging
      if (rows.length > 0) {
        for (let i = 0; i < Math.min(3, rows.length); i++) {
          const row = rows[i]
          if (row.type === 'Data' && row.ColData) {
            row.ColData.forEach((col, index) => {})
          }
        }
      }

      // Try to find data in various QB report structures for aged receivables
      let arRows = []

      if (reportData.Rows) {
        arRows = reportData.Rows
      } else if (reportData.report?.Rows) {
        arRows = reportData.report.Rows
      } else {
        // Try to find any array that might contain data
        for (const value of Object.values(reportData)) {
          if (Array.isArray(value) && value.length > 0) {
            arRows = value
            break
          }
        }
      }

      if (arRows.length > 0) {
        // Process each row in the report
        this.processAgedReceivablesRows(arRows, summary, 0)
      }

      return summary
    } catch (error) {
      console.error('[QBO] Error parsing aged receivables:', error.message)
      return summary
    }
  }

  processAgedReceivablesRows(rows, summary, depth = 0) {
    if (!Array.isArray(rows) || !rows || rows.length === 0) {
      return
    }

    for (const row of rows) {
      if (row.type === 'Section' && row.Rows && Array.isArray(row.Rows)) {
        this.processAgedReceivablesRows(row.Rows, summary, depth + 1)
      } else if (row.type === 'Data' && row.ColData) {
        // This is a data row - extract customer receivables data
        const colData = row.ColData || []

        colData.forEach((col, index) => {})

        // Handle variable column structures - QB reports can vary
        // We'll try to identify columns by content rather than position
        let customerName = ''
        let current = 0,
          days1_30 = 0,
          days31_60 = 0,
          days61_90 = 0,
          days90Plus = 0,
          total = 0

        // First column is typically customer name (non-numeric)
        if (colData[0] && colData[0].value && !colData[0].value.match(/^[\d$,.-]+$/)) {
          customerName = colData[0].value.trim()
        }

        // Parse numeric columns (skip first column which is customer name)
        const numericValues = []
        for (let i = 1; i < colData.length; i++) {
          const val = colData[i]?.value || ''
          const numericVal = parseFloat(val.replace(/[$,]/g, '') || '0')
          numericValues.push(numericVal)
        }

        // Assign numeric values based on typical aged receivables structure
        if (numericValues.length >= 6) {
          // Standard format: Current, 1-30, 31-60, 61-90, 90+, Total
          ;[current, days1_30, days31_60, days61_90, days90Plus, total] = numericValues
        } else if (numericValues.length >= 1) {
          // At minimum, get the total (usually last column)
          total = numericValues[numericValues.length - 1]
          // Distribute other values if available
          if (numericValues.length >= 2) current = numericValues[0]
          if (numericValues.length >= 3) days1_30 = numericValues[1]
          if (numericValues.length >= 4) days31_60 = numericValues[2]
          if (numericValues.length >= 5) days61_90 = numericValues[3]
          if (numericValues.length >= 6) days90Plus = numericValues[4]
        }

        // Skip empty rows or total rows
        if (!customerName || customerName.toLowerCase().includes('total') || total === 0) {
          continue
        }

        // Add to summary totals
        summary.current += current
        summary.days_1_15 += days1_30 // Map 1-30 to 1-15 bucket
        summary.days_16_30 += days31_60 // Map 31-60 to 16-30 bucket
        summary.days_31_45 += days61_90 // Map 61-90 to 31-45 bucket
        summary.days_45_plus += days90Plus
        summary.total += total

        // Add customer detail
        summary.details.push({
          customer: customerName,
          current: current,
          days_1_15: days1_30,
          days_16_30: days31_60,
          days_31_45: days61_90,
          days_45_plus: days90Plus,
          total: total,
        })
      }
    }
  }

  async getAgedReceivablesFromInvoices() {
    const { accessToken, realmId } = await this.getAccessToken()

    // Get unpaid invoices
    const query = "SELECT * FROM Invoice WHERE Balance != '0.00'"
    const data = await this.makeRequest(`query?query=${encodeURIComponent(query)}`, realmId, accessToken)
    const invoices = data.QueryResponse?.Invoice || []

    const summary = {
      current: 0,
      days_1_15: 0,
      days_16_30: 0,
      days_31_45: 0,
      days_45_plus: 0,
      total: 0,
      details: [],
    }

    const today = new Date()
    const customerTotals = {}

    for (const invoice of invoices) {
      const dueDate = new Date(invoice.DueDate)
      const daysDiff = Math.floor((today - dueDate) / (1000 * 60 * 60 * 24))
      const balance = parseFloat(invoice.Balance) || 0
      const customerName = invoice.CustomerRef?.name || 'Unknown Customer'

      // Initialize customer if not exists
      if (!customerTotals[customerName]) {
        customerTotals[customerName] = {
          current: 0,
          days_1_15: 0,
          days_16_30: 0,
          days_31_45: 0,
          days_45_plus: 0,
          total: 0,
        }
      }

      // Categorize by age
      if (daysDiff <= 0) {
        summary.current += balance
        customerTotals[customerName].current += balance
      } else if (daysDiff <= 30) {
        summary.days_1_15 += balance
        customerTotals[customerName].days_1_15 += balance
      } else if (daysDiff <= 60) {
        summary.days_16_30 += balance
        customerTotals[customerName].days_16_30 += balance
      } else if (daysDiff <= 90) {
        summary.days_31_45 += balance
        customerTotals[customerName].days_31_45 += balance
      } else {
        summary.days_45_plus += balance
        customerTotals[customerName].days_45_plus += balance
      }

      customerTotals[customerName].total += balance
      summary.total += balance
    }

    // Convert customer totals to details array
    summary.details = Object.entries(customerTotals)
      .filter(([name, data]) => data.total > 0)
      .map(([name, data]) => ({
        customer: name,
        ...data,
      }))

    return summary
  }

  async getMonthlyRecurringRevenue(month) {
    // Get previous month's revenue with "Monthly" in account name
    const { accessToken, realmId } = await this.getAccessToken()

    const prevMonth = new Date(month)
    prevMonth.setMonth(prevMonth.getMonth() - 1)
    const startDate = prevMonth.toISOString().split('T')[0]
    const endDate = new Date(prevMonth.getFullYear(), prevMonth.getMonth() + 1, 0).toISOString().split('T')[0]

    const endpoint = `reports/ProfitAndLoss?start_date=${startDate}&end_date=${endDate}`
    const data = await this.makeRequest(endpoint, realmId, accessToken)

    // Filter for accounts containing "Monthly"
    const monthlyRevenue = this.parseReportData(data)
      .filter((item) => item.name.toLowerCase().includes('monthly'))
      .reduce((sum, item) => sum + item.amount, 0)

    return monthlyRevenue
  }
}

module.exports = QuickBooksService
