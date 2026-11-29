import { notFound } from 'next/navigation'
import type { ComponentType } from 'react'
import { keystoneClient } from './keystoneClient'

/** The raw record screens (every list, its items and its create form) are the fleet owner's tool.
 * Dispatchers, finance, support and view-only staff work from the Platform pages, so for them these pages do not exist. */
export function gateModelPage<P extends object>(Page: ComponentType<P>) {
  return async function GatedModelPage(props: P) {
    const response = await keystoneClient('query { rideshareCapabilities }')
    const capabilities = response.success ? response.data?.rideshareCapabilities : null
    if (capabilities?.fleetAdmin !== true) notFound()
    return <Page {...props} />
  }
}
