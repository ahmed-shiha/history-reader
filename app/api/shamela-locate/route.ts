import { NextRequest, NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

function norm(s: string) {
  return s
    .replace(/[\u064B-\u065F\u0670\u0640\u06D6-\u06ED]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[^\u0621-\u064A0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function stripTags(h: string) {
  return h
    .replace(/<a [^>]*btn_tag[^>]*>[\s\S]*?<\/a>/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
}

// GET ?url=https://shamela.ws/book/ID/PAGE&q=quote text
// Finds the paragraph on that Shamela page that best matches the quote.
export async function GET(req: NextRequest) {
  const url = req.nextUrl.searchParams.get('url') || ''
  const q = req.nextUrl.searchParams.get('q') || ''
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return NextResponse.json({ error: 'bad url' }, { status: 400 })
  }
  if (
    u.protocol !== 'https:' ||
    u.hostname !== 'shamela.ws' ||
    !/^\/book\/\d+(\/\d+)?\/?$/.test(u.pathname)
  ) {
    return NextResponse.json({ error: 'unsupported' }, { status: 400 })
  }
  const res = await fetch(u.origin + u.pathname, {
    headers: { 'User-Agent': 'Mozilla/5.0' },
    next: { revalidate: 86400 },
  })
  if (!res.ok) return NextResponse.json({ error: 'fetch failed' }, { status: 502 })
  const html = await res.text()
  const start = html.indexOf('class="nass"')
  if (start < 0) return NextResponse.json({ anchor: null })
  const body = html.slice(start)
  const paras: { id: string; text: string }[] = []
  const re = /<p>\s*<span[^>]*><\/span>([\s\S]*?)<\/p>/g
  const idRe = /id="(p\d+)"/
  let m: RegExpExecArray | null
  while ((m = re.exec(body))) {
    const idm = idRe.exec(m[0].slice(0, 120))
    if (!idm) continue
    const text = stripTags(m[1]).trim()
    if (text) paras.push({ id: idm[1], text })
  }
  const qt = Array.from(new Set(norm(q).split(' ').filter((w) => w.length > 1)))
  if (!qt.length || !paras.length) return NextResponse.json({ anchor: null })
  let best = { id: '', score: 0, text: '' }
  for (const p of paras) {
    const pw = new Set(norm(p.text).split(' '))
    let hit = 0
    for (const w of qt) if (pw.has(w)) hit++
    const score = hit / qt.length - Math.min(0.1, pw.size / 5000)
    if (score > best.score) best = { id: p.id, score, text: p.text }
  }
  if (best.score < 0.35) return NextResponse.json({ anchor: null })
  return NextResponse.json({ anchor: best.id, score: best.score, text: best.text.slice(0, 500) })
}
