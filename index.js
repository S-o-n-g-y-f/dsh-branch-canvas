/**
 * Host half of @local/branch-canvas.
 *
 * Reads the native DSH session log through ctx.sessionQuery (never raw JSONL:
 * storage is compressed and versioned), projects it into canvas cards, and
 * serves the result to the browser half over a registered fetch route.
 *
 * User turns are selected by event type AND source.kind === 'user'. The same
 * event type also carries injected context (agent instructions, runtime
 * context); treating those as user questions is the exact bug this avoids.
 */

export const inject = ['sessionQuery', 'connection']

const SESSION_LIMIT = 40
const EVENT_LIMIT = 240

function textOf(content) {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  const parts = []
  for (const block of content) {
    if (!block) continue
    if (typeof block === 'string') parts.push(block)
    else if (block.type === 'text' && typeof block.text === 'string') parts.push(block.text)
  }
  return parts.join('\n')
}

function clip(value, size) {
  const text = String(value == null ? '' : value).replace(/\s+/g, ' ').trim()
  return text.length > size ? text.slice(0, size) + '…' : text
}

// readTitleSnapshots returns one allSettled-style entry per requested id:
// {sessionId, status: 'fulfilled', value: {session, title?}} or
// {sessionId, status: 'rejected', reason}. title is itself a snapshot object,
// so the string lives at entry.value.title.title and may be absent.
async function indexTitles(query, ids) {
  const result = {}
  if (!ids.length) return result
  try {
    const observed = await query.readTitleSnapshots(ids)
    for (const entry of Array.isArray(observed) ? observed : []) {
      if (!entry || typeof entry.sessionId !== 'string') continue
      const snapshot = entry.status === 'fulfilled' ? entry.value && entry.value.title : null
      result[entry.sessionId] = snapshot && typeof snapshot.title === 'string' ? snapshot.title : undefined
    }
  } catch (_error) {
    // Title snapshots are optional; a missing title falls back to the first words.
  }
  return result
}

// Native fork() does NOT write header.parentSession. It copies an inclusive
// prefix of the parent log into the child and appends a session/end-seed marker
// with data.inherited === true. Rebuild lineage from that inherited prefix:
// fingerprint each session's first N events, then match a seeded child's
// prefix against every other session's prefix to recover parent and cut seq.
function fingerprint(events, count) {
  const parts = []
  for (let i = 0; i < count && i < events.length; i++) {
    const event = events[i]
    if (!event || typeof event.seq !== 'number') return null
    parts.push(event.seq + '|' + event.type + '|' + JSON.stringify(event.data == null ? null : event.data))
  }
  return parts.length ? parts.join('\n') : null
}

function inheritedPrefix(events) {
  let mark = -1
  for (let i = 0; i < events.length; i++) {
    const event = events[i]
    if (event && event.type === 'session/end-seed' && event.data && event.data.inherited === true) {
      mark = i
      break
    }
  }
  if (mark <= 0) return null
  return { count: mark, cutSeq: events[mark].seq - 1 }
}

function resolveLineage(logs, sessionIds) {
  const prefixes = {}
  for (const id of sessionIds) {
    const events = logs[id]
    if (!events || !events.length) continue
    const full = fingerprint(events, events.length)
    if (full) prefixes[id] = full
  }
  const lineage = {}
  for (const id of sessionIds) {
    const events = logs[id]
    if (!events || !events.length) continue
    const inherited = inheritedPrefix(events)
    if (!inherited) continue
    const childPrefix = fingerprint(events, inherited.count)
    if (!childPrefix) continue
    let parent = null
    for (const candidate of sessionIds) {
      if (candidate === id) continue
      const candidatePrefix = prefixes[candidate]
      if (!candidatePrefix || !candidatePrefix.startsWith(childPrefix)) continue
      // Prefer the shortest parent (closest ancestor) on nested forks.
      const current = parent ? prefixes[parent] : null
      if (!current || candidatePrefix.length < current.length) parent = candidate
    }
    if (parent) lineage[id] = { parent, forkSeq: inherited.cutSeq }
  }
  return lineage
}

