'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { gql, idempotencyKey, type Identity, type LngLat, type TripVehicle } from '../lib/api'
import { formatMoney, initials, shortPlace, vehicleName, dayAndTime } from '../lib/format'
import { isFarePaid, rideStage, type RideStage } from '../domain/riderFlow'
import type { RiderReceipt } from '../domain/riderReceiptStorage'
import { Button, Icon, RouteMarks, Spinner, cx } from './ui'
import { SAVED_CARD_FIELDS, SavedCardRow, cardName, finishCardSetup, useSavedCard, type SavedCard } from './SavedCard'

type FareParts = { currencyCode?: string | null; totalMinor?: number | null; baseFareMinor?: number | null; distanceMinor?: number | null; durationMinor?: number | null; bookingFeeMinor?: number | null }
type Snapshot = { quote?: FareParts & { routeEvidence?: { pickup?: LngLat | null; dropoff?: LngLat | null } }; service?: { name?: string | null }; vehicle?: TripVehicle } | null
type RideView = {
  requestId: string; requestNumber: string; status: string; requestedFor: string | null; pickupLabel: string | null; dropoffLabel: string | null; handoffState: string
  fleetBrand: { name?: string } | null
  trip: { id: string; confirmationCode: string; status: string; bookingSnapshot: Snapshot; finalFareSnapshot: FareParts | null; driverLocation?: { lng: number; lat: number; at: string } | null; cancellationFee?: { amountMinor: number; currencyCode: string | null; charged: boolean; pending: boolean } | null } | null
}
type Driver = { publicName: string; photoUrl: string | null; rating: number | null; ratingCount: number | null }
type Card = { enabled: boolean; payable: boolean; status: string | null; amountMinor: number | null; currencyCode: string | null; url: string | null; savedCard: SavedCard | null; failure: string | null }
const CARD = `enabled payable status amountMinor currencyCode url failure savedCard { ${SAVED_CARD_FIELDS} }`
const LIVE: RideStage[] = ['finding', 'reassigning', 'assigned', 'arrived', 'onTrip', 'scheduled']

export type RideInfo = { stage: RideStage; driver: LngLat | null; pickup: LngLat | null; dropoff: LngLat | null; pickupLabel: string | null; dropoffLabel: string | null; tripCode: string | null }

/**
 * Everything after Request, in one sheet that changes with the ride: finding a driver → driver
 * card → on trip → receipt and rating. Polls the rider's own request (guest proof or account).
 */
