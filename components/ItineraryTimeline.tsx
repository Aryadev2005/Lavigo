'use client'
import Image from 'next/image'
import { useEffect, useState } from 'react'
import type { GalleryImage } from '@/lib/types'
import { DEP_EVENT } from './depEvent'
import { Icon } from './Icons'

export type TimelineDay = {
  n: number
  date?: string
  title: string
  text: string
  highlights?: string[]
  meals?: string
  stay?: string
  travel?: string
  images?: GalleryImage[]
}
/** The plan for one departure date. `href` downloads that date's own itinerary. */
export type TimelinePlan = { id: string; label: string; href?: string; days: TimelineDay[] }

/** With several plans, buttons switch between dates, and picking a date in the booking form switches too. Day-by-day as an expandable timeline, with "Expand all". Each day's summary line (meals/stay/travel) shows at a glance. */
export function ItineraryTimeline({ plans }: { plans: TimelinePlan[] }) {
  const [planId, setPlanId] = useState(plans[0]?.id)
  useEffect(() => {
    const on = (e: Event) => setPlanId((e as CustomEvent<string>).detail)
    window.addEventListener(DEP_EVENT, on)
    return () => window.removeEventListener(DEP_EVENT, on)
  }, [])
  const plan = plans.find((p) => p.id === planId) ?? plans[0]
  const days = plan?.days ?? []
  const [open, setOpen] = useState<Set<number>>(new Set())
  const allOpen = days.length > 0 && days.every((d) => open.has(d.n))
  const toggle = (n: number) => setOpen((s) => { const c = new Set(s); if (c.has(n)) c.delete(n); else c.add(n); return c })
  const toggleAll = () => setOpen(allOpen ? new Set() : new Set(days.map((d) => d.n)))

  return (
    <div className="it-tl">
      <div className="it-tl-head">
        <h2 className="m-h3">Day by day</h2>
        <button type="button" className="m-btn-line" onClick={toggleAll}>{allOpen ? 'Collapse all' : 'Expand all'}</button>
      </div>
      {plans.length > 1 && (
        <div className="it-tl-dates" role="group" aria-label="Plan for departure">
          {plans.map((p) => <button key={p.id} type="button" aria-pressed={p.id === plan.id} className={p.id === plan.id ? 'on' : undefined} onClick={() => setPlanId(p.id)}>{p.label}</button>)}
        </div>
      )}
      {days.map((d) => {
        const pics = d.images ?? []
        const isOpen = open.has(d.n)
        const at = [d.meals && `Meals: ${d.meals}`, d.stay && `Stay: ${d.stay}`, d.travel && `Travel: ${d.travel}`].filter(Boolean).join(' · ')
        return (
          <div className={'it-tl-day' + (isOpen ? ' open' : '')} key={d.n}>
            <button type="button" className="it-tl-sum" aria-expanded={isOpen} onClick={() => toggle(d.n)}>
              <span className="it-tl-n">{d.n}</span>
              <span className="it-tl-meta">
                <b>Day {d.n}{d.date ? ` · ${d.date}` : ''} · {d.title}</b>
                {at && <small>{at}</small>}
              </span>
              <span className="it-tl-chev"><Icon name="down" size={18} /></span>
            </button>
            {isOpen && (
              <div className="it-tl-body">
                {pics.length === 1 && !pics[0].caption && <div className="it-tl-pic"><Image src={pics[0].src} alt={d.title} fill sizes="(max-width:900px) 100vw, 320px" style={{ objectFit: 'cover' }} /></div>}
                <div className="it-tl-text">
                  {d.text && d.text.split(/\n{2,}/).map((p, i) => <p key={i}>{p}</p>)}
                  {d.highlights && d.highlights.length > 0 && <ul className="it-tl-hi">{d.highlights.map((h) => <li key={h}>{h}</li>)}</ul>}
                  {(pics.length > 1 || pics[0]?.caption) && (
                    <div className="it-tl-pics">
                      {pics.map((g, i) => (
                        <figure key={g.src + i}>
                          <a href={g.src} target="_blank" rel="noopener"><Image src={g.src} alt={g.caption || `${d.title}, photo ${i + 1}`} fill sizes="(max-width:700px) 50vw, 240px" style={{ objectFit: 'cover' }} /></a>
                          {g.caption && <figcaption>{g.caption}</figcaption>}
                        </figure>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )
      })}
      {plan?.href && plans.length > 1 && <a className="m-btn-line it-tl-dl" href={plan.href} target="_blank" rel="noopener"><Icon name="download" size={18} />Itinerary for {plan.label}</a>}
    </div>
  )
}