export function apply(ctx) {
  const query = ctx.sessionQuery
  const connection = ctx.connection

  async function project() {
    const records = (await query.listSessions()) || []
    const selected = records.slice(0, SESSION_LIMIT)
    const titles = await indexTitles(query, selected.map((record) => (record.header || record).id).filter(Boolean))
    const sessions = []
    const logs = {}
    const sessionIds = []

    for (const record of selected) {
      const header = record.header || record
      if (!header || !header.id || header.origin === 'subagent') continue
      try {
        const full = await query.readSession(header.id)
        logs[header.id] = (full && full.events) || []
        sessionIds.push(header.id)
      } catch (_error) {
        continue
      }
    }

    // Native fork() omits parentSession; recover it from the inherited log prefix.
    const lineage = resolveLineage(logs, sessionIds)

    for (const id of sessionIds) {
      const record = selected.filter((r) => (r.header || r).id === id)[0]
      const header = record.header || record
      const events = logs[id]
      const forkLink = lineage[id]

      const window = events.slice(-EVENT_LIMIT)
      // A fork cuts at an inclusive event seq. User cards cut at the exact
      // user message; assistant cards cut at the enclosing turn/end so the
      // full answer is inherited (same boundary the native chat UI uses).
      const turnEnd = {}
      for (const event of window) {
        if (event.type === 'turn/end' && typeof (event.data || {}).turn === 'number') {
          turnEnd[event.data.turn] = event.seq
        }
      }

      const cards = []
      const cutSeq = forkLink ? forkLink.forkSeq : null
      let firstTitle = ''
      let turn = 0
      for (const event of window) {
        const data = event.data || {}
        if (event.type === 'turn/start') {
          turn = typeof data.turn === 'number' ? data.turn : turn + 1
          continue
        }

        let role = null
        let content = ''
        if (event.type === 'user/message' && data.source && data.source.kind === 'user') {
          role = 'user'
          content = textOf(data.content)
        } else if (event.type === 'assistant/message') {
          role = 'assistant'
          content = textOf(data.message && data.message.content)
        }
        if (!role || !content.trim()) continue

        // A fork copies an inclusive prefix of its parent log. Those inherited
        // turns are the parent's cards, not new work in this branch: keep the
        // header (so the fork edge still lands) but skip the duplicate cards.
        if (!firstTitle) firstTitle = clip(content, 44)
        if (cutSeq != null && event.seq <= cutSeq) continue

        cards.push({
          id: header.id + ':' + event.seq,
          sessionId: header.id,
          seq: event.seq,
          turn: turn,
          role: role,
          forkAt: role === 'user' ? event.seq : (turnEnd[data.turn] || event.seq),
          title: clip(content, 44),
          content: content,
          time: typeof event.time === 'number' ? event.time : (header.createdAt || 0),
        })
      }

      // A freshly forked branch may have no new turns yet. Keep it so the
      // fork edge and its header still render; only plain empty logs are dropped.
      if (!cards.length && !forkLink) continue
      const snapshot = titles[header.id]
      const fallback = firstTitle || (forkLink ? '新分支' : '')
      sessions.push({
        id: header.id,
        title: (typeof snapshot === 'string' && snapshot) || fallback,
        createdAt: header.createdAt || 0,
        cwd: header.cwd || '',
        parent: header.parentSession || (forkLink && forkLink.parent) || null,
        forkSeq: forkLink ? forkLink.forkSeq : null,
        cards: cards,
      })
    }

    return {
      sessions,
      total: records.length,
      limit: SESSION_LIMIT,
      eventLimit: EVENT_LIMIT,
      generatedAt: Date.now(),
    }
  }

  function respond(body, status) {
    return new Response(JSON.stringify(body), {
      status: status || 200,
      headers: { 'content-type': 'application/json; charset=utf-8' },
    })
  }

  connection.fetch.register({
    path: '/api/branch-canvas/sessions',
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: async () => {
      try {
        return respond(await project(), 200)
      } catch (error) {
        return respond({ error: String((error && error.message) || error) }, 500)
      }
    },
  })
}
