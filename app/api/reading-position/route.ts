import { NextRequest, NextResponse } from 'next/server'
import { getSupabase } from '@/lib/supabase'

export const dynamic = 'force-dynamic'

function fail(message: string, status = 500) {
  return NextResponse.json({ error: message }, { status })
}

// GET /api/reading-position?key=book:slug/chapter
export async function GET(request: NextRequest) {
  try {
    const key = request.nextUrl.searchParams.get('key')
    if (!key) return fail('Missing key', 400)
    const { data, error } = await getSupabase()
      .from('reading_positions')
      .select('*')
      .eq('page_key', key)
      .maybeSingle()
    if (error) return fail(error.message)
    return NextResponse.json({ position: data })
  } catch (err) {
    return fail(err instanceof Error ? err.message : 'Unexpected error')
  }
}

// POST /api/reading-position  Body: { page_key, char_offset, scroll_y, updated_at }
export async function POST(request: NextRequest) {
  try {
    const { page_key, char_offset, scroll_y, updated_at } = await request.json()
    if (
      typeof page_key !== 'string' || !page_key || page_key.length > 300 ||
      !Number.isInteger(char_offset) || char_offset < 0 ||
      !Number.isInteger(scroll_y) || scroll_y < 0 ||
      Number.isNaN(Date.parse(updated_at))
    ) {
      return fail('Invalid position', 400)
    }

    const table = () => getSupabase().from('reading_positions')
    const { data: current, error: readError } = await table()
      .select('updated_at')
      .eq('page_key', page_key)
      .maybeSingle()
    if (readError) return fail(readError.message)
    // A device that was offline must not overwrite newer reading elsewhere
    if (current && Date.parse(current.updated_at) >= Date.parse(updated_at)) {
      return NextResponse.json({ saved: false })
    }

    const { error } = await table().upsert(
      { page_key, char_offset, scroll_y, updated_at },
      { onConflict: 'page_key' },
    )
    if (error) return fail(error.message)
    return NextResponse.json({ saved: true })
  } catch (err) {
    return fail(err instanceof Error ? err.message : 'Unexpected error')
  }
}
