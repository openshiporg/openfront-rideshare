'use client'
import { formatInZone } from '@/features/dashboard/lib/storeTime';

import { useEffect, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { RefreshCw } from 'lucide-react'
import { StatusDot } from './StatusTitle'
import { ops } from '../setup/setupMutations'

/** `clocks`: the button also runs the staff clock step (run-out offers, unserved requests, stuck refunds) before re-reading. The 15 s re-read never does. */
export function OperationalRefresh({ revision, clocks = false }: { revision: string; clocks?: boolean }) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [paused, setPaused] = useState(false)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState('')
  async function press() {
    if (!clocks) return refresh()
    setRunning(true); setError('')
    try { await ops.refreshClocks() } catch (reason) { setError(reason instanceof Error ? reason.message : 'Refresh failed.') }
    setRunning(false)
    startTransition(() => router.refresh())
  }
  // Server (UTC) and browser time zones differ, so the stamp renders only after mount.
  const [stamp, setStamp] = useState('')
  useEffect(() => { setStamp(formatInZone(revision, undefined, "datetime")) }, [revision])
  function refresh() {
    const editing = document.querySelector('[role="dialog"], [data-unsaved="true"], [data-command-pending="true"]') || ['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement?.tagName || '')
    setPaused(Boolean(editing))
    if (!pending && !editing && document.visibilityState === 'visible') startTransition(() => router.refresh())
  }
  useEffect(() => {
    const timer = window.setInterval(refresh, 15_000)
    window.addEventListener('focus', refresh)
    window.addEventListener('online', refresh)
    return () => { window.clearInterval(timer); window.removeEventListener('focus', refresh); window.removeEventListener('online', refresh) }
  }, [pending, router])
  return <div className="flex items-center gap-1 text-xs" aria-live="polite">
    <span className="flex items-center gap-1.5 px-2.5 tabular-nums text-muted-foreground"><StatusDot tone={paused ? 'amber' : 'green'} pulse={!paused} />{paused ? 'Paused' : 'Live'}{stamp ? ` · ${stamp}` : ''}</span>
    <button type="button" disabled={pending || running} onClick={press} className="inline-flex h-8 items-center gap-1.5 rounded-[4px] border border-input bg-background px-3 font-medium text-foreground transition-opacity disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <RefreshCw className={`size-3.5 ${pending || running ? 'animate-spin motion-reduce:animate-none' : ''}`} aria-hidden="true" />{pending || running ? 'Refreshing' : 'Refresh'}
    </button>
    {error && <span role="alert" className="text-destructive">{error}</span>}
  </div>
}
