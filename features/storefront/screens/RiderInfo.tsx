import Link from 'next/link'
import { RiderPage } from '../components/RiderPage'
import { getPublicFleet, type PublicFleet } from '../lib/publicFleet'

const h2 = 'display mt-7 text-[19px] font-bold leading-6 tracking-[-0.01em]'
const p = 'mt-2 text-[16px] leading-6 text-ink-2'
const link = 'inline-flex min-h-11 min-w-11 -my-3 items-center justify-center align-middle font-semibold text-ink underline underline-offset-2'

function Contact({ fleet }: { fleet: PublicFleet | null }) {
  if (!fleet || (!fleet.supportEmail && !fleet.supportPhone)) return <p className={p}>Contact details for this fleet are not published yet.</p>
  return <div className="mt-3 divide-y divide-rule overflow-hidden rounded-[18px] bg-surface ring-1 ring-rule">
    {fleet.supportEmail && <a href={`mailto:${fleet.supportEmail}`} className="flex min-h-14 items-center justify-between gap-3 px-4 text-[16px] font-medium outline-none hover:bg-tide-soft focus-visible:bg-tide-soft"><span className="text-ink-2">Email</span><span className="min-w-0 truncate">{fleet.supportEmail}</span></a>}
    {fleet.supportPhone && <a href={`tel:${fleet.supportPhone.replace(/[^+\d]/g, '')}`} className="flex min-h-14 items-center justify-between gap-3 px-4 text-[16px] font-medium outline-none hover:bg-tide-soft focus-visible:bg-tide-soft"><span className="text-ink-2">Phone</span><span>{fleet.supportPhone}</span></a>}
  </div>
}

export async function HelpPage() {
  const fleet = await getPublicFleet()
  const name = fleet?.name || 'the fleet'
  return <RiderPage title="Help">
    <p className={p}>Rides here are booked directly with {name}{fleet?.city ? `, serving ${fleet.city}` : ''}.</p>
    <h2 className={h2}>Contact {name}</h2>
    <Contact fleet={fleet} />
    <p className={p}>In an emergency, call your local emergency number first.</p>
    <h2 className={h2}>Booking</h2>
    <p className={p}>Choose where you are and where you are going, pick a ride and request it. You see the price before you request. You can ride now or schedule a ride for later, with or without an account.</p>
    <h2 className={h2}>Paying</h2>
    <p className={p}>You pay by card once a driver is assigned. If you save a card to your account, the fare is charged to it when the ride ends. Your receipt is shown when the ride ends.</p>
    <h2 className={h2}>Cancelling</h2>
    <p className={p}>You can cancel free of charge until a driver is assigned. After that, the cancellation fee shown with your price may apply. To cancel a ride with a driver assigned, sign in with the account you booked with or contact {name}.</p>
    <h2 className={h2}>Something went wrong on a ride</h2>
    <p className={p}>Contact {name} using the details above and give your ride code (it starts with TRIP-). Signed-in riders can find it under <Link href="/account/rides" className={link}>My rides</Link>.</p>
    <h2 className={h2}>More</h2>
    <div className="mt-3 divide-y divide-rule border-y border-rule">
      <Link href="/terms" className="flex min-h-14 items-center text-[16px] font-medium">Terms of service</Link>
      <Link href="/privacy" className="flex min-h-14 items-center text-[16px] font-medium">Privacy</Link>
    </div>
  </RiderPage>
}

export async function TermsPage() {
  const fleet = await getPublicFleet()
  const name = fleet?.name || 'the fleet'
  return <RiderPage title="Terms of service">
    <p className={p}>These terms apply when you book a ride with {name} through this site.</p>
    <h2 className={h2}>Who provides your ride</h2>
    <p className={p}>{name} is the transport provider. Its drivers and vehicles carry out the rides booked here, and {name} is responsible for them.</p>
    <h2 className={h2}>Booking</h2>
    <p className={p}>A request is an offer to ride at the price shown. It becomes a booking when a driver is assigned. If no driver is available the request ends and you are not charged.</p>
    <h2 className={h2}>Price and payment</h2>
    <p className={p}>The price is shown before you request. Fares are paid by card. With a saved card, the fare is charged when the ride ends; otherwise you pay by card once a driver is assigned. Card payments are handled by the fleet’s payment processor; this site does not store your full card number.</p>
    <h2 className={h2}>Cancellations and no-shows</h2>
    <p className={p}>Cancelling before a driver is assigned is free. After a driver is assigned, or if you are not at the pickup point, the cancellation or no-show fee shown with your price may be charged.</p>
    <h2 className={h2}>Refunds</h2>
    <p className={p}>If you were charged in error or a ride did not go as booked, contact {name}. Refunds are returned to the card that paid.</p>
    <h2 className={h2}>During the ride</h2>
    <p className={p}>Be at the pickup point on time, wear a seat belt and follow the driver’s reasonable safety instructions. A driver may refuse or end a ride if it is unsafe to continue.</p>
    <h2 className={h2}>Your account</h2>
    <p className={p}>Keep your password to yourself. You are responsible for rides booked from your account.</p>
    <h2 className={h2}>Questions</h2>
    <p className={p}>See <Link href="/help" className={link}>Help</Link> for how to reach {name}, and <Link href="/privacy" className={link}>Privacy</Link> for how your information is used.</p>
  </RiderPage>
}

export async function PrivacyPage() {
  const fleet = await getPublicFleet()
  const name = fleet?.name || 'the fleet'
  return <RiderPage title="Privacy">
    <p className={p}>This page explains what {name} collects when you book a ride here and what it is used for.</p>
    <h2 className={h2}>What is collected</h2>
    <p className={p}>Your name and email address, and a phone number if you give one. The pickup and destination you enter, the time of the ride and its price. Messages, ratings and reports you send about a ride.</p>
    <h2 className={h2}>Location</h2>
    <p className={p}>If you allow it, your device’s location is used to set your pickup point. During a ride, the trip’s location is recorded so the fleet can dispatch, support and resolve problems. While a driver is assigned to your ride, you see their approximate position on the map. {fleet?.locationDays ? `Precise trip locations are deleted after ${fleet.locationDays} days.` : 'Precise trip locations are kept only for a limited time.'}</p>
    <h2 className={h2}>Payment</h2>
    <p className={p}>Card payments are handled by the fleet’s payment processor. This site keeps the card brand, last four digits and expiry of a saved card, and never your full card number.</p>
    <h2 className={h2}>Who sees it</h2>
    <p className={p}>{name}’s staff see what they need for their job: dispatchers see ride details, your driver sees your name and the pickup and destination, finance staff see payments. Your information is not sold.</p>
    <h2 className={h2}>Services used to run the site</h2>
    <p className={p}>Addresses you type are sent to a map search service to find places and routes, and map tiles are loaded from a map provider. Emails about your rides and your password are sent through an email provider.</p>
    <h2 className={h2}>Cookies</h2>
    <p className={p}>One cookie keeps you signed in. Your browser also remembers a ride in progress so you can come back to it. There are no advertising cookies.</p>
    <h2 className={h2}>Your choices</h2>
    <p className={p}>You can remove a saved card from your <Link href="/account" className={link}>account</Link> at any time. To see, correct or delete your information, contact {name} using the details on the <Link href="/help" className={link}>Help</Link> page.</p>
  </RiderPage>
}
