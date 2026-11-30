import { list } from '@keystone-6/core'
import { denyAll } from '@keystone-6/core/access'
import { integer, json, relationship, select, text, timestamp } from '@keystone-6/core/fields'
import { lockedOperationalAccess, relationFilter } from '../access'
import { trackingFields } from './trackingFields'
import { fleetOperationsMode, labels } from './labels'

export const RideRequest = list({
  ui: { hideCreate: true, hideDelete: true, labelField: 'requestNumber', searchFields: ['requestNumber', 'pickupLabel', 'dropoffLabel'] },
  access: lockedOperationalAccess,
  fields: {
    fleet: relationship({ ...relationFilter('Fleet'), ref: 'Fleet.rides', access: { create: () => false, update: () => false } }), rider: relationship({ ...relationFilter('User'), ref: 'User.requestedRides', access: { create: () => false, update: () => false } }), quote: relationship({ ...relationFilter('RideQuote'), ref: 'RideQuote.request', access: { create: () => false, update: () => false } }),
    fleetOperationsMode: fleetOperationsMode(),
    requestNumber: text({ isIndexed: 'unique', validation: { isRequired: true } }), status: select({ options: ['requested', 'matching', 'matched', 'cancelled', 'expired'].map(value => ({ label: value, value })), defaultValue: 'requested' }),
    requestedFor: timestamp(), passengerCount: integer({ defaultValue: 1, validation: { min: 1, max: 50 } }), accessibilityNeeds: json({ defaultValue: {} }), riderNotes: text({ ui: { displayMode: 'textarea' } }),
    pickupLabel: text(), dropoffLabel: text(), preciseRouteEncryptedRef: text({ isFilterable: false, isOrderable: false, access: { read: denyAll } }),
    quoteSnapshot: json({ defaultValue: {} }), guestProofHash: text({ isFilterable: false, isOrderable: false, access: { read: denyAll } }), guestProofExpiresAt: timestamp(),
    matchOffers: relationship({ ...relationFilter('MatchOffer'), ref: 'MatchOffer.request', many: true, access: { create: () => false, update: () => false } }), trip: relationship({ ...relationFilter('Trip'), ref: 'Trip.request', access: { create: () => false, update: () => false } }),
    ...trackingFields,
  },
})

export const MatchOffer = list({
  ui: { hideCreate: true, hideDelete: true, labelField: 'label', searchFields: [] },
  access: lockedOperationalAccess,
  fields: {
    label: labels.matchOffer,
    request: relationship({ ...relationFilter('RideRequest'), ref: 'RideRequest.matchOffers', access: { create: () => false, update: () => false } }), driver: relationship({ ...relationFilter('DriverProfile'), ref: 'DriverProfile.matchOffers', access: { create: () => false, update: () => false } }), vehicle: relationship({ ...relationFilter('Vehicle'), ref: 'Vehicle', access: { create: () => false, update: () => false } }),
    status: select({ options: ['offered', 'accepted', 'declined', 'expired', 'withdrawn'].map(value => ({ label: value, value })), defaultValue: 'offered' }),
    offeredAt: timestamp({ defaultValue: { kind: 'now' } }), reservationStartAt: timestamp({ validation: { isRequired: true }, defaultValue: { kind: 'now' }, isFilterable: false, isOrderable: false, access: { read: denyAll, create: () => false, update: () => false } }), reservationReleasedAt: timestamp({ isFilterable: false, isOrderable: false, access: { read: denyAll, create: () => false, update: () => false } }), expiresAt: timestamp({ validation: { isRequired: true } }), respondedAt: timestamp(), declineReason: text(),
    idempotencyKey: text({ isIndexed: 'unique', isFilterable: false, isOrderable: false, access: { read: denyAll } }), eligibilitySnapshot: json({ defaultValue: {} }),
    acceptedTrip: relationship({ ...relationFilter('Trip'), ref: 'Trip.acceptedOffer', access: { create: () => false, update: () => false } }),
    ...trackingFields,
  },
})

