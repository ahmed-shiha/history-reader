import { NextRequest, NextResponse } from 'next/server'
import { getSupabase } from '@/lib/supabase'
import type { Settings, WastePeriod } from '@/lib/journey'

export const dynamic = 'force-dynamic'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const isDate = (v: unknown) => typeof v === 'string' && !Number.isNaN(Date.parse(v))

function fail(message: string, status = 500) {
  return NextResponse.json({ error: message }, { status })
}

export async function GET() {
  try {
    const db = getSupabase()
    const [periods, settings] = await Promise.all([
      db.from('waste_periods').select('*').order('started_at', { ascending: false }).limit(1000),
      db.from('journey_settings').select('goal_pct, tracking_since, updated_at').eq('id', 1).maybeSingle(),
    ])
    if (periods.error) return fail(periods.error.message)
    if (settings.error) return fail(settings.error.message)
    return NextResponse.json({ periods: periods.data, settings: settings.data })
  } catch (err) {
    return fail(err instanceof Error ? err.message : 'Unexpected error')
  }
}

export async function POST(request: NextRequest) {
  try {
    const { periods, settings } = (await request.json()) as {
      periods: WastePeriod[]
      settings: Settings | null
    }
    if (
      !Array.isArray(periods) || periods.length > 200 ||
      !periods.every((p) =>
        UUID.test(p.id) && isDate(p.started_at) && isDate(p.updated_at) && (p.ended_at === null || isDate(p.ended_at)))
    ) {
      return fail('Invalid periods', 400)
    }
    const db = getSupabase()

    if (periods.length) {
      const { error } = await db.from('waste_periods').upsert(
        periods.map((p) => ({
          id: p.id,
          started_at: p.started_at,
          ended_at: p.ended_at,
          deleted: Boolean(p.deleted),
          updated_at: p.updated_at,
        })),
        { onConflict: 'id' },
      )
      if (error) return fail(error.message)
    }

    if (settings) {
      const { goal_pct, tracking_since, updated_at } = settings
      if (!Number.isInteger(goal_pct) || goal_pct < 1 || goal_pct > 100 || !isDate(tracking_since) || !isDate(updated_at)) {
        return fail('Invalid settings', 400)
      }
      const current = await db.from('journey_settings').select('*').eq('id', 1).maybeSingle()
      if (current.error) return fail(current.error.message)
      const old = current.data
      const newer = !old || Date.parse(updated_at) > Date.parse(old.updated_at)
      const { error } = await db.from('journey_settings').upsert({
        id: 1,
        goal_pct: newer ? goal_pct : old.goal_pct,
        updated_at: newer ? updated_at : old.updated_at,
        // The journey starts at the earliest moment any device knows about
        tracking_since:
          old && Date.parse(old.tracking_since) < Date.parse(tracking_since) ? old.tracking_since : tracking_since,
      })
      if (error) return fail(error.message)
    }
    return NextResponse.json({ ok: true })
  } catch (err) {
    return fail(err instanceof Error ? err.message : 'Unexpected error')
  }
}
