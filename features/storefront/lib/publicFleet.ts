import { cache } from 'react'
import { headers } from 'next/headers'
import { keystoneContext } from '@/features/keystone/context'

export type PublicFleet = { name: string; city: string; supportEmail: string; supportPhone: string; locationDays: number | null }

/** What the public information pages say about the fleet riders book: the same fleet the rider app shows. */
export const getPublicFleet = cache(async (): Promise<PublicFleet | null> => {
  try {
    const fleet = await (keystoneContext as any).prisma.fleet.findFirst({
      where: { status: 'active', services: { some: { status: 'active' } } }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { name: true, publicCity: true, supportEmail: true, supportPhone: true, preciseLocationRetentionDays: true },
    })
    const name = fleet?.name?.trim()
    if (!name) return null
    const days = Number(fleet.preciseLocationRetentionDays)
    return { name, city: fleet.publicCity?.trim() || '', supportEmail: fleet.supportEmail?.trim() || '', supportPhone: fleet.supportPhone?.trim() || '', locationDays: Number.isFinite(days) && days > 0 ? days : null }
  } catch {
    return null
  }
})

/** The address this site is being served from, for robots.txt and the sitemap. */
export async function siteOrigin(): Promise<string> {
  const list = await headers()
  const first = (name: string) => (list.get(name) || '').split(',')[0].trim()
  const host = first('x-forwarded-host') || first('host')
  return host ? `${first('x-forwarded-proto') || 'https'}://${host}` : ''
}
