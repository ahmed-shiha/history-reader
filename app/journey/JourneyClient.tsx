'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  CHANGE_EVENT, addDays, addPeriod, dayStats, history, load, openPeriod, removePeriod,
  setGoal, startOfDay, startWasting, stopWasting, sync, type JourneyData,
} from '@/lib/journey'
import type { createScene } from '@/components/journey/scene'
import SpeedPanel from '@/components/journey/SpeedPanel'
import { MAX_SPEED, speedCurve } from '@/lib/speed'

const ar = (n: number) => n.toLocaleString('ar-EG', { useGrouping: false })

function duration(min: number) {
  const total = Math.max(0, Math.floor(min))
  const h = Math.floor(total / 60)
  const m = total % 60
  return `${ar(h)}:${m < 10 ? ar(0) : ''}${ar(m)}`
}

const two = (n: number) => (n < 10 ? ar(0) : '') + ar(n)

// With seconds, so the counters visibly tick
function ticking(min: number) {
  const s = Math.max(0, Math.floor(min * 60))
  return `${ar(Math.floor(s / 3600))}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`
}

const clock = (t: number) => new Date(t).toLocaleTimeString('ar-EG', { hour: 'numeric', minute: '2-digit' })

export default function JourneyClient() {
  const [data, setData] = useState<JourneyData | null>(null)
  const [now, setNow] = useState(0)
  const [online, setOnline] = useState(true)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [formError, setFormError] = useState('')
  const [no3d, setNo3d] = useState(false)
  const [sceneReady, setSceneReady] = useState(false)
  const holder = useRef<HTMLDivElement>(null)
  const scene = useRef<ReturnType<typeof createScene> | null>(null)
  const celebrated = useRef(false)

  const refresh = useCallback(async () => setOnline(await sync()), [])

  useEffect(() => {
    const read = () => {
      setData(load())
      setNow(Date.now())
    }
    read()
    refresh()
    const clockTimer = setInterval(() => setNow(Date.now()), 1000)
    const syncTimer = setInterval(refresh, 60_000)
    const onVisible = () => document.visibilityState === 'visible' && refresh()
    window.addEventListener(CHANGE_EVENT, read)
    window.addEventListener('storage', read)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(clockTimer)
      clearInterval(syncTimer)
      window.removeEventListener(CHANGE_EVENT, read)
      window.removeEventListener('storage', read)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [refresh])

  useEffect(() => {
    let cancelled = false
    import('@/components/journey/scene')
      .then(({ createScene }) => {
        if (cancelled || !holder.current) return
        scene.current = createScene(holder.current)
        setSceneReady(true)
      })
      .catch(() => setNo3d(true))
    return () => {
      cancelled = true
      scene.current?.dispose()
      scene.current = null
    }
  }, [])

  const today = data ? dayStats(data, startOfDay(now), now) : null
  const open = data ? openPeriod(data) : undefined
  const wasting = Boolean(open)
  const past = data ? history(data, now) : null

  // Yesterday at this same time of day
  let ghostDelta: number | null = null
  if (data && today && past) {
    const yStart = addDays(today.start, -1)
    if (yStart >= past.first) {
      ghostDelta = dayStats(data, yStart, yStart + (now - today.start)).productiveMin - today.productiveMin
    }
  }

  const goalReached = today ? today.productiveMin >= today.goalMin : false
  const overBudget = today ? today.wastedMin > today.budgetMin : false

  const curve = data && today ? speedCurve(data.periods, today.start, now) : null

  useEffect(() => {
    if (!today || !past || !curve) return
    scene.current?.update({
      wasting,
      pace: curve.speed / MAX_SPEED,
      hour: today.elapsedMin / 60,
      ghostAheadMin: ghostDelta,
      gateAheadMin: today.goalMin - today.productiveMin,
      houses: past.wins,
    })
    if (goalReached && !celebrated.current && sceneReady) {
      celebrated.current = true
      scene.current?.celebrate()
    }
    if (!goalReached) celebrated.current = false
  })

  if (!data || !today || !past || !curve) {
    return <div className="max-w-3xl mx-auto px-4 py-20 text-center text-ink-lt">جارٍ تجهيز الطريق…</div>
  }

  const left = today.budgetMin - today.wastedMin
  const percentNow = today.elapsedMin > 0 ? (today.productiveMin / today.elapsedMin) * 100 : 100
  const week = Array.from({ length: 7 }, (_, i) => {
    const start = addDays(today.start, i - 6)
    return { stats: dayStats(data, start, now), tracked: start >= past.first }
  })
  const todays = data.periods
    .filter((p) => !p.deleted && (p.ended_at ? Date.parse(p.ended_at) : now) > today.start)
    .sort((a, b) => b.started_at.localeCompare(a.started_at))
  const dayLength = addDays(today.start, 1) - today.start
  const pos = (t: number) => Math.min(100, Math.max(0, ((t - today.start) / dayLength) * 100))

  const addForgotten = () => {
    const at = (v: string) => {
      const [h, m] = v.split(':').map(Number)
      return new Date(today.start).setHours(h, m, 0, 0)
    }
    if (!from || !to) return setFormError('اختر وقت البداية والنهاية.')
    if (at(to) <= at(from)) return setFormError('وقت النهاية لازم يكون بعد البداية.')
    if (at(to) > Date.now()) return setFormError('الوقت ده لسه ماجاش.')
    addPeriod(at(from), at(to))
    setFrom('')
    setTo('')
    setFormError('')
  }

  const message = wasting
    ? `بقالك ${ticking((now - Date.parse(open!.started_at)) / 60000)} في الطين. قوم!`
    : goalReached
      ? 'عدّيت خط النهاية! يوم يتحسب لك 🎉'
      : overBudget
        ? 'رصيد النهارده خلص، بس كل دقيقة جاية لسه فرق.'
        : 'إنت ماشي حلو. كمّل 💪'

  const card = 'bg-surface border border-rule rounded-2xl p-4'
  const field = 'bg-paper border border-rule rounded-lg px-3 py-1.5 text-sm text-ink'

  return (
    <div className="pr-root max-w-3xl mx-auto px-3 sm:px-4 py-4 space-y-4 select-none">
      <div className="relative rounded-3xl overflow-hidden border border-rule shadow-lg">
        <div ref={holder} className="h-[300px] sm:h-[380px] bg-sky-300" />
        {no3d && (
          <p className="absolute inset-0 flex items-center justify-center text-slate-800 text-sm">
            المتصفح مش قادر يعرض الرسم ثلاثي الأبعاد، بس الحساب شغال عادي.
          </p>
        )}
        <div className="absolute top-3 inset-x-3 flex justify-between items-start gap-2 pointer-events-none">
          <span className={`rounded-full px-4 py-1.5 text-sm font-bold shadow ${wasting ? 'bg-red-600 text-white' : 'bg-white/90 text-slate-800'}`} role="status">
            {message}
          </span>
          {past.streak > 0 && (
            <span className="shrink-0 rounded-full bg-amber-300 text-slate-900 px-3 py-1.5 text-sm font-bold shadow">
              🔥 {ar(past.streak)}
            </span>
          )}
        </div>
        <div className={`absolute bottom-3 left-3 flex items-center gap-2 rounded-2xl px-3 py-1.5 text-white shadow-lg pointer-events-none ${wasting ? 'bg-rose-600' : 'bg-emerald-600'}`}>
          <span className={`text-2xl leading-none ${curve.speed > 0 || !wasting ? 'animate-bounce' : ''}`} aria-hidden="true">
            {!wasting ? '⏫' : curve.speed > 0 ? '⏬' : '⏹️'}
          </span>
          <span className="leading-tight">
            <span className="block text-[11px]">{!wasting ? 'بتتسارع' : curve.speed > 0 ? 'بتتباطأ' : 'واقف'}</span>
            <span className="block text-xl font-extrabold tabular-nums">
              {curve.speed.toLocaleString('ar-EG', { useGrouping: false, minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
          </span>
        </div>
        {ghostDelta !== null && (
          <p className="absolute bottom-3 right-3 max-w-[55%] rounded-full bg-slate-900/70 text-white text-xs px-3 py-1 pointer-events-none">
            👻 {Math.abs(ghostDelta) < 1 ? 'إنت وإنت امبارح راس براس' : ghostDelta > 0
              ? `إنت امبارح سابقك بـ ${duration(ghostDelta)}`
              : `سابق نفسك امبارح بـ ${duration(-ghostDelta)}`}
          </p>
        )}
      </div>

      <button
        type="button"
        onClick={wasting ? stopWasting : startWasting}
        className={`w-full rounded-2xl py-5 text-xl font-extrabold text-white shadow-lg active:scale-[0.98] transition-transform ${
          wasting ? 'bg-emerald-600 hover:bg-emerald-500' : 'bg-rose-600 hover:bg-rose-500'
        }`}
      >
        {wasting ? '🚀 رجعت للإنتاجية' : '🐌 أنا بضيّع وقتي دلوقتي'}
      </button>

      <SpeedPanel
        segments={curve.segments}
        speed={curve.speed}
        wasting={wasting}
        dayStart={today.start}
        dayEnd={addDays(today.start, 1)}
      />

      <div className="grid grid-cols-3 gap-2 sm:gap-3 text-center">
        <div className={card}>
          <p className="text-xs text-ink-lt">{left >= 0 ? 'فاضل من رصيد التضييع' : 'زيادة عن الرصيد'}</p>
          <p className={`text-lg sm:text-2xl font-extrabold tabular-nums ${left < 0 ? 'text-rose-600' : left < today.budgetMin * 0.25 ? 'text-amber-600' : 'text-emerald-600'}`}>
            {ticking(Math.abs(left))}
          </p>
        </div>
        <div className={card}>
          <p className="text-xs text-ink-lt">ضيّعت النهارده</p>
          <p className="text-lg sm:text-2xl font-extrabold tabular-nums text-ink">{ticking(today.wastedMin)}</p>
        </div>
        <div className={card}>
          <p className="text-xs text-ink-lt">إنتاجيتك لحد دلوقتي</p>
          <p className="text-lg sm:text-2xl font-extrabold tabular-nums text-ink">{ar(Math.floor(percentNow))}٪</p>
        </div>
      </div>

      <section className={card}>
        <div className="flex justify-between text-sm mb-2">
          <span className="font-bold text-ink">🏁 الطريق لخط النهاية</span>
          <span className="text-ink-lt">{duration(today.productiveMin)} من {duration(today.goalMin)}</span>
        </div>
        <div className="h-4 rounded-full bg-rule overflow-hidden" role="progressbar" aria-valuenow={Math.round(Math.min(100, (today.productiveMin / today.goalMin) * 100))} aria-valuemin={0} aria-valuemax={100} aria-label="التقدم نحو هدف اليوم">
          <div className="h-full rounded-full bg-gradient-to-l from-sky-400 to-emerald-500" style={{ width: `${Math.min(100, (today.productiveMin / today.goalMin) * 100)}%` }} />
        </div>

        <p className="text-xs text-ink-lt mt-4 mb-1">يومك على ٢٤ ساعة (الأحمر تضييع)</p>
        <div className="relative h-6 rounded-lg overflow-hidden bg-rule" dir="rtl">
          <div className="absolute inset-y-0 right-0 bg-emerald-500" style={{ width: `${pos(now)}%` }} />
          {todays.map((p) => {
            const a = pos(Date.parse(p.started_at))
            const b = pos(p.ended_at ? Date.parse(p.ended_at) : now)
            return <div key={p.id} className="absolute inset-y-0 bg-rose-600" style={{ right: `${a}%`, width: `${Math.max(0.4, b - a)}%` }} />
          })}
        </div>
      </section>

      <section className={card}>
        <div className="flex justify-between items-center mb-3">
          <h2 className="font-bold text-sm text-ink">آخر ٧ أيام</h2>
          <span className="text-xs text-ink-lt">🏠 قريتك: {ar(past.wins)} بيت</span>
        </div>
        <div className="grid grid-cols-7 gap-2 items-end h-28">
          {week.map(({ stats, tracked }) => {
            const pct = tracked && stats.elapsedMin > 0 ? (stats.productiveMin / stats.elapsedMin) * 100 : 0
            const good = stats.wastedMin <= stats.budgetMin
            return (
              <div key={stats.start} className="flex flex-col items-center justify-end h-full gap-1">
                <span className="text-[10px] text-ink-lt">{tracked ? `${ar(Math.floor(pct))}٪` : ''}</span>
                <div className="w-full flex-1 flex items-end">
                  <div
                    className={`w-full rounded-md ${!tracked ? 'bg-rule' : good ? 'bg-emerald-500' : 'bg-rose-500'}`}
                    style={{ height: tracked ? `${Math.max(6, pct)}%` : '6%' }}
                  />
                </div>
                <span className="text-[10px] text-ink-mid">
                  {new Date(stats.start).toLocaleDateString('ar-EG', { weekday: 'short' })}
                </span>
              </div>
            )
          })}
        </div>
      </section>

      <section className={card}>
        <label className="flex items-center gap-3 flex-wrap text-sm text-ink">
          <span className="font-bold">🎯 هدفي: إنتاجية</span>
          <input
            type="number"
            min={50}
            max={100}
            key={data.settings.goal_pct}
            defaultValue={data.settings.goal_pct}
            onBlur={(e) => {
              const v = Math.round(Number(e.target.value))
              if (v >= 50 && v <= 100 && v !== data.settings.goal_pct) setGoal(v)
              else e.target.value = String(data.settings.goal_pct)
            }}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            className={`${field} w-20 text-center`}
          />
          <span>٪ من اليوم</span>
          <span className="text-ink-lt">= مسموح تضيّع {duration(today.budgetMin)}</span>
        </label>
      </section>

      <section className={card}>
        <h2 className="font-bold text-sm text-ink mb-2">فترات التضييع النهارده</h2>
        {todays.length === 0 ? (
          <p className="text-sm text-ink-lt">ولا دقيقة. خليها كده 👏</p>
        ) : (
          <ul className="space-y-1.5">
            {todays.map((p) => {
              const a = Math.max(today.start, Date.parse(p.started_at))
              const b = p.ended_at ? Date.parse(p.ended_at) : now
              return (
                <li key={p.id} className="flex items-center justify-between text-sm text-ink border-b border-rule/60 pb-1.5">
                  <span>{clock(a)} ← {p.ended_at ? clock(b) : 'لسه'}</span>
                  <span className="flex items-center gap-3">
                    <span className="text-ink-lt">{duration((b - a) / 60000)}</span>
                    <button type="button" onClick={() => confirm('تمسح الفترة دي؟') && removePeriod(p.id)} className="text-ink-lt hover:text-rose-600" aria-label="مسح الفترة">✕</button>
                  </span>
                </li>
              )
            })}
          </ul>
        )}
        <div className="flex items-center gap-2 flex-wrap mt-3 text-sm text-ink-mid">
          <span>نسيت تسجّل؟ من</span>
          <input type="time" value={from} onChange={(e) => setFrom(e.target.value)} className={field} aria-label="من" />
          <span>إلى</span>
          <input type="time" value={to} onChange={(e) => setTo(e.target.value)} className={field} aria-label="إلى" />
          <button type="button" onClick={addForgotten} className="rounded-lg bg-greek text-paper px-4 py-1.5">أضف</button>
        </div>
        {formError && <p className="text-xs text-rose-600 mt-2">{formError}</p>}
      </section>

      {!online && (
        <p className="text-xs text-center text-rose-600">
          مفيش اتصال بالباك إند دلوقتي. كل حاجة محفوظة على جهازك وهتترفع لوحدها.
        </p>
      )}
    </div>
  )
}
