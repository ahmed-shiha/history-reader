// Every minute counts as productive unless it falls inside a "wasting" period.

export interface WastePeriod {
  id: string
  started_at: string
  ended_at: string | null
  deleted: boolean
  updated_at: string
}

export interface Settings {
  goal_pct: number
  tracking_since: string
  updated_at: string
}

export interface JourneyData {
  periods: (WastePeriod & { dirty?: boolean })[]
  settings: Settings & { dirty?: boolean }
}

const KEY = 'journey:v1'
export const CHANGE_EVENT = 'journey-changed'
const MIN = 60_000

export function startOfDay(t: number): number {
  const d = new Date(t)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

export function addDays(dayStart: number, n: number): number {
  const d = new Date(dayStart)
  d.setDate(d.getDate() + n)
  return d.getTime()
}

export function load(): JourneyData {
  try {
    const v = localStorage.getItem(KEY)
    if (v) return JSON.parse(v)
  } catch {}
  // updated_at at epoch so settings already in the backend always win over this default
  return {
    periods: [],
    settings: { goal_pct: 90, tracking_since: new Date().toISOString(), updated_at: new Date(0).toISOString() },
  }
}

function save(data: JourneyData) {
  localStorage.setItem(KEY, JSON.stringify(data))
  window.dispatchEvent(new Event(CHANGE_EVENT))
}

function newId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  return 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16))
}

export function openPeriod(data: JourneyData) {
  return data.periods.find((p) => !p.deleted && !p.ended_at)
}

export function startWasting() {
  const data = load()
  if (openPeriod(data)) return
  const now = new Date().toISOString()
  data.periods.push({ id: newId(), started_at: now, ended_at: null, deleted: false, updated_at: now, dirty: true })
  save(data)
  sync()
}

export function stopWasting() {
  const data = load()
  const now = new Date().toISOString()
  // Two devices may both have an open period: close them all
  for (const p of data.periods) {
    if (!p.deleted && !p.ended_at) Object.assign(p, { ended_at: now, updated_at: now, dirty: true })
  }
  save(data)
  sync()
}

export function addPeriod(start: number, end: number) {
  const data = load()
  data.periods.push({
    id: newId(),
    started_at: new Date(start).toISOString(),
    ended_at: new Date(end).toISOString(),
    deleted: false,
    updated_at: new Date().toISOString(),
    dirty: true,
  })
  data.settings = earliest(data.settings, start)
  save(data)
  sync()
}

function earliest(s: JourneyData['settings'], t: number) {
  if (t >= Date.parse(s.tracking_since)) return s
  return { ...s, tracking_since: new Date(t).toISOString(), updated_at: new Date().toISOString(), dirty: true }
}

export function removePeriod(id: string) {
  const data = load()
  const p = data.periods.find((x) => x.id === id)
  if (!p) return
  Object.assign(p, { deleted: true, ended_at: p.ended_at ?? p.started_at, updated_at: new Date().toISOString(), dirty: true })
  save(data)
  sync()
}

export function setGoal(goal_pct: number) {
  const data = load()
  data.settings = { ...data.settings, goal_pct, updated_at: new Date().toISOString(), dirty: true }
  save(data)
  sync()
}

// Wasted milliseconds inside [from, to], counting overlapping periods once
export function wastedMs(periods: WastePeriod[], from: number, to: number, now: number): number {
  const spans = periods
    .filter((p) => !p.deleted)
    .map((p) => [
      Math.max(from, Date.parse(p.started_at)),
      Math.min(to, p.ended_at ? Date.parse(p.ended_at) : now),
    ])
    .filter(([a, b]) => b > a)
    .sort((x, y) => x[0] - y[0])
  let total = 0
  let cursor = from
  for (const [a, b] of spans) {
    if (b <= cursor) continue
    total += b - Math.max(a, cursor)
    cursor = b
  }
  return total
}

export interface DayStats {
  start: number
  elapsedMin: number
  wastedMin: number
  productiveMin: number
  goalMin: number
  budgetMin: number
  success: boolean // for a finished day
}

export function dayStats(data: JourneyData, dayStart: number, now: number): DayStats {
  const next = addDays(dayStart, 1)
  const dayMin = (next - dayStart) / MIN
  const end = Math.min(next, Math.max(dayStart, now))
  const wastedMin = wastedMs(data.periods, dayStart, end, now) / MIN
  const elapsedMin = (end - dayStart) / MIN
  const goalMin = (dayMin * data.settings.goal_pct) / 100
  const productiveMin = elapsedMin - wastedMin
  return {
    start: dayStart,
    elapsedMin,
    wastedMin,
    productiveMin,
    goalMin,
    budgetMin: dayMin - goalMin,
    success: now >= next && wastedMin <= dayMin - goalMin,
  }
}

// Successful finished days since tracking began, and the current run of them
export function history(data: JourneyData, now: number) {
  const first = startOfDay(Date.parse(data.settings.tracking_since))
  const today = startOfDay(now)
  let wins = 0
  let streak = 0
  for (let d = first; d < today; d = addDays(d, 1)) {
    if (dayStats(data, d, now).success) {
      wins++
      streak++
    } else {
      streak = 0
    }
  }
  return { wins, streak, first }
}

let running: Promise<boolean> | null = null
let again = false

export function sync(): Promise<boolean> {
  if (running) {
    again = true
    return running
  }
  running = doSync().finally(() => {
    running = null
    if (again) {
      again = false
      sync()
    }
  })
  return running
}

async function doSync(): Promise<boolean> {
  try {
    const before = load()
    const periods = before.periods.filter((p) => p.dirty).slice(0, 200)
    const settings = before.settings.dirty ? before.settings : null
    if (periods.length || settings) {
      const res = await fetch('/api/journey', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ periods, settings }),
      })
      if (!res.ok) return false
    }

    const res = await fetch('/api/journey')
    if (!res.ok) return false
    const remote = (await res.json()) as { periods: WastePeriod[]; settings: Settings | null }

    // Re-read: the user may have tapped while the requests were in flight
    const data = load()
    const sent = new Map(periods.map((p) => [p.id, p.updated_at]))
    const merged = new Map(data.periods.map((p) => [p.id, p]))
    for (const p of data.periods) {
      if (p.dirty && sent.get(p.id) === p.updated_at) delete p.dirty
    }
    for (const r of remote.periods) {
      const local = merged.get(r.id)
      if (!local || (!local.dirty && Date.parse(r.updated_at) >= Date.parse(local.updated_at))) merged.set(r.id, r)
    }
    data.periods = Array.from(merged.values())

    if (settings && data.settings.updated_at === settings.updated_at) delete data.settings.dirty
    const r = remote.settings
    if (r && !data.settings.dirty) data.settings = r
    else if (!r) data.settings = { ...data.settings, updated_at: new Date().toISOString(), dirty: true }
    save(data)
    if (!r) again = true
    return true
  } catch {
    return false
  }
}