export function RidePanel({ requestId, receipt, identity, fleetName, onInfo, onDone, fallbackFare, fallbackService }: {
  requestId: string
  receipt: RiderReceipt | null
  identity: Identity
  fleetName: string
  onInfo: (info: RideInfo | null) => void
  onDone: () => void
  fallbackFare?: string | null
  fallbackService?: string | null
}) {
  const [view, setView] = useState<RideView | null>(null)
  const [driver, setDriver] = useState<Driver | null>(null)
  const [card, setCard] = useState<Card | null>(null)
  const [failed, setFailed] = useState(false)
  const [tick, setTick] = useState(0)
  const [confirming, setConfirming] = useState(false)
  const [notice, setNotice] = useState('')
  const proof = receipt?.requestProof ?? null
  const stage = view ? rideStage(view.status, view.trip?.status, view.handoffState, view.requestedFor) : 'unknown'
  const live = LIVE.includes(stage)
  const tripId = view?.trip?.id ?? null
  const tripCode = view?.trip?.confirmationCode ?? null

  const readingStatus = useRef(false)
  useEffect(() => {
    readingStatus.current = true
    let active = true
    const controller = new AbortController()
    gql<{ riderRequestStatus: RideView | null }>(`query RideStatus($id: ID!, $proof: String) { riderRequestStatus(requestId: $id, requestProof: $proof) { requestId requestNumber status requestedFor pickupLabel dropoffLabel handoffState fleetBrand trip { id confirmationCode status bookingSnapshot finalFareSnapshot driverLocation { lng lat at } cancellationFee { amountMinor currencyCode charged pending } } } }`, { id: requestId, proof }, { signal: controller.signal, timeoutMs: 9000 })
      .then(data => {
        if (!active) return
        const result = data?.riderRequestStatus
        if (!result || result.requestId !== requestId) { setView(null); setFailed(true); return }
        setView(result)
        setFailed(false)
      })
      .catch(() => { if (active && !controller.signal.aborted) setFailed(true) })
      .finally(() => { if (active) readingStatus.current = false })
    return () => { active = false; readingStatus.current = false; controller.abort() }
  }, [requestId, proof, tick])

  // Live rides refresh every 5 s (and on focus); finished ones stop.
  useEffect(() => {
    if (view && !live) return
    // A valid response may take longer than the polling interval. Only explicit
    // refreshes (for example after cancellation) should supersede a pending read.
    const focus = () => { if (!readingStatus.current) setTick(t => t + 1) }
    const timer = window.setInterval(focus, 5000)
    window.addEventListener('focus', focus)
    return () => { window.clearInterval(timer); window.removeEventListener('focus', focus) }
  }, [live, view])

  // The assigned driver, once per trip.
  useEffect(() => {
    if (!tripCode) { setDriver(null); return }
    let active = true
    gql<{ publicRideshareTrip: { driver: Driver | null } | null }>(`query RideDriver($code: String!, $id: ID, $proof: String) { publicRideshareTrip(confirmationCode: $code, requestId: $id, requestProof: $proof) { driver { publicName photoUrl rating ratingCount } } }`, { code: tripCode, id: requestId, proof })
      .then(data => { if (active) setDriver(data.publicRideshareTrip?.driver ?? null) }).catch(() => { /* the vehicle still shows */ })
    return () => { active = false }
  }, [tripCode, requestId, proof])

  // Card on file: asked for while the first ride looks for a driver, so the fare can be charged at drop-off.
  const saved = useSavedCard(Boolean(identity))
  useEffect(() => {
    if (!identity) return
    void finishCardSetup().then(result => { if (result) { setNotice(result.message); saved.reload(); setTick(t => t + 1) } })
  }, [identity]) // eslint-disable-line react-hooks/exhaustive-deps
  const returnTo = typeof window === 'undefined' ? '/' : window.location.pathname + window.location.search

  // Card payment (Stripe Checkout) for a signed-in rider's trip; settles a return from Checkout.
  useEffect(() => {
    if (!tripId || !identity) { setCard(null); return }
    let active = true
    void (async () => {
      try {
        const checkout = new URLSearchParams(window.location.search).get('checkout')
        if (checkout?.startsWith('cs_')) {
          const done = await gql<{ confirmTripCardPayment: Card }>(`mutation ConfirmCard($tripId: ID!) { confirmTripCardPayment(tripId: $tripId) { ${CARD} } }`, { tripId }, { timeoutMs: 25_000 })
          if (active) setNotice(done.confirmTripCardPayment.status === 'captured' ? 'Payment received. Thanks for riding.' : 'Your payment is processing.')
          window.history.replaceState(null, '', window.location.pathname + `?request=${encodeURIComponent(requestId)}`)
        } else if (checkout === 'cancelled' && active) setNotice('Payment cancelled. You can pay any time.')
        const data = await gql<{ tripCardPayment: Card }>(`query TripCard($tripId: ID!) { tripCardPayment(tripId: $tripId) { ${CARD} } }`, { tripId })
        if (active) setCard(data.tripCardPayment)
      } catch { if (active) setCard(null) }
    })()
    return () => { active = false }
  }, [tripId, identity, view?.trip?.status, requestId, saved.card?.last4])

  const evidence = view?.trip?.bookingSnapshot?.quote?.routeEvidence
  const where = view?.trip?.driverLocation
  const driverPoint: LngLat | null = where && LIVE.includes(stage) ? [where.lng, where.lat] : null
  const infoKey = [view?.requestId, stage, driverPoint?.join(), evidence?.pickup?.join(), evidence?.dropoff?.join(), view?.pickupLabel, view?.dropoffLabel, tripCode].join('|')
  const report = useRef(onInfo)
  useEffect(() => { report.current = onInfo })
  useEffect(() => { report.current(view ? { stage, driver: driverPoint, pickup: evidence?.pickup ?? null, dropoff: evidence?.dropoff ?? null, pickupLabel: view.pickupLabel, dropoffLabel: view.dropoffLabel, tripCode } : null) }, [infoKey]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!view) return <div className="px-4 pb-4 pt-3">
    {failed ? <div className="space-y-4">
      <h2 className="display text-[22px] font-bold leading-7 tracking-[-0.02em]">Ride status unavailable</h2>
      <p className="text-[15px] text-ink-2">Check your connection and use the original account or browser. Confirm the ride with dispatch before booking again.</p>
      <div className="grid grid-cols-2 gap-2"><Button tone="secondary" onClick={() => setTick(t => t + 1)}>Retry status</Button><ButtonLinkPrimary href="/account/signin">Sign in</ButtonLinkPrimary></div>
    </div> : <div className="flex items-center gap-3 py-6 text-[16px]"><Spinner />Loading your ride…</div>}
  </div>

  const snapshot = view.trip?.bookingSnapshot
  const fare = view.trip?.finalFareSnapshot?.totalMinor != null ? view.trip.finalFareSnapshot : snapshot?.quote
  const fareText = fare?.totalMinor != null && fare.currencyCode ? formatMoney(fare.totalMinor, fare.currencyCode) : fallbackFare || null
  const serviceName = snapshot?.service?.name || fallbackService || null
  const fareLines = fareBreakdown(fare)
  const step = stage === 'onTrip' ? 3 : stage === 'arrived' ? 2 : stage === 'assigned' ? (view.trip?.status === 'driver_en_route' ? 1 : 0) : -1
  const vehicle = snapshot?.vehicle
  const signedInOwner = Boolean(identity)
  const headline: Record<RideStage, string> = {
    finding: 'Finding your driver', reassigning: 'Finding you another driver', scheduled: view.requestedFor ? `Pickup ${dayAndTime(view.requestedFor)}` : 'Ride scheduled',
    assigned: view.trip?.status === 'driver_en_route' ? (driver ? `${firstName(driver.publicName)} is on the way` : 'Your driver is on the way') : (driver ? `${firstName(driver.publicName)} is your driver` : 'Driver assigned'), arrived: 'Your driver has arrived', onTrip: `Heading to ${shortPlace(view.dropoffLabel) || 'your destination'}`,
    completed: 'You’ve arrived', cancelled: 'Ride cancelled', noDriver: 'No drivers were available', unknown: 'Ride update',
  }
  const sub: Partial<Record<RideStage, string>> = {
    finding: `${fleetName} is assigning a driver to your ride.`,
    reassigning: 'Your driver had to cancel. You won’t be charged for that.',
    scheduled: view.trip ? 'Your driver is confirmed for this time.' : `${fleetName} will assign a driver before pickup.`,
    arrived: 'Meet them at the pickup spot.',
    noDriver: 'You weren’t charged. Try requesting again.',
    cancelled: cancelledNote(view.trip?.cancellationFee, fleetName),
  }
  const paid = Boolean(card?.enabled && isFarePaid(card.status))
  const canCancelRequest = ['requested', 'matching'].includes(view.status) && (!view.trip || view.trip.status === 'cancelled')
  const canCancelTrip = Boolean(view.trip && ['driver_assigned', 'driver_en_route', 'driver_arrived'].includes(view.trip.status))

  return <div className="flex min-h-0 flex-col overflow-y-auto px-4 pb-2 pt-2 lg:px-5 lg:pt-5">
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 className="display text-[22px] font-bold leading-7 tracking-[-0.02em]" aria-live="polite">{headline[stage]}</h2>
        {sub[stage] && <p className="mt-1 text-[15px] text-ink-2">{sub[stage]}</p>}
      </div>
    </div>
    {failed && <p role="alert" className="mt-2 text-sm text-alert">
      Showing the last known ride status. <button type="button" className="min-h-11 underline" onClick={() => setTick(t => t + 1)}>Retry status</button>
    </p>}
    {(stage === 'finding' || stage === 'reassigning') && <div className="progress mt-4" role="progressbar" aria-label="Finding a driver"><span /></div>}
    {step >= 0 && <ol className="mt-4 grid grid-cols-4 gap-1.5" aria-label="Ride progress">
      {STEPS.map((label, index) => <li key={label} aria-current={index === step ? 'step' : undefined} className="min-w-0">
        <span className={cx('block h-1 rounded-full transition-colors duration-300 motion-reduce:transition-none', index <= step ? 'bg-tide' : 'bg-tide-soft')} />
        <span className={cx('mt-1.5 block truncate text-[12px] leading-4', index === step ? 'font-semibold text-ink' : 'text-ink-3')}>{label}</span>
      </li>)}
    </ol>}

    {view.trip && (driver || vehicle) && !['completed', 'cancelled'].includes(stage) && <div className="mt-4 flex items-center gap-3 rounded-[20px] bg-surface p-3.5 shadow-[0_10px_24px_-18px_rgba(16,35,31,0.35)] ring-1 ring-rule">
      {driver?.photoUrl ? <img src={driver.photoUrl} alt="" className="size-14 shrink-0 rounded-full object-cover ring-2 ring-surface" /> : <span aria-hidden="true" className="grid size-14 shrink-0 place-items-center rounded-full bg-tide-soft text-tide text-[18px] font-semibold">{driver ? initials(driver.publicName) : <Icon.person className="size-6" />}</span>}
      <div className="min-w-0 flex-1">
        <p className="truncate text-[17px] font-semibold">{driver?.publicName || 'Your driver'}{driver?.rating != null && <span className="ml-2 inline-flex items-center gap-0.5 text-[14px] font-medium"><Icon.star className="size-3.5" />{driver.rating.toFixed(2)}</span>}</p>
        <p className="truncate text-[14px] text-ink-2">{vehicleName(vehicle) || serviceName}</p>
      </div>
      {vehicle?.plateMasked && <span className="shrink-0 rounded-[10px] bg-paper px-2.5 py-1.5 text-[15px] font-semibold tabular-nums tracking-wide ring-1 ring-inset ring-rule">{vehicle.plateMasked}</span>}
    </div>}

    <div className="mt-3 rounded-[20px] bg-surface ring-1 ring-rule">
      <div className="flex gap-3 px-4 py-3.5">
        <RouteMarks className="py-[5px]" />
        <div className="min-w-0 flex-1 space-y-3 text-[15px] font-medium leading-5">
          <p className="truncate">{view.pickupLabel || 'Pickup'}</p>
          <p className="truncate">{view.dropoffLabel || 'Destination'}</p>
        </div>
      </div>
      <div className="flex items-center justify-between gap-3 border-t border-rule px-4 py-3 text-[15px]">
        <span className="min-w-0 truncate text-ink-2">{stage === 'completed' || paid ? (serviceName ? `${serviceName} · fare` : 'Fare') : serviceName ? `${serviceName} · estimate` : 'Fare estimate'}</span>
        <span className="display shrink-0 text-[18px] font-bold tabular-nums">{fareText || '…'}</span>
      </div>
      {fareLines && <details className="group border-t border-rule">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-4 text-[14px] font-medium text-ink-2 [&::-webkit-details-marker]:hidden">Fare details<Icon.chevronDown className="size-4 transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none" /></summary>
        <dl className="space-y-1.5 px-4 pb-3.5 text-[14px]">
          {fareLines.map(([label, amount]) => <div key={label} className="flex justify-between gap-3"><dt className="text-ink-2">{label}</dt><dd className="tabular-nums">{amount}</dd></div>)}
        </dl>
      </details>}
    </div>

    {card?.enabled && card.status === 'refunded' && <div className="mt-3 flex items-center gap-2 rounded-[18px] bg-surface px-4 py-3 text-[15px] ring-1 ring-rule"><Icon.check className="size-5 text-tide" />Refunded{card.amountMinor != null && card.currencyCode ? ` · ${formatMoney(card.amountMinor, card.currencyCode)}` : ''}</div>}
    {card?.enabled && card.status === 'partially_refunded' && <div className="mt-3 flex items-center gap-2 rounded-[18px] bg-surface px-4 py-3 text-[15px] ring-1 ring-rule"><Icon.check className="size-5 text-tide" />Partly refunded</div>}
    {card?.enabled && card.status === 'captured' && <div className="mt-3 flex items-center gap-2 rounded-[18px] bg-surface px-4 py-3 text-[15px] ring-1 ring-rule"><Icon.check className="size-5 text-tide" />{card.savedCard ? `Paid · ${cardName(card.savedCard)}` : 'Paid by card'}</div>}
    {card?.enabled && card.status !== 'captured' && card.failure && <p role="alert" className="mt-3 rounded-[18px] bg-alert-soft px-4 py-3 text-[14px] text-alert">Your card was declined.{declineReason(card.failure) ? ` ${declineReason(card.failure)}` : ''} Pay below, or add another card.</p>}
    {card?.enabled && !isFarePaid(card.status) && card.savedCard && !card.failure && !['cancelled'].includes(stage) && <div className="mt-3 flex items-center gap-2 rounded-[18px] bg-surface px-4 py-3 text-[15px] ring-1 ring-rule"><Icon.card className="size-5 shrink-0" /><span className="truncate">{stage === 'completed' ? `Charging ${cardName(card.savedCard)}…` : `${cardName(card.savedCard)} is charged after the ride`}</span></div>}
    {card?.enabled && card.payable && card.status !== 'captured' && <div className="mt-3 flex items-center justify-between gap-3 rounded-[18px] bg-surface py-2.5 pl-4 pr-2.5 ring-1 ring-rule">
      <span className="flex items-center gap-2 text-[15px]"><Icon.card className="size-5" />Pay by card</span>
      <PayButton tripId={tripId!} onError={setNotice} />
    </div>}
    {identity && saved.enabled && saved.loaded && ((!saved.card && LIVE.includes(stage) && !paid) || (card?.failure && card.status !== 'captured')) && <div className="mt-3">
      <SavedCardRow card={saved.card} returnTo={returnTo} label="Save a card" quiet={Boolean(card?.payable)} onError={setNotice} />
      {!saved.card && <p className="mt-2 text-[13px] leading-[18px] text-ink-3">With a saved card, {fleetName} charges the fare when you arrive.</p>}
    </div>}
    {notice && <p role="status" className="mt-3 text-[14px] text-ink-2">{notice}</p>}

    {stage === 'completed' && tripId && <RateRide tripId={tripId} signedIn={signedInOwner} driverName={driver ? firstName(driver.publicName) : null} />}

    <div className="mt-4 space-y-2">
      {live && <div className={cx('grid gap-2 [&>button]:px-2 [&>button]:text-[15px]', signedInOwner && view.trip ? 'grid-cols-3' : 'grid-cols-2')}>
        <ShareButton requestId={requestId} code={tripCode} />
        {signedInOwner && view.trip && <MessageButton tripId={view.trip.id} />}
        {(canCancelRequest || canCancelTrip) ? <Button tone="danger" onClick={() => setConfirming(true)}>Cancel</Button> : <Button tone="secondary" onClick={() => setTick(t => t + 1)}>Refresh</Button>}
      </div>}
      {!live && <Button size="lg" className="w-full" onClick={onDone}>{stage === 'completed' ? 'Done' : 'Book another ride'}</Button>}
    </div>
    {canCancelTrip && !signedInOwner && <p className="mt-3 text-[13px] text-ink-2">To cancel after a driver is assigned, <Link href="/account/signin" className="font-semibold underline underline-offset-2">sign in</Link> with the account you booked with, or contact {fleetName}.</p>}
    <p className="mt-3 text-center font-mono text-[12px] tracking-wide text-ink-3">{tripCode || view.requestNumber}</p>

    {confirming && <CancelConfirm requestId={requestId} proof={proof} tripId={canCancelTrip && signedInOwner ? tripId : null} requestCancellable={canCancelRequest} onClose={() => setConfirming(false)} onCancelled={() => { setConfirming(false); setTick(t => t + 1) }} />}
  </div>
}

