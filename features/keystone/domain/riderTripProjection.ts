import { projectPublishedReviews } from './publicTripProjection'
import { projectFleetBrand } from './fleetBrand'

/** The rider's own map points, as chosen when booking (rounded to about 10 m). */
function mapPoint(value: unknown) {
  if (!Array.isArray(value) || value.length !== 2) return null
  const [lon, lat] = value.map(Number)
  return Number.isFinite(lon) && Number.isFinite(lat) && Math.abs(lon) <= 180 && Math.abs(lat) <= 90 ? [lon, lat] : null
}

const DRIVER_VISIBLE = ['driver_assigned', 'driver_en_route', 'driver_arrived', 'in_progress']
const DRIVER_LOCATION_FRESH_MS = 10 * 60_000
/**
 * Where the rider's driver last reported being, for the rider's own map. Only while the driver is assigned to
 * this trip and only a recent report; the stored point is already rounded to about 100 m. A ride booked for
 * later shows nothing until the driver sets off or the pickup time is within half an hour.
 */
export function riderDriverLocation(tripStatus: unknown, driver: { lastLocationLng?: number | null; lastLocationLat?: number | null; lastLocationAt?: Date | string | null } | null | undefined, scheduledFor?: Date | string | null, now = Date.now()) {
  if (typeof tripStatus !== 'string' || !DRIVER_VISIBLE.includes(tripStatus) || !driver?.lastLocationAt) return null
  if (tripStatus === 'driver_assigned' && scheduledFor && new Date(scheduledFor).getTime() > now + 30 * 60_000) return null
  const point = mapPoint([driver.lastLocationLng, driver.lastLocationLat])
  const at = new Date(driver.lastLocationAt)
  if (!point || driver.lastLocationLng == null || driver.lastLocationLat == null || !Number.isFinite(at.getTime()) || now - at.getTime() > DRIVER_LOCATION_FRESH_MS || at.getTime() > now + 60_000) return null
  return { lng: point[0], lat: point[1], at }
}

export function projectRiderTrip(trip: any) {
  const snapshot = trip.bookingSnapshot && typeof trip.bookingSnapshot === 'object' ? trip.bookingSnapshot : {}
  const quote = snapshot.quote && typeof snapshot.quote === 'object' ? snapshot.quote : {}
  const route = quote.routeEvidence && typeof quote.routeEvidence === 'object' ? quote.routeEvidence : {}
  const service = snapshot.service && typeof snapshot.service === 'object' ? snapshot.service : {}
  const vehicle = snapshot.vehicle && typeof snapshot.vehicle === 'object' ? snapshot.vehicle : {}
  const fare = (value: any) => ({
    currencyCode: value.currencyCode || null, totalMinor: value.totalMinor ?? null,
    baseFareMinor: value.baseFareMinor ?? null, distanceMinor: value.distanceMinor ?? null,
    durationMinor: value.durationMinor ?? null, bookingFeeMinor: value.bookingFeeMinor ?? null,
    cancellationFeeMinor: value.cancellationFeeMinor ?? null, noShowFeeMinor: value.noShowFeeMinor ?? null,
    routeEvidence: { provider: route.provider || 'unavailable', authoritative: route.authoritative === true, disclosure: route.disclosure || 'Route evidence unavailable.', pickup: mapPoint(route.pickup), dropoff: mapPoint(route.dropoff) },
  })
  const events = Array.isArray(trip.events) ? trip.events : []
  return {
    id: trip.id, requestId: trip.requestId, confirmationCode: trip.confirmationCode, status: trip.status, scheduledFor: trip.scheduledFor,
    fleetBrand: projectFleetBrand(trip.fleet),
    acceptedAt: trip.acceptedAt, enRouteAt: trip.enRouteAt, arrivedAt: trip.arrivedAt, startedAt: trip.startedAt,
    completedAt: trip.completedAt, cancelledAt: trip.cancelledAt, pickupLabel: trip.pickupLabel, dropoffLabel: trip.dropoffLabel,
    bookingSnapshot: { quote: fare(quote), service: { name: service.name, category: service.category }, vehicle: { label: vehicle.label, make: vehicle.make, model: vehicle.model, color: vehicle.color, plateMasked: vehicle.plateMasked } },
    finalFareSnapshot: trip.finalFareSnapshot && typeof trip.finalFareSnapshot === 'object' ? fare(trip.finalFareSnapshot) : null,
    events: events.slice(0, 100).map((event: any) => ({ eventType: event.eventType, fromStatus: event.fromStatus, toStatus: event.toStatus, occurredAt: event.occurredAt })),
    historyTruncated: events.length > 100,
    payments: (trip.payments || []).map((payment: any) => ({ amountMinor: payment.amountMinor, currencyCode: payment.currencyCode, status: payment.status })),
    reviews: projectPublishedReviews(trip.reviews),
    cancellationFee: riderCancellationFee(trip),
  }
}

/** The fee the rider owes for cancelling, and whether a charge for it exists. Null when the rider owes none. */
function riderCancellationFee(trip: any) {
  const cancellation = Array.isArray(trip.cancellations) ? trip.cancellations[0] : null
  const amountMinor = Number(cancellation?.feeMinor || 0)
  if (!cancellation || !(amountMinor > 0)) return null
  const fees = (trip.payments || []).filter((row: any) => row.purpose === 'cancellation_fee')
  const charged = fees.some((row: any) => ['authorized', 'captured', 'partially_refunded', 'refunded'].includes(row.status))
  return { amountMinor, currencyCode: cancellation.currencyCode || null, charged, pending: !charged && fees.some((row: any) => row.status === 'pending') }
}
