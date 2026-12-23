import { CommandRecovery } from '@/features/platform/components/CommandRecovery'
import { parseQueueSearch, queueSearchHref } from '@/features/platform/components/queueSearch'
import { Clock, Users } from 'lucide-react'
import { QueueIssues, QueuePagination } from '@/features/platform/components/QueuePagination'
import { StatusTitle } from '@/features/platform/components/StatusTitle'
import { RouteLine } from '@/features/platform/components/RouteLine'
import { statusLabel, statusTone, formatWhen } from '@/features/platform/lib/statusTone'
import { keystoneClient } from '@/features/dashboard/lib/keystoneClient'
import { OperationsBoard } from '@/features/platform/components/OperationsBoard'
import { operationsEnabled } from '@/features/keystone/domain/operationalReadiness'
import { DispatchOfferControl } from '../components/DispatchOfferControl'
import { NewRideSheet } from '../components/NewRideSheet'
import { dispatchBoardQuery } from '../domain/dispatchBoardQuery'
import { phoneBookingServices } from '../domain/phoneBookingServices'
import {
  DISPATCH_MAX_PAGE,
  DISPATCH_PAGE_SIZE,
  dispatchPageHref,
  dispatchRequestWhere,
  parseDispatchBoardParams,
  reconcileDispatchPage,
} from '../domain/pagination'

type DispatchSearchParams = { servicePage?: string | string[]; q?: string | string[]; status?: string | string[]; page?: string | string[] }

