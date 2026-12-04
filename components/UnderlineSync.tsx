'use client'
import { useEffect } from 'react'
import { SYNC_INTERVAL_MS, syncStatus, syncUnderlines } from '@/lib/underlineStore'

// Checks often but syncs only every 5 minutes, so reloads don't reset the clock
export default function UnderlineSync() {
  useEffect(() => {
    const tick = () => {
      if (Date.now() - syncStatus().lastAttempt >= SYNC_INTERVAL_MS) syncUnderlines()
    }
    tick()
    const timer = setInterval(tick, 15_000)
    return () => clearInterval(timer)
  }, [])
  return null
}