/** Stripe's decline text, only when it says more than "Your card was declined." */
function declineReason(message: string | null) {
  const text = (message || '').trim()
  const plain = (value: string) => value.toLowerCase().replace(/[^a-z]/g, '')
  if (!text || plain(text) === plain('Your card was declined.') || plain(text) === plain('The card was declined.') || plain(text) === plain('The card was not charged.')) return ''
  return /[.!?]$/.test(text) ? text : `${text}.`
}

const firstName = (name: string) => name.split(/\s+/)[0] || name
const STEPS = ['Assigned', 'On the way', 'Arrived', 'On trip']
/** The fare's parts, shown only when they add up to the total (a minimum fare or multiplier would not). */
function fareBreakdown(fare: FareParts | null | undefined): Array<[string, string]> | null {
  const currency = fare?.currencyCode
  if (!fare || !currency || fare.totalMinor == null) return null
  const parts = ([['Base fare', fare.baseFareMinor], ['Distance', fare.distanceMinor], ['Time', fare.durationMinor], ['Booking fee', fare.bookingFeeMinor]] as Array<[string, number | null | undefined]>)
    .filter((part): part is [string, number] => typeof part[1] === 'number' && part[1] > 0)
  if (parts.length < 2 || parts.reduce((sum, part) => sum + part[1], 0) !== fare.totalMinor) return null
  return parts.map(([label, amount]) => [label, formatMoney(amount, currency)])
}
function ButtonLinkPrimary({ href, children }: { href: string; children: React.ReactNode }) {
  return <Link href={href} className="press inline-flex h-12 items-center justify-center rounded-full bg-tide px-5 text-[16px] font-semibold text-on-tide">{children}</Link>
}

