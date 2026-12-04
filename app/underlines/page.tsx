'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import {
  CHANGE_EVENT,
  listUnderlines,
  removeUnderline,
  syncStatus,
  syncUnderlines,
  type Underline,
} from '@/lib/underlineStore'

function hrefFor(key: string) {
  return key.startsWith('book:') ? `/books/${key.slice(5)}` : `/articles/${key}`
}

export default function UnderlinesPage() {
  const [items, setItems] = useState<Underline[]>([])
  const [status, setStatus] = useState<ReturnType<typeof syncStatus> | null>(null)
  const [syncing, setSyncing] = useState(false)
  const [copied, setCopied] = useState('')

  useEffect(() => {
    const load = () => {
      setItems(listUnderlines().reverse())
      setStatus(syncStatus())
    }
    load()
    window.addEventListener(CHANGE_EVENT, load)
    window.addEventListener('storage', load)
    return () => {
      window.removeEventListener(CHANGE_EVENT, load)
      window.removeEventListener('storage', load)
    }
  }, [])

  const copy = async (id: string, text: string) => {
    await navigator.clipboard.writeText(text)
    setCopied(id)
    setTimeout(() => setCopied(''), 1500)
  }

  const sync = async () => {
    setSyncing(true)
    await syncUnderlines()
    setSyncing(false)
  }

  const groups = items.reduce<Record<string, Underline[]>>((acc, u) => {
    ;(acc[u.page_key] ??= []).push(u)
    return acc
  }, {})

  const small = 'text-xs px-3 py-1.5 rounded-md border border-rule hover:border-ink-lt transition-colors'

  return (
    <div className="max-w-2xl mx-auto px-4 py-10">
      <header className="mb-8 space-y-3">
        <h1 className="text-2xl font-bold text-ink">الخطوط المحفوظة</h1>
        {status && (
          <div className="flex items-center gap-3 flex-wrap text-xs text-ink-lt">
            <span>
              {items.length} خط · في انتظار المزامنة: {status.pending} · آخر مزامنة:{' '}
              {status.lastSync ? new Date(status.lastSync).toLocaleTimeString('ar-EG') : 'لم تتم بعد'}
            </span>
            <button type="button" className={small} onClick={sync} disabled={syncing}>
              {syncing ? 'جارٍ المزامنة…' : 'مزامنة الآن'}
            </button>
          </div>
        )}
        {status?.error && (
          <p className="text-xs text-red-600 dark:text-red-400" dir="auto">
            تعذَّرت المزامنة (الخطوط محفوظة على جهازك): {status.error}
          </p>
        )}
      </header>

      {items.length === 0 && (
        <p className="text-center py-20 text-ink-lt">افتح أي فصل، اضغط ✏️ وارسم خطاً تحت ما تريد.</p>
      )}

      <div className="space-y-10">
        {Object.entries(groups).map(([key, list]) => (
          <section key={key}>
            <div className="flex items-center justify-between gap-3 mb-3">
              <Link href={hrefFor(key)} className="font-bold text-ink hover:text-greek">
                {list[0].page_title || key}
              </Link>
              <button type="button" className={`${small} shrink-0`} onClick={() => copy(key, [...list].sort((a, b) => a.char_start - b.char_start).map((u) => u.text).join('\n'))}>
                {copied === key ? 'تم النسخ ✓' : 'نسخ الكل'}
              </button>
            </div>
            <ul className="space-y-3">
              {list.map((u) => (
                <li key={u.id} className="bg-paper border border-rule rounded-xl p-4">
                  <p dir="auto" className="text-base text-ink leading-relaxed mb-3 underline decoration-greek underline-offset-8">
                    {u.text}
                  </p>
                  <div className="flex items-center justify-end gap-2">
                    <button type="button" className={small} onClick={() => copy(u.id, u.text)}>
                      {copied === u.id ? 'تم النسخ ✓' : 'نسخ'}
                    </button>
                    <button type="button" className={`${small} text-ink-lt hover:text-red-500`} onClick={() => confirm('حذف هذا الخط؟') && removeUnderline(u.id)}>
                      حذف
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  )
}
