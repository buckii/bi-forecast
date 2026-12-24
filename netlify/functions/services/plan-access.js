// Who may change the revenue plan. Admins change anything. Everyone else changes only what is theirs: the notes
// and unidentified revenue on clients they own or lead, and any unidentified revenue they own.

const { HttpError } = require('../utils/handler.js')

const isAdmin = (user) => user.role === 'admin'
const sameId = (first, second) => Boolean(first) && Boolean(second) && String(first) === String(second)

// Owner, project lead and pod decide whose a client is, so only an admin moves a client between people.
const ADMIN_ONLY_CLIENT_FIELDS = ['ownerId', 'projectLeadId', 'pod']

function isClientTeamMember(user, clientPlan) {
  return Boolean(clientPlan) && (sameId(clientPlan.ownerId, user._id) || sameId(clientPlan.projectLeadId, user._id))
}

/** Throws 403 unless the user may save `changes` over the client's current plan (null when none is saved). */
function authorizeClientPlanChange(user, clientPlan, changes) {
  if (isAdmin(user)) return
  if (!isClientTeamMember(user, clientPlan)) {
    throw new HttpError('Only an admin or this client’s owner or project lead can change its plan', 403)
  }
  const changesOwnership = ADMIN_ONLY_CLIENT_FIELDS.some(
    (field) => (changes[field] ?? null) !== (clientPlan[field] ?? null),
  )
  if (changesOwnership) throw new HttpError('Only an admin can change a client’s owner, project lead or pod', 403)
}

/**
 * Throws 403 unless the user may write this unidentified revenue entry. `clientPlans` maps a client name to its
 * saved plan. An edit is checked against both the entry as saved and as changed, so nobody moves an entry onto
 * a client or owner they could not have written to directly.
 */
function authorizeEntryChange(user, entries, clientPlans) {
  if (isAdmin(user)) return
  const mayWrite = (entry) =>
    sameId(entry.ownerId, user._id) ||
    (Boolean(entry.client) && isClientTeamMember(user, clientPlans.get(entry.client)))
  if (!entries.filter(Boolean).every(mayWrite)) {
    throw new HttpError('Only an admin, its owner, or the client’s owner or project lead can change this estimate', 403)
  }
}

function authorizeAdmin(user, action) {
  if (!isAdmin(user)) throw new HttpError(`Only an admin can ${action}`, 403)
}

module.exports = { authorizeAdmin, authorizeClientPlanChange, authorizeEntryChange }
