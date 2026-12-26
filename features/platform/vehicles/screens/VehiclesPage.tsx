import { Plate } from '@/features/platform/components/Plate'
import Link from 'next/link'
import { CarFront, Users } from 'lucide-react'
import { keystoneClient } from '@/features/dashboard/lib/keystoneClient'
import { PageBreadcrumbs } from '@/features/dashboard/components/PageBreadcrumbs'
import { PillLink, PillTrack } from '@/features/platform/components/PillTabs'
import { PlatformEmpty, PlatformHeader } from '@/features/platform/components/PlatformPage'
import { QueueIssues, QueuePagination } from '@/features/platform/components/QueuePagination'
import { StatusTitle } from '@/features/platform/components/StatusTitle'
import { AddDocumentSheet, DocumentReviewTrack, VehicleReviewTrack } from '@/features/platform/drivers/components/DriverSetupActions'
import { AddFleetVehicleSheet } from '../components/VehicleActions'

const STATUSES = [{ key: 'all', label: 'All' }, { key: 'pending_review', label: 'In review' }, { key: 'active', label: 'Active' }, { key: 'maintenance', label: 'Maintenance' }, { key: 'suspended', label: 'Suspended' }, { key: 'retired', label: 'Retired' }]
const REQUIRED = ['vehicle_registration', 'inspection']
const TONE: Record<string, 'amber' | 'green' | 'orange' | 'red' | 'zinc'> = { pending_review: 'amber', active: 'green', maintenance: 'orange', suspended: 'red', retired: 'zinc' }

const PAGE_SIZE = 100
const MAX_PAGE = 10_000
const VEHICLES_QUERY = `query FleetVehicles($where: VehicleWhereInput!, $take: Int!, $skip: Int!) {
  vehiclesCount(where: $where)
  vehicles(where: $where, orderBy: [{ label: asc }, { id: asc }], take: $take, skip: $skip) {
    id label make model year color plateMasked capacity wheelchairAccessible status fleet { id name }
    drivers(take: 10) { id publicName status }
    documents(take: 25) { id kind status expiresAt }
  }
  fleets(orderBy: { name: asc }, take: 25) { id name }
  driverProfiles(where: { status: { notIn: ["offboarded", "ineligible"] } }, orderBy: [{ publicName: asc }], take: 200) { id publicName fleet { id } }
}`

