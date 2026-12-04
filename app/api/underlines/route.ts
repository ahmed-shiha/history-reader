import { NextRequest, NextResponse } from 'next/server'
import { getSupabase } from '@/lib/supabase'
import type { Underline } from '@/lib/underlineStore'

export const dynamic = 'force-dynamic'

const PAGE = 1000
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function fail(err: unknown, status = 500) {
  const message =
    err && typeof err === 'object' && 'message' in err ? String(err.message) : String(err)
  return NextResponse.json({ error: message }, { status })
}

function isValid(u: Underline) {
  return (
    u && UUID.test(u.id) &&
    typeof u.page_key === 'string' && u.page_key.length <= 300 &&
    typeof u.page_title === 'string' && u.page_title.length <= 500 &&
    typeof u.text === 'string' && u.text.length > 0 && u.text.length <= 5000 &&
    Number.isInteger(u.char_start) && Number.isInteger(u.char_end) &&
    Array.isArray(u.points) && u.points.length <= 500 &&
    !Number.isNaN(Date.parse(u.created_at)) && !Number.isNaN(Date.parse(u.updated_at))
  )
}

// GET /api/underlines — every row, including deleted ones, so other devices catch up
export async function GET() {
  try {
    const items: Underline[] = []
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await getSupabase()
        .from('underlines')
        .select('*')
        .order('created_at', { ascending: true })
        .order('id', { ascending: true })
        .range(from, from + PAGE - 1)
      if (error) return fail(error)
      items.push(...(data as Underline[]))
      if (data.length < PAGE) break
    }
    return NextResponse.json({ items })
  } catch (err) {
    return fail(err)
  }
}

// POST /api/underlines  Body: { items: Underline[] }
export async function POST(request: NextRequest) {
  try {
    const { items } = (await request.json()) as { items: Underline[] }
    if (!Array.isArray(items) || items.length > 200 || !items.every(isValid)) {
      return fail(new Error('Invalid items'), 400)
    }
    const rows = items.map((u) => ({
      id: u.id,
      page_key: u.page_key,
      page_title: u.page_title,
      text: u.text,
      char_start: u.char_start,
      char_end: u.char_end,
      points: u.points,
      deleted: Boolean(u.deleted),
      created_at: u.created_at,
      updated_at: u.updated_at,
    }))
    const { error } = await getSupabase().from('underlines').upsert(rows, { onConflict: 'id' })
    if (error) return fail(error)
    return NextResponse.json({ saved: rows.length })
  } catch (err) {
    return fail(err)
  }
}