function ShareButton({ requestId, code }: { requestId: string; code: string | null }) {
  const [copied, setCopied] = useState(false)
  async function share() {
    const url = `${window.location.origin}${code ? `/rides/${encodeURIComponent(code)}?request=${encodeURIComponent(requestId)}` : '/'}`
    try {
      if (navigator.share) await navigator.share({ title: 'My ride', url })
      else { await navigator.clipboard.writeText(url); setCopied(true); window.setTimeout(() => setCopied(false), 2000) }
    } catch { /* closed the share sheet */ }
  }
  return <Button tone="secondary" onClick={() => void share()}><Icon.share className="size-[18px]" />{copied ? 'Copied' : 'Share'}</Button>
}

function PayButton({ tripId, onError }: { tripId: string; onError: (text: string) => void }) {
  const [busy, setBusy] = useState(false)
  async function pay() {
    setBusy(true)
    try {
      const data = await gql<{ startTripCardPayment: Card }>(`mutation StartCard($tripId: ID!) { startTripCardPayment(tripId: $tripId) { ${CARD} } }`, { tripId }, { timeoutMs: 25_000 })
      if (data.startTripCardPayment.url) { window.location.assign(data.startTripCardPayment.url); return }
      onError('Card payment couldn’t start. Try again.')
    } catch (cause) { onError(cause instanceof Error ? cause.message : 'Card payment couldn’t start.') }
    setBusy(false)
  }
  return <Button size="sm" disabled={busy} onClick={() => void pay()}>{busy ? 'Opening…' : 'Pay fare'}</Button>
}

