'use client'
import { useEffect } from 'react'

// Remember the reading position per page: locally at once, then in the backend
// so another device opens on the same line.

interface Position {
  char_offset: number
  scroll_y: number
  updated_at: string
}

const PREFIX = 'read-pos:'
const OLD_PREFIX = 'scroll-pos:'
const TOP = 70 // just below the sticky nav
const PUSH_DELAY = 5000

function load(key: string): Position | null {
  try {
    const v = localStorage.getItem(PREFIX + key)
    if (v) return JSON.parse(v)
    const old = Number(localStorage.getItem(OLD_PREFIX + key))
    // Epoch timestamp: any position saved in the backend wins over a legacy one
    return old > 0 ? { char_offset: 0, scroll_y: old, updated_at: new Date(0).toISOString() } : null
  } catch {
    return null
  }
}

function store(key: string, p: Position) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(p))
  } catch {}
}

function push(key: string, p: Position) {
  return fetch('/api/reading-position', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ page_key: key, ...p }),
    keepalive: true,
  })
    .then((r) => r.ok)
    .catch(() => false)
}

// Character offset of the first text visible under the nav; 0 near the top
function visibleOffset(root: HTMLElement): number {
  if (root.getBoundingClientRect().top >= TOP) return 0
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const range = document.createRange()
  let offset = 0
  while (walker.nextNode()) {
    const node = walker.currentNode as Text
    range.selectNodeContents(node)
    const box = range.getBoundingClientRect()
    if (box.height > 0 && box.bottom > TOP && node.data.trim()) {
      let lo = 0
      let hi = node.length - 1
      while (lo < hi) {
        const mid = (lo + hi) >> 1
        range.setStart(node, mid)
        range.setEnd(node, mid + 1)
        if (range.getBoundingClientRect().bottom > TOP) hi = mid
        else lo = mid + 1
      }
      return offset + lo
    }
    offset += node.length
  }
  return 0
}

function offsetTop(root: HTMLElement, target: number): number | null {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  let offset = 0
  while (walker.nextNode()) {
    const node = walker.currentNode as Text
    if (target < offset + node.length) {
      const range = document.createRange()
      range.setStart(node, target - offset)
      range.setEnd(node, target - offset + 1)
      const r = range.getBoundingClientRect()
      return r.height > 0 ? r.top + window.scrollY - TOP : null
    }
    offset += node.length
  }
  return null
}

export function useScrollRestore(key: string, contentRef: React.RefObject<HTMLElement>) {
  useEffect(() => {
    const path = window.location.pathname
    const hasHash = Boolean(window.location.hash)
    let ready = false
    let cancelled = false
    let lastY = 0
    let scrolls = 0
    let unsaved = false
    let unpushed: Position | null = null
    let saveTimer: ReturnType<typeof setTimeout> | undefined
    let pushTimer: ReturnType<typeof setTimeout> | undefined

    const here = () => !cancelled && window.location.pathname === path

    function apply(p: Position) {
      const root = contentRef.current
      const anchored = root && p.char_offset > 0 ? offsetTop(root, p.char_offset) : null
      window.scrollTo({ top: anchored ?? p.scroll_y, behavior: 'instant' })
      // Restoring is not reading: its scroll event must not count as a new position
      lastY = window.scrollY
    }

    function save() {
      clearTimeout(saveTimer)
      const root = contentRef.current
      if (!unsaved || !root || !here()) return
      unsaved = false
      unpushed = {
        char_offset: visibleOffset(root),
        scroll_y: Math.round(window.scrollY),
        updated_at: new Date().toISOString(),
      }
      store(key, unpushed)
      clearTimeout(pushTimer)
      pushTimer = setTimeout(send, PUSH_DELAY)
    }

    async function send() {
      clearTimeout(pushTimer)
      const p = unpushed
      if (!p) return
      if ((await push(key, p)) && unpushed === p) unpushed = null
    }

    async function pull() {
      const seen = scrolls
      try {
        const res = await fetch(`/api/reading-position?key=${encodeURIComponent(key)}`)
        if (!res.ok) return
        const remote: Position | null = (await res.json()).position
        // The reader moved while we were waiting: leave them where they are
        if (!here() || scrolls !== seen) return
        const local = load(key)
        const remoteAt = remote ? Date.parse(remote.updated_at) : -1
        const localAt = local ? Date.parse(local.updated_at) : -1
        if (remote && remoteAt > localAt) {
          store(key, remote)
          if (!hasHash) apply(remote)
        } else if (local && localAt > Math.max(remoteAt, 0)) {
          push(key, local)
        }
      } catch {}
    }

    // Restore after the page is painted and fonts have settled the layout
    const restoreTimer = setTimeout(async () => {
      await document.fonts?.ready
      if (!here()) return
      const local = load(key)
      if (local && !hasHash) apply(local)
      ready = true
      pull()
    }, 120)

    function onScroll() {
      // The router scrolls to top while leaving; that must not overwrite the position
      if (!ready || !here() || Math.abs(window.scrollY - lastY) < 2) return
      lastY = window.scrollY
      scrolls++
      unsaved = true
      clearTimeout(saveTimer)
      saveTimer = setTimeout(save, 300)
    }

    function onVisibility() {
      if (document.visibilityState === 'hidden') {
        save()
        send()
      } else if (ready && here()) {
        // Back to an open tab: another device may have read further
        pull()
      }
    }

    function onPageHide() {
      save()
      send()
    }

    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('pagehide', onPageHide)
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      cancelled = true
      clearTimeout(restoreTimer)
      clearTimeout(saveTimer)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('pagehide', onPageHide)
      document.removeEventListener('visibilitychange', onVisibility)
      send()
    }
  }, [key, contentRef])
}
