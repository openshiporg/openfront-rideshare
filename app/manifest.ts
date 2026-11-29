import type { MetadataRoute } from 'next'
import { getPublicFleet } from '@/features/storefront/lib/publicFleet'

export const dynamic = 'force-dynamic'

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const fleet = await getPublicFleet()
  const name = fleet?.name || 'Rideshare'
  return {
    name, short_name: name.split(/\s+/)[0] || name, description: `Book a ride with ${name}.`,
    start_url: '/', display: 'standalone', background_color: '#f6f4ef', theme_color: '#0f5c55',
    icons: [
      { src: '/favicon.svg', sizes: 'any', type: 'image/svg+xml' },
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
  }
}
