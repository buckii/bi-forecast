import { createHash, randomBytes } from 'node:crypto'
import { createRequire } from 'node:module'
import { ObjectId } from 'mongodb'
import { vi } from 'vitest'

const require = createRequire(import.meta.url)

const same = (left, right) =>
  left instanceof ObjectId || right instanceof ObjectId ? String(left) === String(right) : left === right

function matches(doc, filter) {
  return Object.entries(filter).every(([key, condition]) => {
    if (key === '$or') return condition.some((branch) => matches(doc, branch))
    if (condition && typeof condition === 'object' && '$gt' in condition) return doc[key] > condition.$gt
    return same(doc[key], condition)
  })
}

// The slice of the driver's collection API the OAuth and MCP code uses, held in memory.
function fakeCollection() {
  const docs = []
  const take = (filter) => {
    const index = docs.findIndex((doc) => matches(doc, filter))
    return index === -1 ? null : docs.splice(index, 1)[0]
  }
  return {
    docs,
    async insertOne(doc) {
      const stored = { _id: new ObjectId(), ...doc }
      docs.push(stored)
      return { insertedId: stored._id }
    },
    async findOne(filter) {
      return docs.find((doc) => matches(doc, filter)) || null
    },
    async findOneAndDelete(filter) {
      return take(filter)
    },
    async findOneAndUpdate(filter, { $set }) {
      const doc = docs.find((candidate) => matches(candidate, filter))
      if (!doc) return null
      const before = { ...doc }
      Object.assign(doc, $set)
      return before
    },
    async updateOne(filter, { $set }) {
      const doc = docs.find((candidate) => matches(candidate, filter))
      if (doc) Object.assign(doc, $set)
      return { matchedCount: doc ? 1 : 0 }
    },
    async deleteOne(filter) {
      return { deletedCount: take(filter) ? 1 : 0 }
    },
    find(filter) {
      let found = docs.filter((doc) => matches(doc, filter))
      return {
        sort(spec) {
          const [[field, direction]] = Object.entries(spec)
          found = [...found].sort((first, second) => (first[field] > second[field] ? direction : -direction))
          return this
        },
        toArray: async () => found,
      }
    },
  }
}

// Call before requiring any function module, so their destructured getCollection is the fake.
export function useFakeDb() {
  const collections = {}
  const collection = (name) => (collections[name] ||= fakeCollection())
  const database = require('../../utils/database.js')
  vi.spyOn(database, 'getCollection').mockImplementation(async (name) => collection(name))
  return {
    collection,
    reset: () => Object.keys(collections).forEach((name) => delete collections[name]),
  }
}

export const REDIRECT = 'https://claude.ai/api/mcp/auth_callback'

export function seedPeople(db) {
  const company = { _id: new ObjectId(), name: 'Acme' }
  const user = { _id: new ObjectId(), email: 'pat@acme.test', companyId: company._id, role: 'viewer' }
  db.collection('companies').docs.push(company)
  db.collection('users').docs.push(user)
  return { company, user }
}

export const callHandler = async (handler, { method = 'POST', headers = {}, body, query } = {}) => {
  const response = await handler({
    httpMethod: method,
    headers,
    queryStringParameters: query,
    body: body === undefined || typeof body === 'string' ? body : JSON.stringify(body),
  })
  return { status: response.statusCode, headers: response.headers, data: JSON.parse(response.body || 'null') }
}

export const tokenRequest = (handler, fields) =>
  callHandler(handler, {
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(fields).toString(),
  })

export function pkcePair() {
  const verifier = randomBytes(32).toString('base64url')
  return { verifier, challenge: createHash('sha256').update(verifier).digest('base64url') }
}

export const sessionHeaders = (user) => {
  const { generateToken } = require('../../utils/auth.js')
  return { authorization: `Bearer ${generateToken({ userId: String(user._id) })}` }
}

export async function registerTool() {
  const { handler } = require('../../oauth-register.js')
  const { data } = await callHandler(handler, { body: { client_name: 'Claude', redirect_uris: [REDIRECT] } })
  const { verifier, challenge } = pkcePair()
  const params = {
    response_type: 'code',
    client_id: data.client_id,
    redirect_uri: REDIRECT,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state: 'xyz',
  }
  return { params, verifier }
}

export async function approve(user, tool, change = {}) {
  const { handler } = require('../../oauth-authorize.js')
  return callHandler(handler, {
    headers: sessionHeaders(user),
    body: { params: tool.params, approve: true, ...change },
  })
}

export const codeFrom = (approval) => new URL(approval.data.data.redirect).searchParams.get('code')

export function exchange(tool, code, change = {}) {
  const { handler } = require('../../oauth-token.js')
  return tokenRequest(handler, {
    grant_type: 'authorization_code',
    code,
    client_id: tool.params.client_id,
    redirect_uri: REDIRECT,
    code_verifier: tool.verifier,
    ...change,
  })
}

export async function connectTool(user) {
  const tool = await registerTool()
  const { data: tokens } = await exchange(tool, codeFrom(await approve(user, tool)))
  return { ...tool, tokens }
}
