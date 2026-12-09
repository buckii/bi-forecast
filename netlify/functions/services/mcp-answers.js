// Keeping tool answers short. An AI tool rejects a long answer outright, so every list is a section that says
// how many rows it held and how to fetch the ones left out.

const MAX_RESPONSE_CHARS = 40_000
const MAX_TEXT = 200

const moreHints = new WeakMap()

function describe(list) {
  const nextOffset = (list.offset || 0) + list.items.length
  list.returned = list.items.length
  const truncated = nextOffset < list.total
  if (truncated) {
    list.truncated = true
    list.more = moreHints.get(list)(nextOffset)
  } else {
    delete list.truncated
    delete list.more
  }
  return list
}

/** One page of rows. `more(nextOffset)` names the argument that fetches the rest. */
function section(rows, { limit, offset = 0, more }) {
  const list = { total: rows.length, returned: 0, offset, items: rows.slice(offset, offset + limit) }
  moreHints.set(list, more)
  describe(list)
  if (!offset) delete list.offset
  return list
}

/** Cuts rows from the longest of the answer's sections until the answer fits. Changes the sections in place. */
function fitToSize(answer, lists, maxChars = MAX_RESPONSE_CHARS) {
  while (JSON.stringify(answer).length > maxChars) {
    const longest = lists.reduce((best, list) => (list.items.length > best.items.length ? list : best), lists[0])
    if (!longest?.items.length) break
    longest.items = longest.items.slice(0, Math.floor(longest.items.length * 0.9))
    describe(longest)
  }
  return answer
}

const clipText = (text) => {
  const value = String(text ?? '').trim()
  return value.length > MAX_TEXT ? `${value.slice(0, MAX_TEXT - 1)}…` : value
}

module.exports = { MAX_RESPONSE_CHARS, clipText, fitToSize, section }