function MessageButton({ tripId }: { tripId: string }) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle')
  async function send() {
    if (!text.trim()) return
    setState('sending')
    try { await gql('mutation Message($tripId: ID!, $body: String!, $key: String!) { sendTripMessage(tripId: $tripId, body: $body, idempotencyKey: $key) { id } }', { tripId, body: text.trim(), key: idempotencyKey('message') }); setText(''); setState('sent') }
    catch { setState('failed') }
  }
  return <>
    <Button tone="secondary" onClick={() => { setOpen(true); setState('idle') }}><Icon.message className="size-[18px]" />Message</Button>
    {open && <Overlay label="Message your driver" onClose={() => setOpen(false)}>
      <h3 className="display text-[22px] font-bold leading-7 tracking-[-0.02em]">Message your driver</h3>
      <textarea value={text} onChange={event => setText(event.target.value)} rows={3} maxLength={2000} placeholder="I’m by the main entrance" className="mt-3 w-full rounded-[16px] bg-surface ring-1 ring-inset ring-rule px-4 py-3 text-[16px] outline-none focus-visible:ring-2 focus-visible:ring-tide" />
      {state === 'sent' && <p role="status" className="mt-2 text-[14px]">Sent.</p>}
      {state === 'failed' && <p role="alert" className="mt-2 text-[14px] text-alert">Not sent. Try again.</p>}
      <div className="mt-3 grid grid-cols-2 gap-2"><Button tone="secondary" onClick={() => setOpen(false)}>Close</Button><Button disabled={state === 'sending' || !text.trim()} onClick={() => void send()}>{state === 'sending' ? 'Sending…' : 'Send'}</Button></div>
    </Overlay>}
  </>
}

