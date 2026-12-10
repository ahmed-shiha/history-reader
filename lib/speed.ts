import { addDays, type WastePeriod } from './journey'

// Speed starts at zero every midnight.
export const GAIN = 0.5 // added per productive minute
export const FRICTION = 3 // removed per wasted minute
export const MAX_SPEED = 720 // a full 24h day with no waste

export interface SpeedPoint {
  t: number
  v: number
}

export interface SpeedSegment {
  wasting: boolean
  from: SpeedPoint
  to: SpeedPoint
}

// Today's speed as straight segments from midnight until now
export function speedCurve(periods: WastePeriod[], dayStart: number, now: number) {
  const end = Math.min(now, addDays(dayStart, 1))
  const spans = periods
    .filter((p) => !p.deleted)
    .map((p) => [Math.max(dayStart, Date.parse(p.started_at)), Math.min(end, p.ended_at ? Date.parse(p.ended_at) : end)])
    .filter(([a, b]) => b > a)
    .sort((x, y) => x[0] - y[0])

  const segments: SpeedSegment[] = []
  let point: SpeedPoint = { t: dayStart, v: 0 }
  const push = (wasting: boolean, t: number, v: number) => {
    segments.push({ wasting, from: point, to: { t, v } })
    point = { t, v }
  }
  const advance = (wasting: boolean, until: number) => {
    const min = (until - point.t) / 60_000
    if (min <= 0) return
    if (!wasting) return push(false, until, point.v + GAIN * min)
    const stopAfter = point.v / FRICTION // minutes until the ball stands still
    if (stopAfter < min) {
      if (stopAfter > 0) push(true, point.t + stopAfter * 60_000, 0)
      push(true, until, 0)
    } else {
      push(true, until, point.v - FRICTION * min)
    }
  }
  for (const [a, b] of spans) {
    advance(false, a)
    advance(true, b)
  }
  advance(false, end)
  return { segments, speed: point.v }
}
