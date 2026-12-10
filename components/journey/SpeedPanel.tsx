import { FRICTION, GAIN, MAX_SPEED, type SpeedSegment } from '@/lib/speed'

const num = (n: number, digits = 0) =>
  n.toLocaleString('ar-EG', { useGrouping: false, minimumFractionDigits: digits, maximumFractionDigits: digits })

interface Props {
  segments: SpeedSegment[]
  speed: number
  wasting: boolean
  dayStart: number
  dayEnd: number
}

export default function SpeedPanel({ segments, speed, wasting, dayStart, dayEnd }: Props) {
  const share = Math.min(1, speed / MAX_SPEED)
  const peak = Math.max(60, ...segments.map((s) => Math.max(s.from.v, s.to.v))) * 1.1
  // Time runs right to left, like the rest of the page
  const x = (t: number) => 1000 - ((t - dayStart) / (dayEnd - dayStart)) * 1000
  const y = (v: number) => 150 - (v / peak) * 140
  const last = segments[segments.length - 1]
  const inAnHour = wasting ? Math.max(0, speed - FRICTION * 60) : speed + GAIN * 60
  const color = wasting ? '#e11d48' : '#059669'

  return (
    <section className="bg-surface border border-rule rounded-2xl p-4">
      <div className="flex items-center gap-4 flex-wrap">
        <svg viewBox="0 0 200 115" className="w-44 shrink-0 mx-auto" aria-hidden="true">
          <path d="M 15 105 A 85 85 0 0 1 185 105" fill="none" stroke="currentColor" strokeWidth="16" strokeLinecap="round" className="text-rule" />
          <path d="M 15 105 A 85 85 0 0 1 185 105" fill="none" stroke={color} strokeWidth="16" strokeLinecap="round" pathLength={100} strokeDasharray={`${share * 100} 100`} />
          <g style={{ transform: `rotate(${share * 180 - 90}deg)`, transformOrigin: '100px 105px', transition: 'transform 1s linear' }}>
            <path d="M 96 105 L 100 35 L 104 105 Z" className="fill-current text-ink" />
          </g>
          <circle cx="100" cy="105" r="8" className="fill-current text-ink" />
        </svg>

        <div className="flex-1 min-w-[180px] text-center sm:text-right">
          <p className="text-xs text-ink-lt">سرعتك دلوقتي</p>
          <p className="text-4xl font-extrabold tabular-nums" style={{ color }}>
            {num(speed, 2)} <span className="text-sm font-normal text-ink-lt">لفة/ساعة</span>
          </p>
          <p className="mt-1 text-sm font-bold" style={{ color }}>
            {wasting
              ? speed > 0 ? `▼ بتتباطأ: ناقص ${num(FRICTION)} كل دقيقة` : '■ وقفت خالص'
              : `▲ بتتسارع: زايد ${num(GAIN, 1)} كل دقيقة`}
          </p>
          <p className="text-xs text-ink-mid mt-1">
            {wasting ? 'لو فضلت تضيّع ساعة كمان هتبقى ' : 'لو كملت ساعة كمان هتبقى '}
            <b>{num(inAnHour)}</b>
          </p>
        </div>
      </div>

      <p className="text-xs text-ink-lt mt-4 mb-1">سرعتك من أول اليوم (طالع: إنتاج، نازل: تضييع)</p>
      <svg viewBox="0 0 1000 160" preserveAspectRatio="none" className="w-full h-32" role="img" aria-label={`منحنى السرعة اليوم، السرعة الحالية ${Math.round(speed)}`}>
        <line x1="0" x2="1000" y1="150" y2="150" stroke="currentColor" className="text-rule" vectorEffect="non-scaling-stroke" />
        {segments.map((s) => (
          <g key={s.from.t}>
            <polygon points={`${x(s.from.t)},150 ${x(s.from.t)},${y(s.from.v)} ${x(s.to.t)},${y(s.to.v)} ${x(s.to.t)},150`} fill={s.wasting ? '#e11d48' : '#059669'} opacity="0.18" />
            <line x1={x(s.from.t)} y1={y(s.from.v)} x2={x(s.to.t)} y2={y(s.to.v)} stroke={s.wasting ? '#e11d48' : '#059669'} strokeWidth="3" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          </g>
        ))}
        {last && <line x1={x(last.to.t)} x2={x(last.to.t)} y1={y(last.to.v)} y2="150" stroke={color} strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />}
      </svg>
      <div className="flex justify-between text-[10px] text-ink-lt">
        <span>١٢ بالليل</span><span>٦ الصبح</span><span>١٢ الضهر</span><span>٦ المغرب</span><span>١٢ بالليل</span>
      </div>

      <div className="grid grid-cols-2 gap-2 mt-3 text-center text-xs">
        <p className={`rounded-lg border p-2 ${wasting ? 'border-rule text-ink-lt' : 'border-emerald-600 text-ink font-bold'}`}>
          🚀 إنتاج: السرعة + {num(GAIN, 1)} × الدقايق
        </p>
        <p className={`rounded-lg border p-2 ${wasting ? 'border-rose-600 text-ink font-bold' : 'border-rule text-ink-lt'}`}>
          🐌 تضييع: السرعة − {num(FRICTION)} × الدقايق
        </p>
      </div>
      <p className="text-[11px] text-ink-lt mt-2 text-center">
        التباطؤ أسرع من التسارع ٦ مرات. السرعة بتبدأ من صفر كل يوم الساعة ١٢ بالليل.
      </p>
    </section>
  )
}
