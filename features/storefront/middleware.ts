import { NextResponse, type NextRequest } from 'next/server'

// The vertical's storefront hook for the shared proxy (as in Openfront Restaurant). Rideshare's storefront needs no
// region, cart-cookie or redirect handling, so requests pass through. The one exception: a ride link whose code
// can never be a ride (codes are issued as TRIP-XXXXXXXX) is answered with the site's not-found page straight away,
// so the "Page not found" text is in the first HTML instead of arriving after scripts run.
export async function handleStorefrontRoutes(request: NextRequest, _user: unknown) {
  const ride = request.nextUrl.pathname.match(/^\/rides\/([^/]+)\/?$/)
  if (ride && !/^TRIP-[A-Z0-9-]{1,40}$/i.test(decodeURIComponent(ride[1]))) return NextResponse.rewrite(new URL('/page-not-found', request.url))
  return NextResponse.next()
}
