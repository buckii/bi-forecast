const { HttpError } = require('../utils/handler.js')
const { getCollection } = require('../utils/database.js')

const MAX_NAME_LENGTH = 200
const MAX_NAMES = 50

const lower = (name) => name.toLowerCase()

function nameList(value, field) {
  if (value === undefined) return []
  if (!Array.isArray(value) || value.length > MAX_NAMES) {
    throw new HttpError(`${field} must be a list of at most ${MAX_NAMES} names`, 400)
  }
  return value.map((name) => cleanName(name, field))
}

function cleanName(value, field) {
  const name = typeof value === 'string' ? value.trim() : ''
  if (!name || name.length > MAX_NAME_LENGTH) {
    throw new HttpError(`${field} needs names of 1 to ${MAX_NAME_LENGTH} characters`, 400)
  }
  return name
}

/** The client a name already resolves to, other than `primary`, or null. Matching ignores case, as revenue does. */
function ownerOf(name, records, primary) {
  const key = lower(name)
  const owner = records.find(
    (record) =>
      record !== primary && (lower(record.primaryName) === key || record.aliases.some((alias) => lower(alias) === key)),
  )
  return owner?.primaryName || null
}

/**
 * What one edit does to the company's alias records. A name may resolve to one client only, so adding a name that
 * already belongs to another client is refused, naming that client.
 * @returns {{record: object|null, primaryName: string, aliases: string[], added: string[], removed: string[]}}
 */
function planAliasEdit(records, { primaryName, add, remove }) {
  const primary = cleanName(primaryName, 'primary_name')
  const toAdd = nameList(add, 'add')
  const toRemove = nameList(remove, 'remove')
  if (!toAdd.length && !toRemove.length) throw new HttpError('Give names to add or remove', 400)

  const record = records.find((each) => lower(each.primaryName) === lower(primary)) || null
  const aliasOf = ownerOf(primary, records, record)
  if (!record && aliasOf) throw new HttpError(`${primary} is already a name for ${aliasOf}; edit that client`, 400)

  const removeKeys = new Set(toRemove.map(lower))
  const current = record?.aliases || []
  const missing = toRemove.filter((name) => !current.some((alias) => lower(alias) === lower(name)))
  if (missing.length) throw new HttpError(`${missing.join(', ')} is not an alias of ${primary}`, 400)
  const kept = current.filter((alias) => !removeKeys.has(lower(alias)))

  const added = []
  for (const name of toAdd) {
    const taken = ownerOf(name, records, record)
    if (taken) throw new HttpError(`${name} is already a name for ${taken}`, 400)
    const duplicate =
      lower(name) === lower(primary) || [...kept, ...added].some((alias) => lower(alias) === lower(name))
    if (!duplicate) added.push(name)
  }

  return {
    record,
    primaryName: record?.primaryName || primary,
    aliases: [...kept, ...added],
    added,
    removed: current.filter((alias) => removeKeys.has(lower(alias))),
  }
}

const serialize = (record) => ({ primary_name: record.primaryName, aliases: record.aliases })

async function listClientAliases(companyId) {
  const collection = await getCollection('client_aliases')
  const records = await collection.find({ companyId }).sort({ primaryName: 1 }).toArray()
  return records.map(serialize)
}

async function editClientAliases(companyId, edit, now = new Date()) {
  const collection = await getCollection('client_aliases')
  const plan = planAliasEdit(await collection.find({ companyId }).toArray(), edit)
  if (plan.record) {
    await collection.updateOne({ _id: plan.record._id }, { $set: { aliases: plan.aliases, updatedAt: now } })
  } else {
    await collection.insertOne({
      companyId,
      primaryName: plan.primaryName,
      aliases: plan.aliases,
      createdAt: now,
      updatedAt: now,
    })
  }
  return {
    primary_name: plan.primaryName,
    aliases: plan.aliases,
    created: !plan.record,
    added: plan.added,
    removed: plan.removed,
  }
}

module.exports = { editClientAliases, listClientAliases, planAliasEdit }
