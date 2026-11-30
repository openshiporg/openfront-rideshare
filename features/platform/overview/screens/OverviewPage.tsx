import Link from 'next/link'
import { keystoneClient } from '@/features/dashboard/lib/keystoneClient'
import { getFleetBrand } from '@/features/dashboard/lib/fleetBrand'
import { getAuthenticatedUser } from '@/features/dashboard/actions'
import { keystoneContext } from '@/features/keystone/context'
import { PageContainer } from '@/features/dashboard/components/PageContainer'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { ArrowRight, CarFront, CircleDollarSign, RadioTower, Settings, ShieldAlert, Star, UserCog, Users } from 'lucide-react'

const COUNTS = [
  { title: 'Waiting requests', capability: 'operations', field: 'rideRequestsCount', where: 'status:{in:["requested","matching"]}', href: '/dashboard/platform/dispatch', Icon: RadioTower },
  { title: 'Active trips', capability: 'operations', field: 'tripsCount', where: 'status:{in:["driver_assigned","driver_en_route","driver_arrived","in_progress"]}', href: '/dashboard/platform/trips', Icon: CarFront },
  { title: 'Active drivers', capability: 'drivers', field: 'driverProfilesCount', where: 'status:{equals:"active"}', href: '/dashboard/platform/drivers', Icon: Users },
  { title: 'Open incidents', capability: 'safety', field: 'safetyIncidentsCount', where: 'status:{in:["open","triage","investigating"]}', href: '/dashboard/platform/safety', Icon: ShieldAlert },
]

const SHORTCUTS = [
  { title: 'Finance', text: 'Payments, refunds and driver earnings.', capability: 'finance', href: '/dashboard/platform/finance', Icon: CircleDollarSign },
  { title: 'Reviews', text: 'Rider ratings waiting for a decision.', capability: 'operations', href: '/dashboard/platform/reviews', Icon: Star },
  { title: 'Team', text: 'Fleet staff and what each can do.', capability: 'fleetAdmin', href: '/dashboard/platform/team', Icon: UserCog },
  { title: 'Settings', text: 'Fleet name, logo, payments and hours.', capability: 'fleetAdmin', href: '/dashboard/platform/settings', Icon: Settings },
  { title: 'My driving', text: 'Your ride offers and assigned trips.', capability: 'driver', href: '/dashboard/platform/my-driving', Icon: CarFront },
]

