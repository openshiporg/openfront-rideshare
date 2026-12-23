import type { keystoneClient } from '@/features/dashboard/lib/keystoneClient'

const PAGE_SIZE = 20
const scopedServices = `query PhoneBookingServices($skip: Int!, $take: Int!) {
  dispatchQueueScope
  rideServices(where: { status: { equals: "active" } }, orderBy: [{ name: asc }, { id: asc }], skip: $skip, take: $take) { id }
}`

type Option = { id: string; name: string; fleetName: string; passengerCapacity: number; wheelchairAccessible: boolean }
type Projection = {
  id: string; title: string; fleet: { name: string }; readiness: { bookingEnabled: boolean }
  passengerCapacity: number; wheelchairAccessible: boolean; startingFareMinor: number | null
}

// Only the session-scoped list supplies IDs. Public details are availability hints,
// never authority: createOperatorRide rechecks the service's actual fleet on submit.
export async function phoneBookingServices(page: number, read: typeof keystoneClient) {
  if (!Number.isSafeInteger(page) || page < 1 || (page - 1) * PAGE_SIZE > 2_147_483_647) return null
  const scoped = await read<{ dispatchQueueScope: boolean; rideServices: { id: string }[] }>(
    scopedServices, { skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE + 1 },
  )
  if (!scoped.success || scoped.data?.dispatchQueueScope !== true) return null
  const rows = scoped.data.rideServices
  if (!Array.isArray(rows) || rows.length > PAGE_SIZE + 1) return null
  const ids = rows.map(row => row?.id)
  if (ids.some(id => typeof id !== 'string' || !id.trim() || id.length > 200) || new Set(ids).size !== ids.length) return null

  const services: Option[] = []
  const batch = ids.slice(0, PAGE_SIZE)
  if (!batch.length) return { services, hasMore: false }

  // One bounded request. Only numeric positions enter the document, never IDs.
  const variables = Object.fromEntries(batch.map((id, i) => [`id${i}`, id]))
  const declarations = batch.map((_, i) => `$id${i}: ID!`)
  const fields = batch.map((_, i) => `s${i}: marketplaceRideshareService(id: $id${i}) {
    id title fleet { name } readiness { bookingEnabled } passengerCapacity wheelchairAccessible startingFareMinor
  }`)
  // A dispatcher may lose just one fleet between reads. An aggregate capability
  // cannot authorize the whole batch. Re-intersect with current list access.
  const currentIds = batch.map((_, i) => `$id${i}`).join(', ')
  const details = await read<{ dispatchQueueScope: boolean; rideServices: { id: string }[] } & Record<`s${number}`, Projection | null>>(
    `query PhoneBookingDetails(${declarations.join(', ')}) {
      dispatchQueueScope
      rideServices(where: { id: { in: [${currentIds}] }, status: { equals: "active" } }, take: ${PAGE_SIZE}) { id }
      ${fields.join(' ')}
    }`, variables,
  )
  if (!details.success || details.data?.dispatchQueueScope !== true) return null
  const current = details.data.rideServices
  if (!Array.isArray(current) || current.length > batch.length || current.some(row => !batch.includes(row?.id))) return null
  const allowed = new Set(current.map(row => row.id))
  if (allowed.size !== current.length) return null
  for (const [i, id] of batch.entries()) {
    if (!allowed.has(id)) continue
    const item = details.data[`s${i}`]
    if (item === null) continue // Not publicly available (e.g. a paused fleet).
    if (!item || item.id !== id || typeof item.readiness?.bookingEnabled !== 'boolean') return null
    if (!item.readiness.bookingEnabled || item.startingFareMinor === null) continue
    if (!Number.isSafeInteger(item.startingFareMinor) || item.startingFareMinor < 0 ||
      typeof item.title !== 'string' || !item.title.trim() || typeof item.fleet?.name !== 'string' || !item.fleet.name.trim() ||
      !Number.isSafeInteger(item.passengerCapacity) || item.passengerCapacity < 1 || item.passengerCapacity > 50 ||
      typeof item.wheelchairAccessible !== 'boolean') return null
    services.push({ id, name: item.title, fleetName: item.fleet.name, passengerCapacity: item.passengerCapacity, wheelchairAccessible: item.wheelchairAccessible })
  }
  return { services, hasMore: ids.length > PAGE_SIZE }
}
