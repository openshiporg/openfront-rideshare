import { fleetBranding, saveFleetBranding } from './fleetBranding'
import { mergeSchemas } from '@graphql-tools/schema'
import type { GraphQLSchema } from 'graphql'
import { hasAnyFleetScope, humanSessionId } from '../access'
import redirectToInit from './redirectToInit'
import { dateTimeFieldResolvers } from '../domain/dateTimeFields'
import { riderSignupsOpen } from '../domain/riderAccounts'
import { marketplaceRideshareQuote, marketplaceRideshareServices, publicRideshareRequest, requestRide, resolveRideRequestIntent, marketplaceRideshareService, marketplaceRideshareServiceAreas, marketplaceRidesharePopularPlaces, marketplaceRideshareEstimates } from './marketplaceRideshare'
import { offerRideToDriver, publicRideshareTrip, respondToRideOffer, transitionTrip } from './rideLifecycle'
import { receiptAfterTransition } from '../lib/trip-receipt'
import { driverEarningsReport } from './driverEarnings'
import { createOperatorRide } from './operatorBooking'
import { cancelRide, cancelRideRequest, openSupportCase, recordTripLocation, reportSafetyIncident, sendTripMessage, submitTripReview, tripCancellationPreview, riderRequestCancellationPreview } from './tripOperations'
import { initiateTripPayment, requestTripRefund } from './finance'
import { confirmTripCardPayment, startTripCardPayment, tripCardPayment } from './cardPayments'
import { refreshRideshareClocks, runMaintenance } from './maintenance'
import { autoDispatchAfter, chargeAfterCancel, chargeAfterTransition, dispatchOnDriverRead, dispatchOnPoll } from './paymentTriggers'
import { confirmRiderCardSetup, removeRiderCard, retryTripCharge, riderSavedCard, startRiderCardSetup } from './savedCards'
import { reportDriverLocation } from './autoDispatch'
import { bootstrapRideshare, dismissRideshareOnboarding } from './onboarding'
import { myDriverWorkspace, myRideshareTrips } from './accountViews'
import { myRideshareRequests, riderRequestStatus } from './riderReceipts'
import { operatorTripHandoff } from './operatorHandoffs'
import { expireRideOffers, expireRequestFleetOffers } from './offerMaintenance'
import { riderTripHistory } from './riderTripHistory'
import { dispatchCandidatePage } from './dispatchCandidates'
import { addDriverTimeOff, addFleetMember, confirmManualPayment, confirmManualRefund, moderateReview, removeDriverTimeOff, updateFleetMember, updateSafetyIncident, updateSupportCase } from './fleetOperations'
import { addComplianceDocument, addFleetDriver, addFleetVehicle, assignVehicleDrivers, createFareRule, createFleet, createRideService, createServiceArea, reviewComplianceDocument, reviewDriver, reviewVehicle, setDriverAvailability, setDriverOnline } from './fleetSetup'

const graphql = String.raw

