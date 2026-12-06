import test from 'node:test'
import assert from 'node:assert/strict'
import { riderDriverLocation } from '../features/keystone/domain/riderTripProjection'

const now = Date.parse('2026-12-06T12:00:00Z')
const driver = (minutesAgo: number) => ({ lastLocationLng: -118.314, lastLocationLat: 33.792, lastLocationAt: new Date(now - minutesAgo * 60_000) })

test('the rider sees the driver only while the driver is assigned to the trip', () => {
  for (const status of ['driver_assigned', 'driver_en_route', 'driver_arrived', 'in_progress']) assert.deepEqual(riderDriverLocation(status, driver(1), null, now), { lng: -118.314, lat: 33.792, at: new Date(now - 60_000) })
  for (const status of ['completed', 'cancelled', 'no_show', null, undefined]) assert.equal(riderDriverLocation(status, driver(1), null, now), null)
})

test('an old, missing or invalid driver position is not shown', () => {
  assert.equal(riderDriverLocation('driver_en_route', driver(11), null, now), null)
  assert.equal(riderDriverLocation('driver_en_route', null, null, now), null)
  assert.equal(riderDriverLocation('driver_en_route', { lastLocationLng: null, lastLocationLat: null, lastLocationAt: new Date(now) }, null, now), null)
  assert.equal(riderDriverLocation('driver_en_route', { lastLocationLng: 500, lastLocationLat: 33, lastLocationAt: new Date(now) }, null, now), null)
  assert.equal(riderDriverLocation('driver_en_route', { ...driver(0), lastLocationAt: new Date(now + 10 * 60_000) }, null, now), null)
})

test('a ride booked for later hides the driver until they set off or pickup is near', () => {
  const later = new Date(now + 3 * 3_600_000), soon = new Date(now + 20 * 60_000)
  assert.equal(riderDriverLocation('driver_assigned', driver(1), later, now), null)
  assert.ok(riderDriverLocation('driver_assigned', driver(1), soon, now))
  assert.ok(riderDriverLocation('driver_en_route', driver(1), later, now))
})