export const Trip = list({
  ui: { hideCreate: true, hideDelete: true, labelField: 'confirmationCode', searchFields: ['confirmationCode', 'pickupLabel', 'dropoffLabel'] },
  access: lockedOperationalAccess,
  fields: {
    fleet: relationship({ ...relationFilter('Fleet'), ref: 'Fleet.trips', access: { create: () => false, update: () => false } }), request: relationship({ ...relationFilter('RideRequest'), ref: 'RideRequest.trip', db: { foreignKey: { map: 'request' } }, access: { create: () => false, update: () => false } }), acceptedOffer: relationship({ ...relationFilter('MatchOffer'), ref: 'MatchOffer.acceptedTrip', db: { foreignKey: { map: 'acceptedOffer' } }, access: { create: () => false, update: () => false } }), rider: relationship({ ...relationFilter('User'), ref: 'User.trips', access: { create: () => false, update: () => false } }), driver: relationship({ ...relationFilter('DriverProfile'), ref: 'DriverProfile.trips', access: { create: () => false, update: () => false } }), vehicle: relationship({ ...relationFilter('Vehicle'), ref: 'Vehicle.trips', access: { create: () => false, update: () => false } }),
    fleetOperationsMode: fleetOperationsMode(),
    confirmationCode: text({ isIndexed: 'unique', validation: { isRequired: true } }), status: select({ options: ['driver_assigned', 'driver_en_route', 'driver_arrived', 'in_progress', 'completed', 'cancelled', 'no_show'].map(value => ({ label: value, value })), defaultValue: 'driver_assigned' }),
    scheduledFor: timestamp(), acceptedAt: timestamp(), enRouteAt: timestamp(), arrivedAt: timestamp(), startedAt: timestamp(), completedAt: timestamp(), cancelledAt: timestamp(),
    pickupLabel: text(), dropoffLabel: text(), bookingSnapshot: json({ defaultValue: {} }), finalFareSnapshot: json(),
    managementTokenHash: text({ isFilterable: false, isOrderable: false, access: { read: denyAll } }), managementTokenExpiresAt: timestamp(), managementTokenRevokedAt: timestamp(),
    events: relationship({ ...relationFilter('TripEvent'), ref: 'TripEvent.trip', many: true, access: { create: () => false, update: () => false } }), locationEvents: relationship({ ...relationFilter('LocationEvent'), ref: 'LocationEvent.trip', many: true, access: { create: () => false, update: () => false } }), cancellations: relationship({ ...relationFilter('Cancellation'), ref: 'Cancellation.trip', many: true, access: { create: () => false, update: () => false } }),
    payments: relationship({ ...relationFilter('Payment'), ref: 'Payment.trip', many: true, access: { create: () => false, update: () => false } }), ledgerEntries: relationship({ ...relationFilter('LedgerEntry'), ref: 'LedgerEntry.trip', many: true, access: { create: () => false, update: () => false } }), incidents: relationship({ ...relationFilter('SafetyIncident'), ref: 'SafetyIncident.trip', many: true, access: { create: () => false, update: () => false } }),
    supportCases: relationship({ ...relationFilter('SupportCase'), ref: 'SupportCase.trip', many: true, access: { create: () => false, update: () => false } }), conversation: relationship({ ...relationFilter('Conversation'), ref: 'Conversation.trip', access: { create: () => false, update: () => false } }), reviews: relationship({ ...relationFilter('Review'), ref: 'Review.trip', many: true, access: { create: () => false, update: () => false } }),
    ...trackingFields,
  },
})

export const TripEvent = list({
  ui: { hideCreate: true, hideDelete: true, labelField: 'eventType', searchFields: ['eventType', 'toStatus'] },
  access: lockedOperationalAccess,
  fields: {
    trip: relationship({ ...relationFilter('Trip'), ref: 'Trip.events', access: { create: () => false, update: () => false } }), eventType: text({ validation: { isRequired: true } }), fromStatus: text(), toStatus: text(), actorType: select({ options: ['rider', 'driver', 'operator', 'provider', 'system'].map(value => ({ label: value, value })) }),
    actorUser: relationship({ ...relationFilter('User'), ref: 'User', access: { create: () => false, update: () => false } }), idempotencyKey: text({ isIndexed: 'unique', validation: { isRequired: true } }), occurredAt: timestamp({ defaultValue: { kind: 'now' } }), metadata: json({ defaultValue: {} }),
    ...trackingFields,
  },
})

export const LocationEvent = list({
  ui: { hideCreate: true, hideDelete: true, labelField: 'label', searchFields: [] },
  access: { ...lockedOperationalAccess, filter: { ...lockedOperationalAccess.filter, query: async args => {
    const scope = await lockedOperationalAccess.filter.query(args)
    return scope === false ? false : { AND: [...(scope === true ? [] : [scope]), { expiresAt: { gt: new Date().toISOString() } }] }
  } } },
  fields: {
    label: labels.locationEvent,
    trip: relationship({ ...relationFilter('Trip'), ref: 'Trip.locationEvents', access: { create: () => false, update: () => false } }), actorType: select({ options: ['driver', 'rider', 'operator', 'provider'].map(value => ({ label: value, value })) }),
    recordedAt: timestamp({ validation: { isRequired: true } }), coarseGeohash: text(), encryptedCoordinateRef: text({ isFilterable: false, isOrderable: false, access: { read: denyAll } }), accuracyMeters: integer(), providerEvidence: json({ defaultValue: {}, isFilterable: false, isOrderable: false, access: { read: denyAll } }), expiresAt: timestamp(),
    ...trackingFields,
  },
})

export const Cancellation = list({
  ui: { hideCreate: true, hideDelete: true, labelField: 'label', searchFields: ['reasonCode'] },
  access: lockedOperationalAccess,
  fields: {
    label: labels.cancellation,
    trip: relationship({ ...relationFilter('Trip'), ref: 'Trip.cancellations', access: { create: () => false, update: () => false } }), actorType: select({ options: ['rider', 'driver', 'operator', 'system'].map(value => ({ label: value, value })) }), reasonCode: text(), reason: text(),
    policySnapshot: json({ defaultValue: {} }), feeMinor: integer({ defaultValue: 0 }), currencyCode: text(), refundRequired: select({ options: ['no', 'partial', 'full', 'manual_review'].map(value => ({ label: value, value })), defaultValue: 'no' }),
    ...trackingFields,
  },
})
