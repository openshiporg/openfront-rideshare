import { GraphQLError } from 'graphql'

/** Server-owned readiness. A fleet takes live rides only while dispatch is on
 * (Fleet.operationsMode = 'auto' or 'manual'). Auto offers each new ride to the nearest available
 * driver (the onboarding default); manual waits for an operator to offer it. Fares come from the
 * fleet's fare rules over the driving route. */
export const OPERATIONS_MODES = ['off', 'manual', 'auto'] as const
export type OperationsMode = typeof OPERATIONS_MODES[number]

export function operationsEnabled(mode: string | null | undefined) {
  return mode === 'manual' || mode === 'auto'
}

export function rideReadiness(mode?: string | null) {
  const enabled = operationsEnabled(mode)
  return {
    bookingEnabled: enabled,
    mode: mode === 'manual' || mode === 'auto' ? mode : 'unavailable',
    reason: mode === 'auto' ? 'Your ride goes to the nearest available driver.' : mode === 'manual' ? 'An operator assigns your driver.' : 'Online booking is not open yet.',
  }
}

export const OPERATIONS_OFF_MESSAGE = 'Dispatch is off for this fleet. Turn it on in Platform → Settings → Operations.'

/** Throws unless the fleet's dispatch is on (auto or manual). */
export async function requireFleetOperations(db: any, fleetId: string | null | undefined) {
  const fleet = fleetId ? await db.fleet.findUnique({ where: { id: fleetId }, select: { operationsMode: true } }) : null
  // A GraphQLError so Yoga passes the reason through instead of masking it as "Unexpected error."
  if (!fleet || !operationsEnabled(fleet.operationsMode)) throw new GraphQLError(OPERATIONS_OFF_MESSAGE, { extensions: { code: 'RIDESHARE_OPERATIONS_OFF' } })
}
