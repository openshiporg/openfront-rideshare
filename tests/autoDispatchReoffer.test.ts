import test from 'node:test'
import assert from 'node:assert/strict'
import { driversToSkip, offerKey } from '../features/keystone/mutations/autoDispatch'

const at = (iso: string) => new Date(iso)

test('a driver whose offer only ran out is asked again after a minute, up to 3 times', () => {
  const now = at('2026-11-30T18:30:00Z')
  const one = [{ driverId: 'maya', status: 'expired', expiresAt: at('2026-11-30T18:21:02Z') }]
  assert.equal(driversToSkip(one, now).skip.has('maya'), false)
  assert.equal(driversToSkip(one, at('2026-11-30T18:21:30Z')).skip.has('maya'), true)
  const three = [...one, ...one, ...one]
  assert.equal(driversToSkip(three, now).skip.has('maya'), true)
})

test('a driver who declined is never asked again for the same ride', () => {
  const offers = [{ driverId: 'maya', status: 'declined', expiresAt: at('2026-11-30T18:21:02Z') }]
  assert.equal(driversToSkip(offers, at('2026-11-30T19:00:00Z')).skip.has('maya'), true)
})

test('repeat offers get their own idempotency key; the first keeps the old one', () => {
  assert.equal(offerKey('r1', 'd1', 0), 'auto:r1:d1')
  assert.equal(offerKey('r1', 'd1', 1), 'auto:r1:d1:2')
})
