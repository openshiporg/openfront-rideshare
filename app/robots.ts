import type { MetadataRoute } from 'next'
import { siteOrigin } from '@/features/storefront/lib/publicFleet'

export const dynamic = 'force-dynamic'

// Riders' own pages and the staff side are kept out of search results.
export default async function robots(): Promise<MetadataRoute.Robots> {
  const origin = await siteOrigin()
  return { rules: { userAgent: '*', allow: '/', disallow: ['/dashboard', '/api', '/account', '/rides'] }, ...(origin ? { sitemap: `${origin}/sitemap.xml` } : {}) }
}