/** The staff home page: the fleet's live numbers and the pages this person can work in. */
export async function OverviewPage() {
  const [capabilityResponse, brand] = await Promise.all([
    keystoneClient<{ rideshareCapabilities: Record<string, boolean> }>(`query OverviewCapabilities { rideshareCapabilities }`),
    getFleetBrand(),
  ])
  const capabilities = capabilityResponse.success ? capabilityResponse.data?.rideshareCapabilities : null
  const cards = await Promise.all(COUNTS.filter(card => capabilities?.[card.capability] === true).map(async card => {
    const response = await keystoneClient(`query OverviewCount { ${card.field}(where:{${card.where}}) }`)
    const count = response.success ? response.data?.[card.field] : undefined
    return { ...card, count: Number.isSafeInteger(count) && count >= 0 ? count : null }
  }))
  const shortcuts = SHORTCUTS.filter(item => capabilities?.[item.capability] === true)
  // Viewers (and any member whose role opens no page) get a read-only summary of their own fleet.
  const summary = capabilities && !cards.length && !shortcuts.length ? await memberSummary() : null
  return <PageContainer title="Overview" header={<div><h1 className="text-2xl font-semibold tracking-tight">{brand?.name || 'Fleet overview'}</h1><p className="text-sm text-muted-foreground">What needs attention across the fleet right now.</p></div>} breadcrumbs={[{ type: 'page', label: 'Dashboard' }]}>
    <div className="space-y-6 p-4 md:p-6">
      {!capabilities && <div role="alert" className="rounded-[6px] border border-amber-500/40 bg-amber-500/5 p-4 text-sm text-amber-800 dark:text-amber-200">The fleet numbers could not be loaded. Reload the page to try again.</div>}
      {cards.length > 0 && <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{cards.map(({ title, count, href, Icon }) => <Link href={href} key={title} data-card className="block rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring"><Card className="h-full hover:bg-muted/40"><CardHeader className="flex-row items-center justify-between"><CardTitle className="text-sm text-muted-foreground">{title}</CardTitle><Icon className="size-4" aria-hidden="true" /></CardHeader><CardContent><p className="text-4xl font-semibold tabular-nums">{count ?? '—'}</p>{count === null && <p role="status" className="text-xs text-muted-foreground">Count unavailable</p>}<span className="mt-4 flex items-center text-xs text-muted-foreground">Open <ArrowRight className="ml-1 size-3" aria-hidden="true" /></span></CardContent></Card></Link>)}</div>}
      {shortcuts.length > 0 && <nav aria-label="Fleet pages" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{shortcuts.map(({ title, text, href, Icon }) => <Link key={href} href={href} className="flex min-h-16 items-center gap-3 rounded-[6px] border border-border bg-background px-4 py-3 outline-none transition-colors hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring">
        <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="min-w-0"><span className="block text-sm font-medium">{title}</span><span className="block text-xs text-muted-foreground">{text}</span></span>
      </Link>)}</nav>}
      {summary && <>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{summary.counts.map(({ title, count }) => <Card key={title}><CardHeader><CardTitle className="text-sm text-muted-foreground">{title}</CardTitle></CardHeader><CardContent><p className="text-4xl font-semibold tabular-nums">{count}</p></CardContent></Card>)}</div>
        <p className="text-sm text-muted-foreground">You have view-only access to {summary.fleetName} as {summary.roleLabel}. These numbers update each time you open this page. To work on rides, drivers or payments, ask the fleet owner to change your role on the Team page.</p>
      </>}
      {capabilities && !cards.length && !shortcuts.length && !summary && <div className="rounded-[6px] border border-border p-5">
        <p className="text-sm font-medium">Your account isn’t part of a fleet team yet.</p>
        <p className="mt-1 text-sm text-muted-foreground">Ask the fleet owner to add you on the Team page. Once they do, your pages appear here and in the menu.</p>
      </div>}
    </div>
  </PageContainer>
}
const ROLE_LABEL: Record<string, string> = { owner: 'an owner', dispatcher: 'a dispatcher', finance: 'finance staff', support: 'support staff', viewer: 'a viewer' }

/** Counts for the signed-in person's own fleet, read on the server for an active member only. No names, no money. */
async function memberSummary() {
  try {
    const user = await getAuthenticatedUser()
    const userId = user.success ? (user.data as any)?.authenticatedItem?.id : null
    if (!userId) return null
    const prisma = (keystoneContext as any).prisma
    const membership = await prisma.fleetMembership.findFirst({ where: { userId, status: 'active', fleet: { isNot: null } }, orderBy: { createdAt: 'asc' }, select: { role: true, fleet: { select: { id: true, name: true } } } })
    const fleetId = membership?.fleet?.id
    if (!fleetId) return null
    const [waiting, active, completed, drivers] = await Promise.all([
      prisma.rideRequest.count({ where: { fleetId, status: { in: ['requested', 'matching'] } } }),
      prisma.trip.count({ where: { fleetId, status: { in: ['driver_assigned', 'driver_en_route', 'driver_arrived', 'in_progress'] } } }),
      prisma.trip.count({ where: { fleetId, status: 'completed' } }),
      prisma.driverProfile.count({ where: { fleetId, status: 'active' } }),
    ])
    return {
      fleetName: membership.fleet.name || 'the fleet',
      roleLabel: ROLE_LABEL[membership.role] || 'a team member',
      counts: [
        { title: 'Waiting requests', count: waiting },
        { title: 'Active trips', count: active },
        { title: 'Completed trips', count: completed },
        { title: 'Active drivers', count: drivers },
      ],
    }
  } catch {
    return null
  }
}

export default OverviewPage