export const typeDefs = graphql`
    type MarketplaceFleet { logoIcon: String, logoColor: String, id: ID!, name: String!, publicDescription: String, heroImageUrl: String, publicCity: String, countryCode: String }
    type RideshareExtension { schema: String!, value: JSON! }
    type RideReadiness { bookingEnabled: Boolean!, mode: String!, reason: String! }
    type OfferMaintenanceResult { releasedCount: Int!, hasMore: Boolean! }
    type PublicServiceArea { id: ID!, name: String!, publicRegionLabel: String!, countryCode: String }
    type PublicServiceAreaPage { items: [PublicServiceArea!]!, nextCursor: ID }
    type MarketplaceRideshareService { nextCursor: String, areasTruncated: Boolean!, id: ID!, title: String!, description: String, photoUrl: String, category: String!, passengerCapacity: Int!, wheelchairAccessible: Boolean!, advanceBookingMinutes: Int!, publicRegionLabels: [String!]!, fleet: MarketplaceFleet!, startingFareMinor: Int, currencyCode: String!, extension: RideshareExtension!, readiness: RideReadiness! }
    type FareBreakdown { currencyCode: String!, baseFareMinor: Int!, distanceMinor: Int!, durationMinor: Int!, bookingFeeMinor: Int!, multiplierBasisPoints: Int!, subtotalMinor: Int!, totalMinor: Int! }
    type MarketplaceRideQuote { quoteId: ID!, quoteProof: String!, expiresAt: DateTime!, pickupLabel: String!, dropoffLabel: String!, scheduledFor: DateTime, estimatedDistanceMeters: Int!, estimatedDurationSeconds: Int!, cancellationFeeMinor: Int!, noShowFeeMinor: Int!, fare: FareBreakdown!, estimateDisclosure: String!, sourceCheckoutPath: String! }
    type RideEstimateOption { serviceId: ID!, totalMinor: Int!, currencyCode: String!, cancellationFeeMinor: Int!, noShowFeeMinor: Int! }
    type RideEstimates { distanceMeters: Int!, durationSeconds: Int!, provider: String!, options: [RideEstimateOption!]! }
    type RideRequestReceipt { requestId: ID!, requestNumber: String!, status: String!, requestProof: String!, replayed: Boolean! }
    type RideIntentResolution { kind: String!, quoteId: ID!, receipt: RideRequestReceipt }
    type RideRequestCancellation { requestId: ID!, status: String!, replayed: Boolean!, alreadyCancelled: Boolean! }
    type PublicDriverLocation { lng: Float!, lat: Float!, at: DateTime! }
    type PublicRequestTrip { driverLocation: PublicDriverLocation, fleetBrand: JSON, id: ID!, historyTruncated: Boolean!, confirmationCode: String!, status: String!, scheduledFor: DateTime, acceptedAt: DateTime, enRouteAt: DateTime, arrivedAt: DateTime, startedAt: DateTime, completedAt: DateTime, cancelledAt: DateTime, pickupLabel: String, dropoffLabel: String, bookingSnapshot: JSON!, finalFareSnapshot: JSON, events: [PublicTripEvent!]!, payments: [PublicTripPayment!]!, reviews: [PublicTripReview!]!, cancellationFee: PublicCancellationFee }
    type PublicRideshareRequest { fleetBrand: JSON, requestId: ID!, requestNumber: String!, status: String!, requestedFor: DateTime, pickupLabel: String, dropoffLabel: String, createdAt: DateTime!, handoffState: String!, trip: PublicRequestTrip }
    type RiderRequestHistory { items: [PublicRideshareRequest!]!, nextCursor: ID }
    type OperatorTripHandoff { available: Boolean!, tripId: ID!, status: String!, requestId: ID, requestNumber: String, requestStatus: String, acceptedOfferId: ID, historyTruncated: Boolean!, events: [PublicTripEvent!]!, nextCursor: String }
    type RideOfferResponse { accepted: Boolean!, requestId: ID!, tripId: ID, confirmationCode: String, tripToken: String }
    type RideshareBootstrapResult { fleetId: ID!, created: Boolean!, summary: JSON! }
    type PublicTripEvent { eventType: String!, fromStatus: String, toStatus: String, occurredAt: DateTime! }
    type TripCardPayment { enabled: Boolean!, payable: Boolean!, status: String, amountMinor: Int, currencyCode: String, url: String, savedCard: SavedCard, failure: String }
    type SavedCard { brand: String!, last4: String!, expMonth: Int, expYear: Int }
    type RiderSavedCard { enabled: Boolean!, card: SavedCard }
    type RiderCardSetupResult { saved: Boolean!, card: SavedCard }
    type PublicCancellationFee { amountMinor: Int!, currencyCode: String, charged: Boolean!, pending: Boolean! }
    type PublicTripPayment { amountMinor: Int, currencyCode: String, status: String }
    type PublicTripDriver { publicName: String!, photoUrl: String, rating: Float, ratingCount: Int }
    type PublicTripReview { direction: String, rating: Int, body: String, status: String, submittedAt: DateTime }
    type PublicRideshareTrip { driver: PublicTripDriver, requestId: ID!, fleetBrand: JSON, id: ID!, historyTruncated: Boolean!, confirmationCode: String!, status: String!, scheduledFor: DateTime, acceptedAt: DateTime, enRouteAt: DateTime, arrivedAt: DateTime, startedAt: DateTime, completedAt: DateTime, cancelledAt: DateTime, pickupLabel: String, dropoffLabel: String, bookingSnapshot: JSON!, finalFareSnapshot: JSON, events: [PublicTripEvent!]!, payments: [PublicTripPayment!]!, reviews: [PublicTripReview!]!, cancellationFee: PublicCancellationFee }
    type DriverWorkspaceDriver { id: ID!, publicName: String!, status: String, dispatchStatus: String }
    type DriverWorkspaceRequest { id: ID!, requestNumber: String!, requestedFor: DateTime, passengerCount: Int, pickupLabel: String, dropoffLabel: String }
    type DriverWorkspaceVehicle { id: ID!, label: String!, make: String, model: String, color: String, plateMasked: String }
    type DriverWorkspaceOffer { id: ID!, status: String!, offeredAt: DateTime, expiresAt: DateTime!, request: DriverWorkspaceRequest, vehicle: DriverWorkspaceVehicle }
    type DriverWorkspaceTripVehicle { id: ID!, label: String!, plateMasked: String }
    type DriverWorkspaceTrip { acceptedOfferId: ID, id: ID!, confirmationCode: String!, status: String!, scheduledFor: DateTime, pickupLabel: String, dropoffLabel: String, vehicle: DriverWorkspaceTripVehicle }
    type DriverWorkspace { actorId: ID!, offersNextCursor: String, tripsNextCursor: String, driver: DriverWorkspaceDriver, offers: [DriverWorkspaceOffer!]!, trips: [DriverWorkspaceTrip!]!, actionsEnabled: Boolean!, actionsBlockedReason: String }
    type RiderTripSummary { id: ID!, confirmationCode: String!, status: String!, scheduledFor: DateTime, pickupLabel: String, dropoffLabel: String, bookingSnapshot: JSON!, finalFareSnapshot: JSON, createdAt: DateTime! }
    type Query {
      redirectToInit: Boolean
      marketplaceRideshareServices(query: String, location: String, limit: Int, after: String): [MarketplaceRideshareService!]!
      marketplaceRidesharePopularPlaces(serviceId: ID!): [String!]!
      marketplaceRideshareEstimates(pickupPoint: JSON!, dropoffPoint: JSON!): RideEstimates!
      marketplaceRideshareService(id: ID!): MarketplaceRideshareService
      marketplaceRideshareServiceAreas(serviceId: ID!, after: ID): PublicServiceAreaPage!
      publicRideshareTrip(confirmationCode: String!, tripToken: String, requestId: ID, requestProof: String): PublicRideshareTrip
      riderRequestStatus(requestId: ID!, requestProof: String): PublicRideshareRequest
      myRideshareRequests(cursor: ID): RiderRequestHistory!
      operatorTripHandoff(tripId: ID!, cursor: String): OperatorTripHandoff
      publicRideshareRequest(requestId: ID!, requestProof: String!): PublicRideshareRequest
      myDriverWorkspace(offersCursor: String, tripsCursor: String): DriverWorkspace!
      myRideshareTrips: [RiderTripSummary!]!
      myTripRating(tripId: ID!): Int
      safetyQueueScope: Boolean!
      financeQueueScope: Boolean!
      rideshareCapabilities: JSON!
      riderAccountOptions: JSON!
      fleetBranding(fleetId: ID!): JSON
      tripCancellationPreview(tripId: ID!): JSON
      riderRequestCancellationPreview(requestId: ID!, requestProof: String): JSON
      riderTripHistory(requestId: ID!, requestProof: String, kind: String!, cursor: String): JSON
      dispatchCandidatePage(requestId: ID!, cursor: String, query: String): JSON
      dispatchQueueScope: Boolean!
      tripCardPayment(tripId: ID!): TripCardPayment!
      riderSavedCard: RiderSavedCard!
      driverEarningsReport(from: String, to: String): JSON!
    }
    type Mutation {
      createOperatorRide(idempotencyKey: String!, serviceId: ID!, pickupLabel: String!, dropoffLabel: String!, pickupPoint: JSON, dropoffPoint: JSON, scheduledFor: DateTime, passengerCount: Int, wheelchairAccessible: Boolean, riderName: String!, riderPhone: String!, receiptEmail: String, notes: String): JSON!
      marketplaceRideshareQuote(serviceId: ID!, pickupLabel: String!, dropoffLabel: String!, pickupPoint: JSON, dropoffPoint: JSON, scheduledFor: DateTime, passengerCount: Int, wheelchairAccessible: Boolean, handoffId: String): MarketplaceRideQuote!
      requestRide(quoteId: ID!, quoteProof: String!, passengerCount: Int, accessibilityNeeds: JSON, riderNotes: String, preciseRouteEncryptedRef: String, receiptEmail: String): RideRequestReceipt!
      resolveRideRequestIntent(quoteId: ID!, quoteProof: String!, passengerCount: Int, accessibilityNeeds: JSON, riderNotes: String, preciseRouteEncryptedRef: String): RideIntentResolution!
      offerRideToDriver(requestId: ID!, driverId: ID!, vehicleId: ID!, expiresInSeconds: Int, idempotencyKey: String!, expectedActorId: ID!): MatchOffer!
      respondToRideOffer(offerId: ID!, response: String!, reason: String, idempotencyKey: String!): RideOfferResponse!
      transitionTrip(tripId: ID!, action: String!, reason: String, idempotencyKey: String!, expectedActorId: ID!, expectedAcceptedOfferId: ID!): Trip!
      cancelRideRequest(requestId: ID!, requestProof: String, idempotencyKey: String!, expectedActorId: ID!): RideRequestCancellation!
      cancelRide(tripId: ID!, tripToken: String, reasonCode: String!, reason: String, idempotencyKey: String!, reassign: Boolean, expectedActorId: ID!, expectedAcceptedOfferId: ID!, expectedUpdatedAt: DateTime!, expectedFeeMinor: Int!, expectedCurrencyCode: String!): Cancellation!
      recordTripLocation(tripId: ID!, recordedAt: DateTime, coarseGeohash: String, encryptedCoordinateRef: String!, accuracyMeters: Int, providerEvidence: JSON): LocationEvent!
      submitTripReview(tripId: ID!, tripToken: String, rating: Int!, body: String, idempotencyKey: String!): Review!
      reportSafetyIncident(tripId: ID!, tripToken: String, severity: String, category: String, summary: String!, restrictedDetails: JSON, evidenceRefs: JSON, idempotencyKey: String!): SafetyIncident!
      openSupportCase(tripId: ID!, tripToken: String, category: String, subject: String!, description: String!, idempotencyKey: String!): SupportCase!
      sendTripMessage(tripId: ID!, tripToken: String, body: String!, idempotencyKey: String!): Message!
      initiateTripPayment(tripId: ID!, providerCode: String!, idempotencyKey: String!): Payment!
      requestTripRefund(paymentId: ID!, amountMinor: Int!, reason: String, idempotencyKey: String!): Refund!
      startTripCardPayment(tripId: ID!): TripCardPayment!
      confirmTripCardPayment(tripId: ID!): TripCardPayment!
      startRiderCardSetup(returnTo: String): JSON!
      confirmRiderCardSetup(sessionId: String!): RiderCardSetupResult!
      removeRiderCard: JSON!
      retryTripCharge(paymentId: ID!): JSON!
      reportDriverLocation(lng: Float!, lat: Float!, accuracyMeters: Float): JSON!
      saveFleetBranding(fleetId: ID!, expectedUpdatedAt: DateTime!, logoIcon: String!, logoColor: String!, name: String, idempotencyKey: String!, expectedActorId: ID!): JSON!
      dismissRideshareOnboarding: Boolean!
      bootstrapRideshare(mode: String!): RideshareBootstrapResult!
      refreshRideshareClocks: JSON!
      expireRideOffers(fleetId: ID!): OfferMaintenanceResult!
      expireRequestFleetOffers(requestId: ID!): OfferMaintenanceResult!
      setupFleet(name: String!, publicCity: String, countryCode: String, currencyCode: String, timezone: String): JSON!
      addFleetDriver(fleetId: ID!, publicName: String!, email: String, acceptsScheduled: Boolean, publicBio: String): JSON!
      addFleetVehicle(fleetId: ID!, label: String!, make: String, model: String, year: Int, color: String, plateMasked: String, capacity: Int, wheelchairAccessible: Boolean, driverIds: [ID!]): JSON!
      assignVehicleDrivers(vehicleId: ID!, driverIds: [ID!]!): JSON!
      setDriverOnline(online: Boolean!, driverId: ID): JSON!
      addFleetMember(fleetId: ID!, email: String!, role: String!): JSON!
      updateFleetMember(membershipId: ID!, role: String, status: String): JSON!
      addDriverTimeOff(driverId: ID!, startsAt: DateTime!, endsAt: DateTime!, kind: String, reason: String): JSON!
      removeDriverTimeOff(exceptionId: ID!): JSON!
      triageSafetyIncident(incidentId: ID!, status: String, assignToMe: Boolean): JSON!
      triageSupportCase(caseId: ID!, status: String, assignToMe: Boolean): JSON!
      moderateReview(reviewId: ID!, status: String!, reason: String): JSON!
      confirmManualPayment(paymentId: ID!, method: String): JSON!
      confirmManualRefund(refundId: ID!): JSON!
      addComplianceDocument(driverId: ID, vehicleId: ID, kind: String!, issuer: String, referenceMasked: String, issuedAt: DateTime, expiresAt: DateTime): JSON!
      reviewComplianceDocument(documentId: ID!, decision: String!, notes: String): JSON!
      reviewDriver(driverId: ID!, decision: String!, notes: String): JSON!
      reviewVehicle(vehicleId: ID!, decision: String!, notes: String): JSON!
      setDriverAvailability(driverId: ID!, timezone: String!, rules: JSON!): JSON!
      setupServiceArea(fleetId: ID!, name: String!, publicRegionLabel: String!, countryCode: String, status: String): JSON!
      setupRideService(fleetId: ID!, name: String!, description: String, category: String, passengerCapacity: Int, wheelchairAccessible: Boolean, advanceBookingMinutes: Int, serviceAreaIds: [ID!]!, status: String): JSON!
      setupFareRule(serviceId: ID!, serviceAreaId: ID!, name: String!, currencyCode: String, distanceUnit: String, baseFareMinor: Int!, perDistanceUnitMinor: Int!, perMinuteMinor: Int!, bookingFeeMinor: Int, minimumFareMinor: Int, cancellationFeeMinor: Int, noShowFeeMinor: Int, status: String): JSON!
    }
  `

