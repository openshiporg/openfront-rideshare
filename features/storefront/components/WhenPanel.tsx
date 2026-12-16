'use client'

import { useMemo, useState } from 'react'
import { earliestScheduled } from '../domain/riderFlow'
import { clock, dayAndTime } from '../lib/format'
import { Button, cx } from './ui'

/**
 * Choosing a later pickup: a day strip and a column of times. Only reached from the Schedule half of
 * the switch; never a step in the booking path, and "Leave now" is always one tap away.
 */
export function WhenPanel({ when, leadMinutes, onDone, onCancel }: { when: string | null; leadMinutes: number; onDone: (when: string | null) => void; onCancel: () => void }) {
  const [now, setNow] = useState(() => new Date())
  const earliest = useMemo(() => earliestScheduled(now, leadMinutes), [now, leadMinutes])
  const days = useMemo(() => Array.from({ length: 7 }, (_, index) => { const day = new Date(earliest); day.setHours(0, 0, 0, 0); day.setDate(day.getDate() + index); return day }), [earliest])
  const initial = when ? new Date(when) : earliest
  const [day, setDay] = useState(() => Math.max(0, days.findIndex(d => d.toDateString() === initial.toDateString())))
  const [slot, setSlot] = useState<number | null>(() => when ? new Date(when).getTime() : 0)
  const slots = useMemo(() => {
    const start = days[day]
    const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1)
    const out: Date[] = []
    const step = 15 * 60_000
    const first = Math.ceil(Math.max(start.getTime(), earliest.getTime()) / step) * step
    for (let at = first; at < end.getTime(); at += step) out.push(new Date(at))
    return out
  }, [days, day, earliest])
  // Zero selects the initial suggestion. A stale choice needs an explicit new time.
  const chosen = slot === 0 ? slots[0] : slots.find(s => s.getTime() === slot)
  const needsSelection = slot !== 0 && !chosen
  function confirmPickup() {
    if (!chosen) return
    const fresh = new Date()
    // Match the quote's configured lead. The picker’s 15-minute floor is for suggestions only.
    if (chosen.getTime() < fresh.getTime() + leadMinutes * 60_000) {
      setNow(fresh)
      setDay(0)
      setSlot(null)
      return
    }
    onDone(chosen.toISOString())
  }
  return <div className="flex min-h-0 flex-col px-4 pt-2">
    <h2 className="display text-[22px] font-bold leading-7 tracking-[-0.02em]">Schedule a pickup</h2>
    <p className="mt-1 text-[14px] text-ink-2">Times shown in {Intl.DateTimeFormat().resolvedOptions().timeZone}. Choosing a time does not book a driver.</p>
    <div role="radiogroup" aria-label="Day" className="-mx-4 mt-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
      {days.map((d, index) => {
        const on = day === index
        return <button key={d.toISOString()} type="button" role="radio" aria-checked={on} onClick={() => { setDay(index); setSlot(needsSelection ? null : 0) }}
          className={cx('press flex h-[60px] w-14 shrink-0 flex-col items-center justify-center rounded-[18px] outline-none focus-visible:ring-2 focus-visible:ring-tide', on ? 'bg-tide text-on-tide' : 'bg-surface text-ink ring-1 ring-inset ring-rule')}>
          <span className={cx('text-[12px] font-semibold', on ? 'text-on-tide/80' : 'text-ink-3')}>{index === 0 && d.toDateString() === now.toDateString() ? 'Today' : d.toLocaleDateString([], { weekday: 'short' })}</span>
          <span className="display text-[18px] font-bold leading-6">{d.getDate()}</span>
        </button>
      })}
    </div>
    {!slots.length ? <p role="status" className="mt-3 text-sm">No remaining times. Choose another day.</p> :
      needsSelection && <p role="status" className="mt-3 text-sm">That pickup time is no longer available. Choose another time.</p>}
    <ul role="radiogroup" aria-label="Time" className="mt-3 grid max-h-[34dvh] grid-cols-3 gap-2 overflow-y-auto pb-1 [scrollbar-width:thin] min-[360px]:grid-cols-4">
      {slots.map(s => {
        const on = chosen?.getTime() === s.getTime()
        return <li key={s.getTime()}><button type="button" role="radio" aria-checked={on} onClick={() => setSlot(s.getTime())}
          className={cx('press flex h-11 w-full items-center justify-center rounded-full text-[15px] tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-tide', on ? 'bg-tide font-semibold text-on-tide' : 'bg-surface text-ink ring-1 ring-inset ring-rule')}>
          {clock(s)}
        </button></li>
      })}
    </ul>
    {leadMinutes > 15 && <p className="mt-2 text-[13px] text-ink-3">This ride can be scheduled from {dayAndTime(earliest)}.</p>}
    <Button size="lg" className="mt-4 w-full" disabled={!chosen} onClick={confirmPickup}><span className="truncate">{chosen ? `Schedule ${dayAndTime(chosen)}` : 'Schedule'}</span></Button>
    <div className="mt-2 grid grid-cols-2 gap-2">
      <Button tone="secondary" onClick={() => onDone(null)}>Leave now</Button>
      <Button tone="plain" onClick={onCancel}>Close</Button>
    </div>
  </div>
}

/**
 * The time switch, inside the sheet: "Leave now" and "Schedule" as two halves of one track, with a
 * white thumb that slides to the chosen half. Once a time is set, the Schedule half shows it.
 */
export function WhenSwitch({ when, onNow, onSchedule, className }: { when: string | null; onNow: () => void; onSchedule: () => void; className?: string }) {
  const later = Boolean(when)
  return <div role="radiogroup" aria-label="Pickup time" className={cx('relative grid h-[52px] grid-cols-2 rounded-full bg-well p-1', className)}>
    <span aria-hidden="true" className={cx('when-thumb absolute inset-y-1 left-1 w-[calc(50%-4px)] rounded-full bg-surface shadow-[0_1px_2px_rgba(16,35,31,0.12),0_2px_8px_-2px_rgba(16,35,31,0.18)]', later && 'translate-x-full')} />
    <button type="button" role="radio" aria-checked={!later} onClick={onNow}
      className={cx('press relative z-10 flex min-w-0 items-center justify-center gap-1.5 rounded-full px-2 text-[15px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-tide', later ? 'text-ink-2' : 'text-ink')}>
      <span className="truncate">Leave now</span>
    </button>
    <button type="button" role="radio" aria-checked={later} onClick={onSchedule} aria-label={later ? `Scheduled ${dayAndTime(when!)}. Change time` : 'Schedule for later'}
      className={cx('press relative z-10 flex min-w-0 items-center justify-center gap-1.5 rounded-full px-2 text-[15px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-tide', later ? 'text-ink' : 'text-ink-2')}>
      <span className="truncate">{later ? dayAndTime(when!) : 'Schedule'}</span>
    </button>
  </div>
}
