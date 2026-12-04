'use client'
import { useEffect } from 'react'

// Save & restore window scroll position per page key.

const PREFIX = 'scroll-pos:'

function save(key: string, y: number) {
  try {
    localStorage.setItem(PREFIX + key, String(y))
  } catch {}
}

function load(key: string): number {
  try {
    const v = localStorage.getItem(PREFIX + key)
    return v ? parseInt(v, 10) : 0
  } catch {
    return 0
  }
}

export function useScrollRestore(key: string) {
  useEffect(() => {
    const path = window.location.pathname
    let ready = false
    let cancelled = false
    let pending: number | null = null
    let timer: ReturnType<typeof setTimeout> | undefined

    // Restore after the page is painted and fonts have settled the layout
    const restoreTimer = setTimeout(async () => {
      await document.fonts?.ready
      if (cancelled) return
      const saved = load(key)
      if (saved > 0 && !window.location.hash) {
        window.scrollTo({ top: saved, behavior: 'instant' })
      }
      ready = true
    }, 120)

    const flush = () => {
      clearTimeout(timer)
      if (pending !== null) save(key, pending)
      pending = null
    }

    function onScroll() {
      // The router scrolls to top while leaving; that must not overwrite the position
      if (!ready || window.location.pathname !== path) return
      pending = Math.round(window.scrollY)
      clearTimeout(timer)
      timer = setTimeout(flush, 300)
    }

    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', flush)

    return () => {
      cancelled = true
      clearTimeout(restoreTimer)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('pagehide', flush)
      document.removeEventListener('visibilitychange', flush)
      flush()
    }
  }, [key])
}