function RateRide({ tripId, signedIn, driverName }: { tripId: string; signedIn: boolean; driverName: string | null }) {
  const [rating, setRating] = useState(0)
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle')
  useEffect(() => {
    if (!signedIn) return
    let active = true
    gql<{ myTripRating: number | null }>('query MyTripRating($tripId: ID!) { myTripRating(tripId: $tripId) }', { tripId })
      .then(data => { if (active && typeof data?.myTripRating === 'number') { setRating(data.myTripRating); setState('sent') } })
      .catch(() => {})
    return () => { active = false }
  }, [signedIn, tripId])
  if (!signedIn) return <p className="mt-4 text-[14px] text-ink-2"><Link href="/account/signin" className="font-semibold text-ink underline underline-offset-2">Sign in</Link> to rate this ride.</p>
  async function send(value: number) {
    setRating(value); setState('sending')
    try { await gql('mutation Rate($tripId: ID!, $rating: Int!, $key: String!) { submitTripReview(tripId: $tripId, rating: $rating, idempotencyKey: $key) { id } }', { tripId, rating: value, key: idempotencyKey('review') }); setState('sent') }
    catch { setState('failed') }
  }
  return <div className="mt-4 border-t border-rule pt-4 text-center">
    <p className="text-[16px] font-semibold">{state === 'sent' ? 'Thanks for rating' : `How was your ride${driverName ? ` with ${driverName}` : ''}?`}</p>
    <div role="radiogroup" aria-label="Rating" className="mt-2 flex justify-center gap-1">
      {[1, 2, 3, 4, 5].map(value => <button key={value} type="button" role="radio" aria-checked={rating === value} aria-label={`${value} star${value === 1 ? '' : 's'}`} disabled={state === 'sending' || state === 'sent'} onClick={() => void send(value)}
        className="press grid size-11 place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-tide"><Icon.star className={cx('size-8', value <= rating ? 'text-signal' : 'text-rule-strong')} /></button>)}
    </div>
    {state === 'failed' && <p role="alert" className="text-[14px] text-alert">Rating not sent. Each ride can be rated once.</p>}
  </div>
}