export async function DispatchBoardPage({ searchParams }: { searchParams?: Promise<DispatchSearchParams> } = {}) {
  const rawParams = searchParams ? await searchParams : {}
  const search = parseQueueSearch(rawParams.q)
  const query = search.query
  const selection = parseDispatchBoardParams(rawParams)
  if (search.issue) selection.issues.push(search.issue)
  const response = await keystoneClient(dispatchBoardQuery, {
    where: { AND: [dispatchRequestWhere(selection.status), ...(query ? [{ requestNumber: { contains: query, mode: 'insensitive' } }] : [])] },
    take: DISPATCH_PAGE_SIZE,
    skip: selection.skip,
  })

  const data = response.success ? response.data : undefined
  const items = Array.isArray(data?.rideRequests) ? data.rideRequests : []
  const total = data?.rideRequestsCount
  const hasScope = response.success && data?.dispatchQueueScope === true
  const loaded = response.success
    && hasScope
    && Array.isArray(data?.rideRequests)
    && Number.isSafeInteger(total)
    && total >= 0
  const pageState = loaded ? reconcileDispatchPage(selection.page, total, items.length) : undefined
  const accessDenied = response.success
    ? !hasScope
    : /Access denied:/i.test(response.error)
  const loadError = !loaded
    ? accessDenied
      ? 'Access to dispatch requests, scoped count, or candidate records was denied.'
      : response.success
        ? 'The dispatch source returned an incomplete page or scoped count.'
        : 'Dispatch requests, scoped count, or candidate records could not be loaded.'
    : undefined
  const pageError = pageState?.staleReason === 'page_out_of_range'
    ? 'This dispatch page no longer exists for the current scoped queue.'
    : pageState?.staleReason === 'count_mismatch'
      ? 'The dispatch page changed while loading; reload before taking action.'
      : undefined
  const boardError = loadError || pageError
  const actionsEnabled = loaded && !pageState?.staleReason && selection.issues.length === 0

  const actorId = data?.authenticatedItem?.id || ''
  // Driver supply beside the demand queue. A role without driver access simply sees no rail.
  const supplyResponse = await keystoneClient(`query DispatchSupply { driverProfiles(orderBy: { publicName: asc }, take: 100) { id publicName dispatchStatus } }`)
  const drivers: Array<{ id: string; publicName: string; dispatchStatus: string }> = supplyResponse.success && Array.isArray(supplyResponse.data?.driverProfiles) ? supplyResponse.data.driverProfiles : []
  const supply = (['available', 'offered', 'assigned', 'on_trip', 'offline'] as const).map(state => ({ state, count: drivers.filter(driver => driver.dispatchStatus === state).length }))
  const available = drivers.filter(driver => driver.dispatchStatus === 'available')
  const createdTimes: string[] = (items as Array<{ createdAt?: string | null }>).map(item => item.createdAt ?? '').filter(Boolean)
  const oldest = createdTimes.length ? createdTimes.reduce((first, value) => (value < first ? value : first)) : null
  const servicePage = typeof rawParams.servicePage === 'string' && /^[1-9]\d{0,8}$/.test(rawParams.servicePage)
    ? Number(rawParams.servicePage) : 1
  const phone = loaded ? await phoneBookingServices(servicePage, keystoneClient) : null
  const serviceHref = (number: number) => queueSearchHref(dispatchPageHref(selection.page, selection.status), query) + '&servicePage=' + number
  return <OperationsBoard
    title="Dispatch"
    clocks={loaded}
    actions={<NewRideSheet key={servicePage} services={phone?.services ?? []} />}
    meta={loaded ? <span className="tabular-nums">{total} {['cancelled', 'expired'].includes(selection.status) ? selection.status : 'waiting'}</span> : null}
    searchLabel="Request number"
    items={items}
    selectedStatus={selection.status}
    queryParams={{ q: query, page: String(selection.page) }}
    error={boardError}
    columns={[{ key: 'all', label: 'Open' }, { key: 'requested', label: 'Requested' }, { key: 'matching', label: 'Matching' }, { key: 'cancelled', label: 'Cancelled' }, { key: 'expired', label: 'Expired' }]}
    empty="No rides waiting for a driver"
    before={<>
      {loaded && !phone && <p role="alert">Could not load phone booking services. Refresh to try again.</p>}
      {loaded && (servicePage > 1 || phone?.hasMore || phone?.services.length === 0) && (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          {phone?.services.length === 0 && <span>No bookable services on this page.</span>}
          {servicePage > 1 && <a className="underline" href={serviceHref(servicePage - 1)}>Previous services</a>}
          {phone?.hasMore && <a className="underline" href={serviceHref(servicePage + 1)}>Next services</a>}
        </div>
      )}
      {supplyResponse.success ? (
        <section aria-label="Driver supply" className="grid gap-x-6 gap-y-3 border-y border-border py-3 md:grid-cols-[auto_minmax(0,1fr)] md:items-center">
          <dl className="grid grid-cols-3 gap-x-5 gap-y-2 sm:grid-cols-6">
            <div><dt className="text-xs text-muted-foreground">Waiting</dt><dd className="rf-figures text-xl font-semibold">{loaded ? total : '—'}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Oldest</dt><dd className="rf-figures text-xl font-semibold">{oldest ? waitedFor(oldest) : '—'}</dd></div>
            {supply.slice(0, 4).map(entry => <div key={entry.state}><dt className="text-xs text-muted-foreground">{statusLabel(entry.state)}</dt><dd className={`rf-figures text-xl font-semibold ${entry.count ? '' : 'text-muted-foreground/60'}`}>{entry.count}</dd></div>)}
          </dl>
          <p className="min-w-0 text-sm text-muted-foreground md:text-right">
            {available.length ? <>Available now: <span className="font-medium text-foreground">{available.slice(0, 6).map(driver => driver.publicName).join(', ')}{available.length > 6 ? ` +${available.length - 6}` : ''}</span></> : 'No driver is available right now'}
          </p>
        </section>
      ) : null}
      <QueueIssues issues={selection.issues} href={queueSearchHref(dispatchPageHref(selection.page, selection.status), query)} />
      <CommandRecovery actorId={actorId} />
    </>}
    after={loaded && pageState ? <QueuePagination label="Dispatch pagination" noun={selection.status === 'all' ? 'open requests' : `${selection.status} requests`} page={selection.page} total={total} pageCount={pageState.pageCount} maxPage={DISPATCH_MAX_PAGE} firstItem={pageState.firstItem} lastItem={pageState.lastItem} staleReason={pageState.staleReason} exceedsPageLimit={pageState.exceedsPageLimit} hrefFor={page => queueSearchHref(dispatchPageHref(page, selection.status), query)} /> : null}
    render={item => <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] md:gap-6">
      <div className="min-w-0 space-y-2">
        <StatusTitle tone={statusTone(item.status)} status={statusLabel(item.status)} pulse={item.status === 'matching'} className="font-mono text-sm font-semibold">{item.requestNumber}</StatusTitle>
        <RouteLine pickup={item.pickupLabel} dropoff={item.dropoffLabel} />
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1"><Users className="size-3.5" aria-hidden="true" />{item.passengerCount || 1}</span>
          <span className="inline-flex items-center gap-1"><Clock className="size-3.5" aria-hidden="true" />{item.requestedFor ? formatWhen(item.requestedFor) : 'Now'}</span>
          {item.createdAt ? <span className="rf-figures">waiting {waitedFor(item.createdAt)}</span> : null}
          {liveOffers(item.matchOffers) ? <span className="tabular-nums">{liveOffers(item.matchOffers)} live {liveOffers(item.matchOffers) === 1 ? 'offer' : 'offers'}</span> : null}
        </p>
      </div>
      <DispatchOfferControl request={item} actorId={actorId} actionsEnabled={actionsEnabled && operationsEnabled(item.fleetOperationsMode ?? item.fleet?.operationsMode)} operationsOff={!operationsEnabled(item.fleetOperationsMode ?? item.fleet?.operationsMode)} />
    </div>}
  />
}

/** Offers still holding a driver: accepted, or offered and not yet run out. */
function liveOffers(offers: Array<{ status?: string | null; expiresAt?: string | null }>) {
  return offers.filter(offer => offer.status === 'accepted' || (offer.expiresAt ? new Date(offer.expiresAt).getTime() > Date.now() : false)).length
}

/** Minutes (or hours) since a request was made, read at render time. */
function waitedFor(iso: string) {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000))
  if (!Number.isFinite(minutes)) return '—'
  return minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`
}

export default DispatchBoardPage
