import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Art } from '@/components/Art'
import { BookingForm } from '@/components/BookingForm'
import { EnquiryForm } from '@/components/EnquiryForm'
import { ReviewCard, Stars } from '@/components/Reviews'
import { GalleryGrid } from '@/components/Gallery'
import { Icon, WhatsAppGlyph } from '@/components/Icons'
import { ItineraryTimeline } from '@/components/ItineraryTimeline'
import { JsonLd } from '@/components/JsonLd'
import { SectionTabs } from '@/components/SectionTabs'
import { seatLabel, tripChips } from '@/components/TripCard'
import { ADVANCE, BUSINESS, CHILD_FACTOR, GST, HOLD_HOURS, SITE_URL } from '@/lib/config'
import { getReviews, reviewStats } from '@/lib/content'
import { getDestinations, getTripBySlug, getTrips } from '@/lib/data'
import { absUrl, pageMeta, snippet } from '@/lib/seo'
import { hasOwnPlan, planFor, showDays } from '@/lib/day-plan'
import { fmtDate, inr } from '@/lib/format'
import type { Departure, GalleryImage } from '@/lib/types'
import { TIER_LABEL, stars } from '@/lib/stays'
import { waLink } from '@/lib/whatsapp'

export const revalidate = 60

export async function generateStaticParams() {
  try { return (await getTrips()).map((t) => ({ slug: t.slug })) } catch (e) { console.error('generateStaticParams: skipping prebuild of trips', e); return [] } // pages then render on first visit
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const trip = await getTripBySlug((await params).slug)
  if (!trip) return {}
  const dep = trip.departures[0]
  // Search snippets cut off around 155 characters, so the facts people compare on (length, start city,
  // price, date) come first and the story only fills what is left.
  const facts = `${trip.nights}N/${trip.nights + 1}D group trip${dep ? ` from ${dep.start_city}` : ''}` + (dep ? `, ${inr(dep.price)} per person incl. GST. Next departure ${fmtDate(dep.depart_date, { day: 'numeric', month: 'short', year: 'numeric' })}.` : '.')
  const about = (trip.summary || (trip.story ?? '').trim().split(/\n{2,}/)[0] || trip.route || '').trim()
  const desc = snippet(`${facts} ${about}`)
  return pageMeta({ title: trip.title, description: desc, path: `/trips/${trip.slug}`, image: trip.image, imageAlt: trip.title })
}