/** Uber's cancel confirmation: what it costs, then "Keep ride" or "Cancel ride". */
type RequestIntent = { v: 1; requestId: string; requestProof: string | null; actorId: string; key: string; phase: 'pending' | 'resolved' }
const cancelKey = (id: string) => `openfront-rideshare-request-cancel-v1:${id}`
function CancelConfirm({ requestId, proof, tripId, requestCancellable, onClose, onCancelled }: { requestId: string; proof: string | null; tripId: string | null; requestCancellable: boolean; onClose: () => void; onCancelled: () => void }) {
  const [preview, setPreview] = useState<{ kind: 'request'; actorId: string } | { kind: 'trip'; actorId: string; acceptedOfferId: string; updatedAt: string; feeMinor: number; currencyCode: string } | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'sending' | 'failed' | 'unavailable'>('loading')
  useEffect(() => {
    let active = true
    void (async () => {
      try {
        if (requestCancellable) {
          const pending = readIntent(requestId)
          if (pending?.phase === 'pending') { if (active) { setPreview({ kind: 'request', actorId: pending.actorId }); setState('ready') } return }
          const data = await gql<{ riderRequestCancellationPreview: { requestId: string; actorId: string; status: string } | null }>('query CancelPreview($id: ID!, $proof: String) { riderRequestCancellationPreview(requestId: $id, requestProof: $proof) }', { id: requestId, proof })
          const result = data.riderRequestCancellationPreview
          if (!result || result.requestId !== requestId || !result.actorId) throw new Error()
          if (active) { setPreview({ kind: 'request', actorId: result.actorId }); setState('ready') }
        } else if (tripId) {
          const data = await gql<{ tripCancellationPreview: { actorId: string; acceptedOfferId: string; updatedAt: string; feeMinor: number; currencyCode: string } | null }>('query TripCancelPreview($id: ID!) { tripCancellationPreview(tripId: $id) }', { id: tripId })
          const result = data.tripCancellationPreview
          if (!result) throw new Error()
          if (active) { setPreview({ kind: 'trip', ...result }); setState('ready') }
        } else throw new Error()
      } catch { if (active) setState('unavailable') }
    })()
    return () => { active = false }
  }, [requestId, proof, tripId, requestCancellable])

  async function confirm() {
    if (!preview || state === 'sending') return
    setState('sending')
    try {
      if (preview.kind === 'request') {
        // The cancel intent is saved before it is sent, so an unconfirmed cancel retries with the same key.
        let intent = readIntent(requestId)
        if (!intent || intent.phase === 'resolved') {
          intent = { v: 1, requestId, requestProof: proof, actorId: preview.actorId, key: idempotencyKey('cancel-request'), phase: 'pending' }
          sessionStorage.setItem(cancelKey(requestId), JSON.stringify(intent))
        }
        const data = await gql<{ cancelRideRequest: { requestId: string; status: string } }>('mutation CancelRequest($id: ID!, $proof: String, $key: String!, $actor: ID!) { cancelRideRequest(requestId: $id, requestProof: $proof, idempotencyKey: $key, expectedActorId: $actor) { requestId status replayed alreadyCancelled } }', { id: requestId, proof: intent.requestProof, key: intent.key, actor: intent.actorId })
        if (data.cancelRideRequest?.status !== 'cancelled') throw new Error()
        sessionStorage.setItem(cancelKey(requestId), JSON.stringify({ ...intent, phase: 'resolved' }))
      } else {
        await gql('mutation CancelTrip($tripId: ID!, $key: String!, $actor: ID!, $offer: ID!, $at: DateTime!, $fee: Int!, $currency: String!) { cancelRide(tripId: $tripId, reasonCode: "rider_cancelled", reason: "Cancelled by rider", idempotencyKey: $key, expectedActorId: $actor, expectedAcceptedOfferId: $offer, expectedUpdatedAt: $at, expectedFeeMinor: $fee, expectedCurrencyCode: $currency) { id } }',
          { tripId, key: idempotencyKey('cancel-trip'), actor: preview.actorId, offer: preview.acceptedOfferId, at: preview.updatedAt, fee: preview.feeMinor, currency: preview.currencyCode })
      }
      onCancelled()
    } catch { setState('failed') }
  }
  const fee = preview?.kind === 'trip' && preview.feeMinor > 0 ? formatMoney(preview.feeMinor, preview.currencyCode) : null
  return <Overlay label="Cancel ride" onClose={state === 'sending' ? () => {} : onClose}>
    <h3 className="display text-[22px] font-bold leading-7 tracking-[-0.02em]">Cancel your ride?</h3>
    <p className="mt-2 text-[15px] text-ink-2">{state === 'loading' ? 'Checking…' : state === 'unavailable' ? 'This ride can’t be cancelled here any more. It may already have a driver.' : fee ? `A driver has already been assigned to your ride, so a ${fee} cancellation fee applies.` : 'You won’t be charged.'}</p>
    {state === 'failed' && <p role="alert" className="mt-2 text-[14px] text-alert">We couldn’t confirm the cancellation. Try again.</p>}
    <div className="mt-4 grid gap-2">
      <Button size="lg" disabled={!preview || state === 'loading' || state === 'sending' || state === 'unavailable'} onClick={() => void confirm()}>{state === 'sending' ? <><Spinner className="size-4" />Cancelling…</> : state === 'failed' ? 'Try again' : 'Cancel ride'}</Button>
      <Button tone="secondary" size="lg" disabled={state === 'sending'} onClick={onClose}>Keep ride</Button>
    </div>
  </Overlay>
}
function readIntent(requestId: string): RequestIntent | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(cancelKey(requestId)) || 'null')
    return value?.v === 1 && value.requestId === requestId && typeof value.key === 'string' && typeof value.actorId === 'string' ? value : null
  } catch { return null }
}

