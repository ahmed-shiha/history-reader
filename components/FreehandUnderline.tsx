'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { CHANGE_EVENT, addUnderline, listUnderlines, removeUnderline } from '@/lib/underlineStore'
import { matchStroke, projectStroke, type Point } from '@/lib/underlineGeometry'

type Tool = 'off' | 'pen' | 'eraser'

interface Props {
  pageKey: string
  pageTitle: string
  contentRef: React.RefObject<HTMLDivElement>
}

interface Drawn {
  id: string
  segments: Point[][]
}

const TOOL_KEY = 'underlines:tool'
const toPath = (pts: Point[]) => 'M' + pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')

// Must sit inside a `relative` wrapper around the content element
export default function FreehandUnderline({ pageKey, pageTitle, contentRef }: Props) {
  const [tool, setTool] = useState<Tool>('off')
  const [drawn, setDrawn] = useState<Drawn[]>([])
  const [toast, setToast] = useState('')
  const svgRef = useRef<SVGSVGElement>(null)
  const liveRef = useRef<SVGPathElement>(null)
  const history = useRef<string[]>([])
  const drawnRef = useRef<Drawn[]>([])

  useEffect(() => {
    const saved = localStorage.getItem(TOOL_KEY)
    if (saved === 'pen') setTool('pen')
  }, [])

  const choose = (next: Tool) => {
    const value = tool === next ? 'off' : next
    setTool(value)
    localStorage.setItem(TOOL_KEY, value)
  }

  const redraw = useCallback(() => {
    const root = contentRef.current
    const svg = svgRef.current
    if (!root || !svg) return
    const origin = svg.getBoundingClientRect()
    const next = listUnderlines(pageKey).map((u) => ({
      id: u.id,
      segments: projectStroke(root, u).map((seg) =>
        seg.map(([x, y]): Point => [x - origin.left, y - origin.top]),
      ),
    }))
    drawnRef.current = next
    setDrawn(next)
  }, [pageKey, contentRef])

  useEffect(() => {
    const root = contentRef.current
    if (!root) return
    let frame = 0
    const schedule = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(redraw)
    }
    schedule()
    const observer = new ResizeObserver(schedule)
    observer.observe(root)
    document.fonts?.ready.then(schedule)
    window.addEventListener(CHANGE_EVENT, schedule)
    window.addEventListener('storage', schedule)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      window.removeEventListener(CHANGE_EVENT, schedule)
      window.removeEventListener('storage', schedule)
    }
  }, [redraw, contentRef])

  useEffect(() => {
    const root = contentRef.current
    if (!root || tool === 'off') return
    root.dataset.pen = tool
    const live = liveRef.current

    let pointer: number | null = null
    let points: Point[] = []
    let locked = false

    const reset = () => {
      pointer = null
      points = []
      locked = false
      live?.setAttribute('d', '')
    }

    const down = (e: PointerEvent) => {
      // A second finger means pinch or scroll, never a line
      if (!e.isPrimary) return reset()
      if (e.button !== 0) return
      pointer = e.pointerId
      points = [[e.clientX, e.clientY]]
      locked = false
    }

    const move = (e: PointerEvent) => {
      if (tool !== 'pen' || e.pointerId !== pointer) return
      points.push([e.clientX, e.clientY])
      if (!locked) {
        const dx = Math.abs(e.clientX - points[0][0])
        const dy = Math.abs(e.clientY - points[0][1])
        if (Math.hypot(dx, dy) < 10) return
        // Mostly vertical movement is a scroll gesture
        if (dy > dx) return reset()
        locked = true
        root.setPointerCapture(e.pointerId)
      }
      const origin = svgRef.current!.getBoundingClientRect()
      live?.setAttribute('d', toPath(points.map(([x, y]) => [x - origin.left, y - origin.top])))
    }

    const up = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return
      if (tool === 'eraser') {
        const [sx, sy] = points[0]
        if (Math.hypot(e.clientX - sx, e.clientY - sy) < 10) {
          const origin = svgRef.current!.getBoundingClientRect()
          const x = e.clientX - origin.left
          const y = e.clientY - origin.top
          const hit = drawnRef.current.find((d) =>
            d.segments.some((seg) => seg.some(([px, py]) => Math.hypot(px - x, py - y) < 18)),
          )
          if (hit) removeUnderline(hit.id)
        }
      } else if (locked && Math.abs(e.clientX - points[0][0]) > 15) {
        // Cap stored points to keep rows small
        const step = Math.ceil(points.length / 150)
        const sampled = points.filter((_, i) => i % step === 0 || i === points.length - 1)
        const match = matchStroke(root, sampled)
        if (match) {
          history.current.push(addUnderline({ page_key: pageKey, page_title: pageTitle, ...match }))
          setToast(match.text)
        } else {
          setToast('')
        }
      }
      reset()
    }

    root.addEventListener('pointerdown', down)
    root.addEventListener('pointermove', move)
    root.addEventListener('pointerup', up)
    root.addEventListener('pointercancel', reset)
    // Scrolling mid-stroke (wheel, keyboard) discards the stroke
    window.addEventListener('scroll', reset, { passive: true })
    return () => {
      delete root.dataset.pen
      reset()
      root.removeEventListener('pointerdown', down)
      root.removeEventListener('pointermove', move)
      root.removeEventListener('pointerup', up)
      root.removeEventListener('pointercancel', reset)
      window.removeEventListener('scroll', reset)
    }
  }, [tool, pageKey, pageTitle, contentRef])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(''), 2500)
    return () => clearTimeout(timer)
  }, [toast])

  const undo = () => {
    const id = history.current.pop() ?? listUnderlines(pageKey).at(-1)?.id
    if (id) removeUnderline(id)
  }

  const button = (active: boolean) =>
    `w-11 h-11 rounded-full shadow-lg border flex items-center justify-center text-lg transition-colors ${
      active ? 'bg-greek text-paper border-greek' : 'bg-paper text-ink border-rule'
    }`

  return (
    <>
      <svg ref={svgRef} className="underline-layer" aria-hidden="true">
        {drawn.map((d) => d.segments.map((seg, i) => <path key={`${d.id}-${i}`} d={toPath(seg)} />))}
        <path ref={liveRef} />
      </svg>

      <div className="fixed left-20 lg:left-4 bottom-5 z-40 flex gap-2 select-none" dir="ltr">
        <button type="button" className={button(tool === 'pen')} onClick={() => choose('pen')} title="القلم" aria-label="القلم" aria-pressed={tool === 'pen'}>
          ✏️
        </button>
        {tool !== 'off' && (
          <>
            <button type="button" className={button(tool === 'eraser')} onClick={() => choose('eraser')} title="ممحاة: اضغط على الخط" aria-label="ممحاة" aria-pressed={tool === 'eraser'}>
              🧽
            </button>
            <button type="button" className={button(false)} onClick={undo} title="تراجع" aria-label="تراجع">
              ↩️
            </button>
            <Link href="/underlines" className={button(false)} title="الخطوط المحفوظة" aria-label="الخطوط المحفوظة">
              📑
            </Link>
          </>
        )}
      </div>

      {toast && (
        <div role="status" className="fixed bottom-5 left-1/2 -translate-x-1/2 z-40 max-w-[70vw] truncate bg-ink text-paper text-sm px-4 py-2 rounded-lg shadow-xl">
          حُفِظ: {toast}
        </div>
      )}
    </>
  )
}
