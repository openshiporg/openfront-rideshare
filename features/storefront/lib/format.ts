export { formatMoney } from '@/features/lib/currency'

export const clock = (date: Date) => {
  // Include the offset only when the same wall time occurs twice.
  const offset = date.getTimezoneOffset()
  const repeated = [-1, 1].some(direction => {
    const other = new Date(date.getTime() + direction * 86_400_000).getTimezoneOffset()
    return other !== offset && new Date(date.getTime() + (other - offset) * 60_000).getTimezoneOffset() === other
  })
  return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', timeZoneName: repeated ? 'shortOffset' : undefined })
}
export const minutes = (seconds: number) => `${Math.max(1, Math.round(seconds / 60))} min`
export function dayAndTime(value: string | Date) {
  const date = typeof value === 'string' ? new Date(value) : value
  const today = new Date()
  const tomorrow = new Date(today); tomorrow.setDate(today.getDate() + 1)
  const day = date.toDateString() === today.toDateString() ? 'Today' : date.toDateString() === tomorrow.toDateString() ? 'Tomorrow' : date.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })
  return `${day}, ${clock(date)}`
}
/** "Del Amo Fashion Center, 3525 West Carson Street" → "Del Amo Fashion Center". */
export const shortPlace = (label?: string | null) => label?.split(',')[0]?.trim() || ''
export const initials = (name: string) => name.split(/\s+/).map(part => part[0]).filter(Boolean).slice(0, 2).join('').toUpperCase()
export const vehicleName = (vehicle?: { color?: string | null; make?: string | null; model?: string | null; label?: string | null } | null) =>
  vehicle?.label || [vehicle?.color, vehicle?.make, vehicle?.model].filter(Boolean).join(' ')