/** A small sheet over the ride sheet, for confirms and short inputs. */
function Overlay({ label, onClose, children }: { label: string; onClose: () => void; children: React.ReactNode }) {
  const close = useRef(onClose)
  useEffect(() => { close.current = onClose })
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') close.current() }
    window.addEventListener('keydown', key)
    box.current?.querySelector<HTMLElement>('textarea, button')?.focus({ preventScroll: true })
    return () => window.removeEventListener('keydown', key)
  }, [])
  return <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 fade-in lg:items-center" onPointerDown={event => { if (event.target === event.currentTarget) close.current() }}>
    <div ref={box} role="dialog" aria-modal="true" aria-label={label} className="sheet-in w-full max-w-[460px] rounded-t-[28px] bg-paper p-5 pb-[max(env(safe-area-inset-bottom),20px)] lg:rounded-2xl">{children}</div>
  </div>
}

/** What the rider owes after cancelling, said once and the same way the fleet's records say it. */
function cancelledNote(fee: { amountMinor: number; currencyCode: string | null; charged: boolean; pending: boolean } | null | undefined, fleetName: string) {
  if (!fee) return 'You won’t be charged for this ride.'
  const amount = new Intl.NumberFormat('en-US', { style: 'currency', currency: fee.currencyCode || 'USD' }).format(fee.amountMinor / 100)
  if (fee.charged) return `A ${amount} cancellation fee was charged to your saved card.`
  if (fee.pending) return `A ${amount} cancellation fee is being charged to your saved card.`
  return `A ${amount} cancellation fee applies because your driver was already assigned. No card was on file, so nothing was charged. ${fleetName} may ask you to pay it.`
}