export async function VehiclesPage({ searchParams }: { searchParams?: Promise<{ status?: string | string[]; page?: string | string[] }> } = {}) {
  const params = searchParams ? await searchParams : {}
  const status = typeof params.status === 'string' && STATUSES.some(item => item.key === params.status) ? params.status : 'all'
  const requested = typeof params.page === 'string' && /^\d+$/.test(params.page) ? Number(params.page) : NaN
  const validPage = Number.isSafeInteger(requested) && requested >= 1 && requested <= MAX_PAGE
  const page = validPage ? requested : 1
  const issues = params.page !== undefined && !validPage ? [`Use a page from 1 to ${MAX_PAGE}. Showing page 1.`] : []
  const hrefFor = (next: number) => `?status=${status}&page=${next}`
  const skip = (page - 1) * PAGE_SIZE
  const response = await keystoneClient(VEHICLES_QUERY, {
    where: status === 'all' ? {} : { status: { equals: status } }, take: PAGE_SIZE, skip,
  })
  const data = response.success ? response.data : undefined
  const vehicles: any[] = Array.isArray(data?.vehicles) ? data.vehicles : []
  const total = data?.vehiclesCount
  const loaded = Array.isArray(data?.vehicles) && Number.isSafeInteger(total) && total >= 0
    && vehicles.every(vehicle => Array.isArray(vehicle?.drivers) && Array.isArray(vehicle?.documents))
  const pageCount = loaded ? Math.max(1, Math.ceil(total / PAGE_SIZE)) : 1
  const expected = loaded ? Math.min(PAGE_SIZE, Math.max(0, total - skip)) : 0
  const staleReason = vehicles.length !== expected ? 'count_mismatch' : page > pageCount ? 'page_out_of_range' : null
  const fleets = response.success && Array.isArray(response.data?.fleets) ? response.data.fleets : []
  const drivers = response.success && Array.isArray(response.data?.driverProfiles) ? response.data.driverProfiles.map((driver: any) => ({ id: driver.id, publicName: driver.publicName, fleetId: driver.fleet?.id })) : []
  return <>
    <PageBreadcrumbs items={[{ type: 'link', label: 'Dashboard', href: '' }, { type: 'page', label: 'Platform' }, { type: 'page', label: 'Vehicles' }]} />
    <div className="mx-auto w-full max-w-6xl space-y-5 p-4 md:p-6">
      <PlatformHeader title="Vehicles" meta={loaded && !staleReason ? <span className="tabular-nums">{total} {total === 1 ? 'vehicle' : 'vehicles'}</span> : null} actions={<AddFleetVehicleSheet fleets={fleets} drivers={drivers} />} />
      <QueueIssues issues={issues} href={hrefFor(page)} />
      <PillTrack label="Vehicle status">{STATUSES.map(item => <PillLink key={item.key} href={`?status=${item.key}`} active={status === item.key}>{item.label}</PillLink>)}</PillTrack>
      {!loaded ? <p role="alert" className="rounded-[6px] border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
        Could not load the vehicle list. <a className="underline" href={hrefFor(page)}>Retry</a>
      </p> : staleReason ? null : vehicles.length ? <ul className="divide-y overflow-hidden rounded-[6px] border bg-card">{vehicles.map(vehicle => {
          const missing = REQUIRED.filter(kind => !vehicle.documents.some((document: any) => document.kind === kind && document.status === 'accepted_evidence' && (!document.expiresAt || Date.parse(document.expiresAt) > Date.now())))
          return <li key={vehicle.id} className="grid gap-3 p-4 md:grid-cols-[minmax(0,1fr)_auto] md:items-center md:px-5">
            <div className="min-w-0 space-y-1">
              <StatusTitle tone={TONE[vehicle.status] || 'zinc'} status={STATUSES.find(item => item.key === vehicle.status)?.label || vehicle.status} className="font-semibold">{vehicle.label}</StatusTitle>
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1"><CarFront className="size-3.5" aria-hidden="true" />{[vehicle.year, vehicle.make, vehicle.model].filter(Boolean).join(' ') || 'No make or model'}</span>
                {vehicle.plateMasked && <Plate>{vehicle.plateMasked}</Plate>}
                <span>{vehicle.capacity} seats</span>
                {vehicle.wheelchairAccessible && <span>Wheelchair accessible</span>}
                {fleets.length > 1 && <span>{vehicle.fleet?.name}</span>}
                <span className="inline-flex items-center gap-1"><Users className="size-3.5" aria-hidden="true" />{vehicle.drivers.length ? vehicle.drivers.map((driver: any, index: number) => <span key={driver.id}>{index > 0 && ', '}<Link href={`/dashboard/platform/drivers/${driver.id}`} className="hover:underline">{driver.publicName}</Link></span>) : 'No driver'}</span>
              </p>
              {missing.length > 0 && <p className="text-xs font-medium text-amber-700 dark:text-amber-300">Needs {missing.map(kind => kind.replaceAll('_', ' ')).join(' and ')}</p>}
              {vehicle.documents.filter((document: any) => ['submitted', 'under_review'].includes(document.status)).map((document: any) => <div key={document.id} className="flex flex-wrap items-center gap-2 pt-1 text-xs"><span className="font-medium capitalize">{document.kind.replaceAll('_', ' ')} submitted</span><DocumentReviewTrack documentId={document.id} status={document.status} /></div>)}
            </div>
            <div className="flex flex-wrap items-center gap-2 md:justify-end">{missing.length > 0 && <AddDocumentSheet vehicleId={vehicle.id} kinds={REQUIRED} />}<VehicleReviewTrack vehicleId={vehicle.id} status={vehicle.status} /></div>
          </li>
        })}</ul> : <PlatformEmpty>{status === 'all' ? 'No vehicles yet' : 'No vehicles with this status'}</PlatformEmpty>}
      {loaded && <QueuePagination
        label="Vehicle pagination" noun="vehicles" page={page} total={total} pageCount={pageCount}
        maxPage={MAX_PAGE} firstItem={skip + 1} lastItem={skip + vehicles.length}
        staleReason={staleReason} exceedsPageLimit={pageCount > MAX_PAGE} hrefFor={hrefFor}
      />}
    </div>
  </>
}

export default VehiclesPage