export function extendGraphqlSchema(baseSchema: GraphQLSchema) {
  return mergeSchemas({ schemas: [baseSchema], typeDefs, resolvers: {
    ...dateTimeFieldResolvers(typeDefs),
    Query: {
      redirectToInit, marketplaceRideshareServices, marketplaceRideshareService, marketplaceRideshareServiceAreas, marketplaceRidesharePopularPlaces, marketplaceRideshareEstimates, publicRideshareTrip, publicRideshareRequest, myDriverWorkspace: dispatchOnDriverRead(myDriverWorkspace), myRideshareTrips, riderRequestStatus: dispatchOnPoll(riderRequestStatus), myRideshareRequests, operatorTripHandoff,
      safetyQueueScope: (_root, _args, context) => hasAnyFleetScope(context, context.session, 'safety'),
      financeQueueScope: (_root, _args, context) => hasAnyFleetScope(context, context.session, 'finance'),
      // Every staff page load reads capabilities, so it also moves the fleet's clocks on (run-out offers released,
      // unserved requests expired), throttled and fire-and-forget, like the rider poll and the driver workspace read.
      rideshareCapabilities: async (_root, _args, context) => (humanSessionId(context.session) && runMaintenance(context.prisma), {
        ...Object.fromEntries(await Promise.all((['operations', 'drivers', 'finance', 'safety', 'fleetAdmin'] as const).map(async capability => [capability, await hasAnyFleetScope(context, context.session, capability)]))),
        driver: Boolean(humanSessionId(context.session)) && Boolean(await context.prisma.driverProfile.findFirst({ where: { userId: humanSessionId(context.session)! }, select: { id: true } })),
      }),
      // The signed-in person's own rating for a trip (any review status), so a reopened receipt shows "Thanks for rating" instead of asking again.
      myTripRating: async (_root: unknown, args: { tripId: string }, context: any) => {
        const actorId = humanSessionId(context.session)
        if (!actorId || typeof args.tripId !== 'string' || !args.tripId) return null
        const review = await context.prisma.review.findFirst({ where: { tripId: args.tripId, authorId: actorId }, orderBy: { createdAt: 'asc' }, select: { rating: true } })
        return typeof review?.rating === 'number' ? review.rating : null
      },
      driverEarningsReport,
      tripCardPayment, riderSavedCard, tripCancellationPreview, riderRequestCancellationPreview, riderTripHistory, fleetBranding, dispatchCandidatePage,
      dispatchQueueScope: (_root, _args, context) => hasAnyFleetScope(context, context.session, 'operations'),
      riderAccountOptions: async (_root, _args, context) => ({ registrationEnabled: await riderSignupsOpen(context.prisma) }),
    },
    Mutation: { createOperatorRide, startTripCardPayment, confirmTripCardPayment, startRiderCardSetup, confirmRiderCardSetup, removeRiderCard, retryTripCharge, reportDriverLocation, addFleetMember, updateFleetMember, addDriverTimeOff, removeDriverTimeOff, triageSafetyIncident: updateSafetyIncident, triageSupportCase: updateSupportCase, moderateReview, confirmManualPayment, confirmManualRefund, setupFleet: createFleet, addFleetDriver, addFleetVehicle, assignVehicleDrivers, addComplianceDocument, reviewComplianceDocument, reviewDriver, reviewVehicle, setDriverAvailability, setDriverOnline: autoDispatchAfter(setDriverOnline, 'online'), setupServiceArea: createServiceArea, setupRideService: createRideService, setupFareRule: createFareRule, saveFleetBranding, marketplaceRideshareQuote, requestRide: autoDispatchAfter(requestRide, 'request'), resolveRideRequestIntent, offerRideToDriver, respondToRideOffer: autoDispatchAfter(respondToRideOffer, 'response'), transitionTrip: receiptAfterTransition(chargeAfterTransition(transitionTrip)), cancelRideRequest, cancelRide: chargeAfterCancel(cancelRide), recordTripLocation, submitTripReview, reportSafetyIncident, openSupportCase, sendTripMessage, initiateTripPayment, requestTripRefund, bootstrapRideshare, dismissRideshareOnboarding, refreshRideshareClocks, expireRideOffers, expireRequestFleetOffers },
  } })
}
