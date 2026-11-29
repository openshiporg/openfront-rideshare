'use client'

import { usePathname } from 'next/navigation'
import { RiderPage } from '@/features/storefront/components/RiderPage'
import { ButtonLink } from '@/features/storefront/components/ui'

// One not-found page for the whole site, in the rider look, so a wrong link still shows the fleet and a way on.
export default function NotFound() {
  const staff = (usePathname() || '').startsWith('/dashboard')
  return <RiderPage title="Page not found">
    <p className="text-[16px] leading-6 text-ink/70">This link doesn’t lead anywhere. It may be mistyped, or the ride it pointed to is no longer available.</p>
    <div className="mt-6 grid gap-3">
      {staff ? <ButtonLink href="/dashboard" size="lg">Back to dashboard</ButtonLink> : <ButtonLink href="/" size="lg">Book a ride</ButtonLink>}
      {!staff && <ButtonLink href="/account/rides" tone="secondary" size="lg">My rides</ButtonLink>}
    </div>
  </RiderPage>
}
