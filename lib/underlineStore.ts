export interface Underline {
  id: string
  page_key: string
  page_title: string
  text: string
  char_start: number
  char_end: number
  // Stroke shape relative to the underlined line box, so it survives re-layout
  points: [number, number][]
  deleted: boolean
  created_at: string
  updated_at: string
}

type LocalUnderline = Underline & { dirty?: boolean }

const KEY = 'underlines:v1'
const LAST_ATTEMPT = 'underlines:last-attempt'
const LAST_SYNC = 'underlines:last-sync'
const LAST_ERROR = 'underlines:last-error'
export const CHANGE_EVENT = 'underlines-changed'
export const SYNC_INTERVAL_MS = 5 * 60 * 1000
const BATCH = 200

function readAll(): Record<string, LocalUnderline> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}')
  } catch {
    return {}
  }
}

function writeAll(all: Record<string, LocalUnderline>) {
  localStorage.setItem(KEY, JSON.stringify(all))
  window.dispatchEvent(new Event(CHANGE_EVENT))
}

export function listUnderlines(pageKey?: string): LocalUnderline[] {
  return Object.values(readAll())
    .filter((u) => !u.deleted && (!pageKey || u.page_key === pageKey))
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
}

function newId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  return 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () =>
    Math.floor(Math.random() * 16).toString(16),
  )
}

export function addUnderline(
  input: Pick<Underline, 'page_key' | 'page_title' | 'text' | 'char_start' | 'char_end' | 'points'>,
): string {
  const now = new Date().toISOString()
  const id = newId()
  const all = readAll()
  all[id] = { ...input, id, deleted: false, created_at: now, updated_at: now, dirty: true }
  writeAll(all)
  return id
}

export function removeUnderline(id: string) {
  const all = readAll()
  if (!all[id]) return
  all[id] = { ...all[id], deleted: true, updated_at: new Date().toISOString(), dirty: true }
  writeAll(all)
}

export function syncStatus() {
  return {
    pending: Object.values(readAll()).filter((u) => u.dirty).length,
    lastAttempt: Number(localStorage.getItem(LAST_ATTEMPT) ?? 0),
    lastSync: Number(localStorage.getItem(LAST_SYNC) ?? 0),
    error: localStorage.getItem(LAST_ERROR),
  }
}

async function request(init?: RequestInit) {
  const res = await fetch('/api/underlines', init)
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(json.error ?? `HTTP ${res.status}`)
  return json
}

let running: Promise<void> | null = null

export function syncUnderlines(): Promise<void> {
  running ??= doSync().finally(() => {
    running = null
  })
  return running
}

async function doSync() {
  localStorage.setItem(LAST_ATTEMPT, String(Date.now()))
  try {
    const dirty = Object.values(readAll()).filter((u) => u.dirty)
    for (let i = 0; i < dirty.length; i += BATCH) {
      const batch = dirty.slice(i, i + BATCH)
      await request({
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: batch.map(({ dirty: _, ...u }) => u) }),
      })
      // Re-read: the user may have changed things while the request was in flight
      const all = readAll()
      for (const sent of batch) {
        const current = all[sent.id]
        if (!current || current.updated_at !== sent.updated_at) continue
        if (current.deleted) delete all[sent.id]
        else delete current.dirty
      }
      writeAll(all)
    }

    const { items } = (await request()) as { items: Underline[] }
    const all = readAll()
    for (const remote of items) {
      if (all[remote.id]?.dirty) continue
      if (remote.deleted) delete all[remote.id]
      else all[remote.id] = remote
    }
    writeAll(all)
    localStorage.setItem(LAST_SYNC, String(Date.now()))
    localStorage.removeItem(LAST_ERROR)
  } catch (err) {
    localStorage.setItem(LAST_ERROR, err instanceof Error ? err.message : 'Sync failed')
  }
  window.dispatchEvent(new Event(CHANGE_EVENT))
}
