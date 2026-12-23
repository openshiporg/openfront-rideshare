import assert from 'node:assert/strict'
import test from 'node:test'
import type { KeystoneResponse } from '../features/dashboard/lib/keystoneClient'
import { phoneBookingServices } from '../features/platform/dispatch/domain/phoneBookingServices'

type Read = Parameters<typeof phoneBookingServices>[1]
const option = {
  id: 'local', title: 'Standard', fleet: { name: 'North' }, readiness: { bookingEnabled: true },
  passengerCapacity: 4, wheelchairAccessible: false, startingFareMinor: 0,
}

function responses(...pages: unknown[]) {
  const calls: { query: string; variables: Record<string, unknown> }[] = []
  const read: Read = async <T>(query: string, variables: Record<string, unknown> = {}): Promise<KeystoneResponse<T>> => {
    calls.push({ query, variables })
    const data = pages.shift()
    if (!data) return { success: false, error: 'Read failed' }
    return { success: true, data: data as T }
  }
  return { read, calls }
}

const scope = (...ids: string[]) => ({ dispatchQueueScope: true, rideServices: ids.map(id => ({ id })) })

test('phone booking intersects scoped IDs with available exact-ID details, including zero minimum', async () => {
  const { read, calls } = responses(scope('local', 'paused', 'off', 'no-fare'), {
    ...scope('local', 'paused', 'off', 'no-fare'), s0: option, s1: null,
    s2: { ...option, id: 'off', readiness: { bookingEnabled: false } },
    s3: { ...option, id: 'no-fare', startingFareMinor: null },
  })
  assert.deepEqual(await phoneBookingServices(1, read), {
    services: [{ id: 'local', name: 'Standard', fleetName: 'North', passengerCapacity: 4, wheelchairAccessible: false }],
    hasMore: false,
  })
  assert.equal(calls.length, 2)
  assert.doesNotMatch(calls[0].query, /fleet/i)
  assert.match(calls[0].query, /status:.*"active"/)
  assert.deepEqual(Object.values(calls[1].variables), ['local', 'paused', 'off', 'no-fare'])
})

test('empty, denied and incomplete phone service reads are distinct; never show a partial list', async () => {
  assert.deepEqual(await phoneBookingServices(1, responses(scope()).read), { services: [], hasMore: false })
  for (const first of [null, { dispatchQueueScope: false, rideServices: [] }, scope('a', 'a')]) {
    const { read, calls } = responses(first)
    assert.equal(await phoneBookingServices(1, read), null)
    assert.equal(calls.length, 1)
  }
  for (const second of [null, { dispatchQueueScope: false, s0: option, s1: null },
    { ...scope('local', 'second'), s0: option }, { ...scope('local', 'second'), s0: option, s1: { ...option, id: 'foreign' } },
    { ...scope('foreign'), s0: option, s1: null }, { ...scope('local', 'local'), s0: option, s1: null }]) {
    assert.equal(await phoneBookingServices(1, responses(scope('local', 'second'), second).read), null)
  }
})

test('a retained dispatcher role elsewhere does not keep a revoked service selectable', async () => {
  const { read, calls } = responses(scope('local', 'second'), {
    ...scope('second'), s0: option, s1: { ...option, id: 'second' },
  })
  const result = await phoneBookingServices(1, read)
  assert.deepEqual(result?.services.map(service => service.id), ['second'])
  assert.match(calls[1].query, /rideServices\(where:.*id:.*in:/)
})

test('stable service paging beyond 50; lookahead never enters the details batch', async () => {
  const ids = Array.from({ length: 21 }, (_, i) => 'service-' + (60 + i))
  const details = Object.fromEntries(ids.slice(0, 20).map((_, i) => ['s' + i, null]))
  const { read, calls } = responses(scope(...ids), { ...details, ...scope(...ids.slice(0, 20)) })
  assert.deepEqual(await phoneBookingServices(4, read), { services: [], hasMore: true })
  assert.match(calls[0].query, /name: asc.*id: asc/)
  assert.deepEqual(calls[0].variables, { skip: 60, take: 21 })
  assert.deepEqual(Object.values(calls[1].variables), ids.slice(0, 20))
})