export default async function TripPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const [trip, dests] = await Promise.all([getTripBySlug(slug), getDestinations()])
  if (!trip) notFound()
  const reviews = await getReviews(6, trip.id)
  const rStats = reviewStats(reviews)
  const dest = dests.find((d) => d.slug === trip.destination?.slug)
  const dep = trip.departures[0]
  const url = `${SITE_URL}/trips/${trip.slug}`
  const wa = waLink(`Hi Lavigo, I have a question about the ${trip.title}.`)
  const chips = tripChips(trip.inclusions)
  const cities = [...new Set(trip.departures.map((d) => d.start_city))]
  const startLine = cities.length ? `starts from ${cities.join(', ')}` : 'dates coming soon'
  // the trip's own hotels and cars (set in Admin → Trips) win; otherwise the destination's lists
  const hotels = trip.hotels?.length ? trip.hotels : dest?.hotels ?? []
  const cars = trip.cars?.length ? trip.cars : dest?.cars ?? []
  // the owner's uploaded PDF if there is one, else the itinerary the website prints
  // (a date with its own day-by-day plan always prints that plan, never the general PDF)
  const pdfFor = (d?: Departure) => (!hasOwnPlan(d) && trip.itinerary_pdf) || `/trips/${trip.slug}/itinerary?dl=1${d ? `&dep=${d.id}` : ''}`
  const itineraryHref = pdfFor(dep)

  // The trip's own gallery wins; otherwise the destination's photos fill the grid.
  const own = (trip.gallery ?? []).filter((g) => g?.src)
  const pool = own.length ? own : dest?.gallery ?? []
  const photos: GalleryImage[] = [
    ...(trip.image ? [{ src: trip.image, caption: trip.title }] : []),
    ...pool.filter((g) => g.src !== trip.image),
  ]

  // Story content (migration 007). Absent on a database that hasn't run it yet, or just empty.
  const story = (trip.story ?? '').trim()
  const storyParas = story ? story.split(/\n{2,}/).filter(Boolean) : []
  const highlights = (trip.highlights ?? []).filter(Boolean)
  const places = (trip.places ?? []).filter((p) => p?.name)
  const goodToKnow = (trip.good_to_know ?? []).filter((g) => g?.title && g?.text)
  const thingsToCarry = (trip.things_to_carry ?? []).filter(Boolean)
  const placeName = trip.destination?.name ?? dest?.name ?? trip.title
  // The usual plan borrows gallery photos for days without one; a date's own plan only shows its own photos.
  const daysFor = (d?: Departure) => showDays(planFor(trip, d), d?.depart_date).map((x, i) =>
    (x.images.length || hasOwnPlan(d) || !pool[i] ? x : { ...x, images: [{ src: pool[i].src, caption: '' }] }))
  // one plan for every date unless the owner wrote a separate one for some date
  const plans = trip.departures.some(hasOwnPlan)
    ? trip.departures.map((d) => ({ id: d.id, label: fmtDate(d.depart_date, { day: 'numeric', month: 'short', year: 'numeric' }), href: pdfFor(d), days: daysFor(d) }))
    : [{ id: dep?.id ?? 'usual', label: '', days: daysFor(dep) }]
  const mainPlan = trip.itinerary.length ? trip.itinerary : planFor(trip, dep)

  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'TouristTrip',
      '@id': `${url}#trip`,
      name: trip.title,
      description: trip.summary,
      url,
      image: photos.length ? photos.slice(0, 6).map((g) => absUrl(g.src)) : undefined,
      touristType: 'Group travellers',
      provider: { '@id': `${SITE_URL}/#agency` },
      itinerary: { '@type': 'ItemList', itemListElement: mainPlan.map((d, i) => ({ '@type': 'ListItem', position: i + 1, name: d.title, description: d.description || d.text })) },
      offers: trip.departures.map((d) => ({
        '@type': 'Offer',
        url,
        price: d.price,
        priceCurrency: 'INR',
        availability: d.seats_left > 0 ? 'https://schema.org/InStock' : 'https://schema.org/SoldOut',
        description: `Departure ${d.depart_date} from ${d.start_city}`,
      })),
    },
    { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: trip.faqs.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) },
    {
      '@context': 'https://schema.org', '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_URL },
        trip.destination
          ? { '@type': 'ListItem', position: 2, name: trip.destination.name, item: `${SITE_URL}/destinations/${trip.destination.slug}` }
          : { '@type': 'ListItem', position: 2, name: 'Group trips', item: `${SITE_URL}/trips` },
        { '@type': 'ListItem', position: 3, name: trip.title, item: url },
      ],
    },
  ]

  return (
    <div className={'m-page' + (dep ? ' has-bar' : '')}>
      {jsonLd.map((d, i) => <JsonLd key={i} data={d} />)}

      <div className="m-wrap" style={{ paddingTop: 18 }}>
        <nav className="m-crumbs" aria-label="Breadcrumb"><Link href="/">Home</Link> › {trip.destination ? <Link href={`/destinations/${trip.destination.slug}`}>{trip.destination.name}</Link> : <Link href="/trips">Group trips</Link>} › {trip.title}</nav>
        <div className="m-td-head">
          <div>
            <div className="m-chips" style={{ marginBottom: 8 }}>
              <span className="m-chip-ink">{trip.nights}N / {trip.nights + 1}D</span>
              <span className="m-chip-lav">Group trip · {startLine}</span>
              {dep && <span className={'m-seat' + (dep.seats_left === 0 ? ' sold' : '')}>{seatLabel(dep.seats_left, dep.seats_total)}</span>}
            </div>
            <h1 className="m-td-h">{trip.title}</h1>
            <p className="m-muted2" style={{ marginTop: 6 }}>{trip.route}</p>
          </div>
          <div className="td-acts">
            <a href={itineraryHref} target="_blank" rel="noopener" className="m-btn-line"><Icon name="download" size={18} />Download itinerary</a>
            <a href={wa} target="_blank" rel="noopener" className="m-btn-line"><WhatsAppGlyph size={16} />Ask about this trip</a>
          </div>
        </div>
        {photos.length > 0
          ? <GalleryGrid images={photos} label={trip.title} />
          : <div className="m-gal-art"><Art theme={trip.destination?.theme ?? ['#3A0CA3', '#4CC9F0', '#F1FAEE']} h={300} id={trip.slug} /></div>}
      </div>

      <SectionTabs items={[
        ...(storyParas.length ? [{ id: 'story', label: 'Story' }] : []),
        { id: 'itinerary', label: 'Itinerary' },
        ...(places.length ? [{ id: 'places', label: 'Places' }] : []),
        ...(goodToKnow.length ? [{ id: 'good-to-know', label: 'Good to know' }] : []),
        { id: 'stays', label: 'Hotels & cars' },
        { id: 'reviews', label: 'Reviews' },
        { id: 'book', label: 'Book now' },
      ]} />

      <div className="m-wrap m-td">
        <div className="m-td-main">
          <div className="m-card m-pad">
            <p style={{ lineHeight: 1.6 }}>{trip.summary}</p>
            <div className="m-facts">
              <div><Icon name="calendar" size={22} /><small>Duration</small><b>{trip.nights} nights, {trip.nights + 1} days</b></div>
              {chips.meals && <div><Icon name="meal" size={22} /><small>Meals</small><b>{chips.meals}</b></div>}
              {chips.travel && <div><Icon name="bus" size={22} /><small>Travel</small><b>{chips.travel}</b></div>}
              {dep && <div><Icon name="pin" size={22} /><small>Starts from</small><b>{cities.join(', ')}</b></div>}
              {dep && <div><Icon name="group" size={22} /><small>Group size</small><b>{dep.seats_total} seats</b></div>}
            </div>
          </div>

          {storyParas.length > 0 && (
            <div className="m-card m-pad" id="story">
              <h2 className="m-h3">The story of {placeName}</h2>
              <p className="m-story-lead">{storyParas[0]}</p>
              {storyParas.slice(1).map((para, i) => <p key={i} className="m-story-p">{para}</p>)}
            </div>
          )}

          {highlights.length > 0 && (
            <div className="m-card m-pad">
              <h2 className="m-h3">Trip highlights</h2>
              <div className="m-hi-chips">
                {highlights.map((h) => <span key={h} className="m-hi-chip"><Icon name="compass" size={16} />{h}</span>)}
              </div>
            </div>
          )}

          <div className="m-card m-pad" id="itinerary">
            <ItineraryTimeline plans={plans} />
          </div>

          {places.length > 0 && (
            <div className="m-card m-pad" id="places">
              <h2 className="m-h3">Places you&apos;ll visit</h2>
              <div className="m-places">
                {places.map((p) => (
                  <div className="m-place" key={p.name}>
                    {p.image && <div className="m-place-pic"><Image src={p.image} alt={p.name} fill sizes="(max-width:600px) 100vw, 260px" style={{ objectFit: 'cover' }} /></div>}
                    <b>{p.name}</b>
                    <p>{p.about}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="m-card m-pad m-inc" id="inclusions">
            <div>
              <h2 className="m-h3">Included</h2>
              <ul>{trip.inclusions.map((x) => <li key={x} className="yes">{x}</li>)}</ul>
            </div>
            <div>
              <h2 className="m-h3">Not included</h2>
              <ul>{trip.exclusions.map((x) => <li key={x} className="no">{x}</li>)}</ul>
            </div>
          </div>

          {(hotels.length > 0 || cars.length > 0) && (
            <div className="m-card m-pad" id="stays">
              <h2 className="m-h3">Hotels &amp; cars</h2>
              <p className="m-muted m-sm" style={{ marginTop: 4 }}>The group stays in one of these hotels or a similar one. The exact hotel is confirmed before departure.</p>
              {hotels.length > 0 && (
                <ul className="st-list">
                  {hotels.map((h) => (
                    <li key={h.place + h.name}>
                      {h.image ? <span className="st-pic"><Image src={h.image} alt={h.name} fill sizes="96px" style={{ objectFit: 'cover' }} /></span> : <span className="st-ic"><Icon name="hotel" size={22} /></span>}
                      <div>
                        <b>{h.name}</b>
                        <small>{h.place}{h.stars ? <> · <span className="st-stars" aria-label={`${h.stars} star`}>{stars(h.stars)}</span></> : null}</small>
                        {h.note && <p>{h.note}</p>}
                      </div>
                      <span className={'st-tier ' + h.tier}>{TIER_LABEL[h.tier]}</span>
                    </li>
                  ))}
                </ul>
              )}
              {cars.length > 0 && (
                <>
                  <h3 className="st-h">Cars and coaches</h3>
                  <ul className="st-list st-cars">
                    {cars.map((c) => (
                      <li key={c.name}>
                        {c.image ? <span className="st-pic"><Image src={c.image} alt={c.name} fill sizes="96px" style={{ objectFit: 'cover' }} /></span> : <span className="st-ic sun"><Icon name="car" size={22} /></span>}
                        <div><b>{c.name}</b><small>{c.kind} · {c.seats} seats</small>{c.note && <p>{c.note}</p>}</div>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}

          {goodToKnow.length > 0 && (
            <div className="m-card m-pad" id="good-to-know">
              <h2 className="m-h3">Good to know</h2>
              <div className="m-gtk">
                {goodToKnow.map((g) => (
                  <div className="m-gtk-item" key={g.title}><b>{g.title}</b><p>{g.text}</p></div>
                ))}
              </div>
            </div>
          )}

          {thingsToCarry.length > 0 && (
            <div className="m-card m-pad" id="carry">
              <h2 className="m-h3">Things to carry</h2>
              <ul className="m-carry">{thingsToCarry.map((x) => <li key={x}>{x}</li>)}</ul>
            </div>
          )}

          <div className="m-card m-pad" id="policies">
            <h2 className="m-h3">Booking &amp; payment</h2>
            <ul className="m-bul">
              <li>Seats are held for {HOLD_HOURS} hours after you submit the booking form.</li>
              <li>Pay a {ADVANCE * 100}% advance on WhatsApp to confirm. The balance is due before you travel.</li>
              <li>Prices include {GST * 100}% GST. Children pay {CHILD_FACTOR * 100}% of the adult price.</li>
              <li>Live somewhere else? Choose &quot;Lavigo books them&quot; when you book and we arrange your train or flight to the starting city.</li>
              <li>Cancellations follow our <Link href="/refund-policy">refund policy</Link>.</li>
            </ul>
          </div>

          <div className="m-card m-pad" id="reviews">
            <div className="rv-head">
              <h2 className="m-h3">Reviews</h2>
              {rStats && <span className="rv-score sm"><b>{rStats.avg.toFixed(1)}</b><Stars n={Math.round(rStats.avg)} /><span>{rStats.count}</span></span>}
            </div>
            {reviews.length
              ? <div className="rv-list">{reviews.map((r) => <ReviewCard key={r.id} r={r} showTrip={false} />)}</div>
              : <p className="m-muted m-sm" style={{ marginTop: 6 }}>No reviews for this trip yet. Travelled with us? <Link href="/reviews/new">Review Lavigo</Link>.</p>}
          </div>

          {trip.faqs.length > 0 && (
            <div className="m-card m-pad" id="faqs">
              <h2 className="m-h3">FAQs</h2>
              {trip.faqs.map((f) => <details className="m-faq m-faq-flat" key={f.q}><summary>{f.q}</summary><p>{f.a}</p></details>)}
            </div>
          )}
          <div className="m-card m-pad" id="ask">
            <EnquiryForm kind="trip" trip={{ slug: trip.slug, title: trip.title }} compact title="Ask a question" intro="The owner answers on WhatsApp. Ask about dates, rooms, food, children, anything." />
          </div>
          <p className="m-sm m-muted">Prefer your own dates or a different starting city? <Link href="/plan">Plan a custom trip</Link> or call {BUSINESS.phoneDisplay}.</p>
        </div>

        <aside id="book" className="m-td-side"><div className="m-card sumcard m-book">
          <div className="sumhead"><small>{dep ? 'Starting from' : 'Group trip'}</small><div className="price">{dep ? inr(dep.price) : 'Dates soon'} {dep && <small>per person</small>}</div><small>Includes {GST * 100}% GST · {startLine}</small></div>
          <BookingForm
            whatsappHref={wa}
            departures={trip.departures.map((d) => ({ id: d.id, date: d.depart_date, price: d.price, seatsLeft: d.seats_left, startCity: d.start_city }))}
          />
          <a href={itineraryHref} target="_blank" rel="noopener" className="m-book-dl"><Icon name="download" size={18} />Download the itinerary as PDF</a>
        </div></aside>
      </div>

      {dep && (
        <div className="mbar">
          <div><b>{inr(dep.price)}</b><small>per person · {dep.seats_left === 0 ? 'sold out' : `${dep.seats_left} seats left`}</small></div>
          <a className="m-btn-sun" href="#book">Book now</a>
        </div>
      )}
    </div>
  )
}
