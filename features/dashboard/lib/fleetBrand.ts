import { cache } from 'react'
import { keystoneContext } from '@/features/keystone/context'

export type FleetBrand = { name: string; logoIcon: string | null; logoColor: string | null }

/** The fleet staff work for: its name and mark, shown on the staff sign-in pages, the sidebar and the browser tab.
 * The same fleet the rider app shows; null before a fleet is set up. */
export const getFleetBrand = cache(async (): Promise<FleetBrand | null> => {
  try {
    const prisma = (keystoneContext as any).prisma
    const select = { name: true, logoIcon: true, logoColor: true }
    const fleet = await prisma.fleet.findFirst({ where: { status: 'active', services: { some: { status: 'active' } } }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], select })
      || await prisma.fleet.findFirst({ orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], select })
    const name = fleet?.name?.trim()
    return name ? { name, logoIcon: fleet.logoIcon || null, logoColor: fleet.logoColor || null } : null
  } catch {
    return null
  }
})
