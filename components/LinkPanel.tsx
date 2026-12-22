'use client'
import { useEffect, useState } from 'react'

// Text of the clause that precedes the link (the claim the footnote supports).
function quoteBefore(a: HTMLElement): string {
  const block = a.closest('p, li, blockquote, h1, h2, h3, div') as HTMLElement | null
  if (!block) return ''
  const r = document.createRange()
  r.setStart(block, 0)
  r.setEndBefore(a)
  const t = r.toString().replace(/\s+/g, ' ').trim()
  const clauses = t.split(/[.؟!]\s/)
  const last = clauses[clauses.length - 1] || t
  return last.split(' ').slice(-40).join(' ')
}

// Intercepts clicks on external links inside the article and shows the target
// in a centered panel (iframe) instead of leaving the page.
export default function LinkPanel({
  containerRef,
}: {
  containerRef: React.RefObject<HTMLElement>
}) {
  const [url, setUrl] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [match, setMatch] = useState<{ text: string; score: number } | null>(null)

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0) return
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null
      if (!a || !el.contains(a)) return
      let u: URL
      try {
        u = new URL(a.href, window.location.href)
      } catch {
        return
      }
      if (!/^https?:$/.test(u.protocol) || u.origin === window.location.origin) return
      e.preventDefault()
      e.stopPropagation()
      setLoading(true)
      setMatch(null)
      const target = u.href.split('#')[0]
      setUrl(target)
      const ctx = quoteBefore(a)
      if (u.hostname === 'shamela.ws' && ctx) {
        fetch(`/api/shamela-locate?url=${encodeURIComponent(target)}&q=${encodeURIComponent(ctx)}`)
          .then((r) => r.json())
          .then((d) => {
            if (d.anchor) {
              setUrl(`${target}#${d.anchor}`)
              setMatch({ text: d.text, score: d.score })
            }
          })
          .catch(() => {})
      }
    }
    el.addEventListener('click', onClick, true)
    return () => el.removeEventListener('click', onClick, true)
  }, [containerRef])

  useEffect(() => {
    if (!url) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setUrl(null)
    window.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [url])

  if (!url) return null
  let host = ''
  try {
    host = new URL(url).host
  } catch {}

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-3 sm:p-6"
      onClick={() => setUrl(null)}
    >
      <div
        className="flex flex-col w-full max-w-4xl h-[80vh] bg-paper rounded-xl shadow-2xl border border-rule overflow-hidden"
        style={{ backgroundColor: 'var(--paper, #fff)' }}
        onClick={(e) => e.stopPropagation()}
        dir="rtl"
      >
        <div className="flex items-center gap-2 px-3 py-2 border-b border-rule text-sm bg-surface">
          <span className="flex-1 truncate text-ink-lt" dir="ltr">
            {host}
          </span>
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="px-2 py-1 rounded hover:bg-black/5 text-ink-mid"
          >
            ↗ فتح في تبويب
          </a>
          <button
            onClick={() => setUrl(null)}
            className="px-2 py-1 rounded hover:bg-black/5 text-ink-mid"
            aria-label="إغلاق"
          >
            ✕
          </button>
        </div>
        {match && (
          <div className="px-3 py-2 text-xs leading-relaxed border-b border-rule bg-yellow-50 text-ink-mid max-h-20 overflow-y-auto">
            <b>الفقرة المطابقة:</b> {match.text}
          </div>
        )}
        <div className="relative flex-1">
          {loading && (
            <div className="absolute inset-0 flex items-center justify-center text-ink-lt text-sm">
              جارٍ التحميل…
            </div>
          )}
          <iframe
            key={url}
            src={url}
            title={host}
            className="w-full h-full border-0 bg-white"
            onLoad={() => setLoading(false)}
            referrerPolicy="no-referrer"
          />
        </div>
      </div>
    </div>
  )
}
