import type { MetadataRoute } from 'next'
import { siteOrigin } from '@/features/storefront/lib/publicFleet'

export const dynamic = 'force-dynamic'

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = await siteOrigin()
  return ['/', '/help', '/terms', '/privacy'].map(path => ({ url: `${origin}${path}` }))
}
