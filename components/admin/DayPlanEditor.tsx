'use client'
import { useRef, useState } from 'react'
import { Icon } from '@/components/Icons'
import { blankDay, isBlankDay, toForm, type PlanDayForm } from '@/lib/day-plan'
import { addDays, fmtDate } from '@/lib/format'
import type { ItineraryDay } from '@/lib/types'
import { GalleryEditor } from './GalleryEditor'

export type PlanSource = { label: string; days: ItineraryDay[] }
type Day = PlanDayForm & { key: number }

/**
 * The day-by-day plan of one departure. Off = the date uses the trip's usual plan.
 * Posts JSON under `plan_json` ("[]" when off).
 */
export function DayPlanEditor({ initial, usual, others, nights, date, onBusy }: { initial: ItineraryDay[]; usual: ItineraryDay[]; others: PlanSource[]; nights?: number; date?: string; onBusy?: (uploading: boolean) => void }) {
  const seq = useRef(0)
  const keyed = (d: PlanDayForm): Day => ({ ...d, key: ++seq.current })
  const [days, setDays] = useState<Day[]>(() => initial.map((d, i) => ({ ...toForm(d), key: -1 - i })))
  const [open, setOpen] = useState<number | null>(null)
  const uploading = useRef(new Set<number>())

  const start = (list: PlanDayForm[]) => { const l = list.map(keyed); setDays(l); setOpen(l[0]?.key ?? null) }
  const upd = (key: number, v: Partial<PlanDayForm>) => setDays((l) => l.map((d) => (d.key === key ? { ...d, ...v } : d)))
  const move = (i: number, by: number) => setDays((l) => { const j = i + by; if (j < 0 || j >= l.length) return l; const c = [...l]; [c[i], c[j]] = [c[j], c[i]]; return c })
  const busy = (key: number, on: boolean) => { if (on) uploading.current.add(key); else uploading.current.delete(key); onBusy?.(uploading.current.size > 0) }
  const remove = (d: Day) => {
    if (!isBlankDay(d) && !window.confirm('Remove this day and everything in it?')) return
    busy(d.key, false); setDays((l) => l.filter((x) => x.key !== d.key))
  }
  const add = () => { const d = keyed(blankDay()); setDays((l) => [...l, d]); setOpen(d.key) }
  const off = () => {
    if (!window.confirm("Remove this date's own plan? The website will show the trip's usual plan instead (after you save).")) return
    uploading.current.clear(); onBusy?.(false); setDays([])
  }
  const want = nights === undefined ? 0 : nights + 1
  const dayDate = (i: number) => (date ? fmtDate(addDays(date, i), { weekday: 'short', day: 'numeric', month: 'short' }) : '')

  return (
    <fieldset className="ad-cab ad-plan" id="plan"
      onKeyDown={(e) => { if (e.key === 'Enter' && e.target instanceof HTMLInputElement) e.preventDefault() /* Enter in a day must not save a half-written plan */ }}>
      <legend>Day-by-day plan for this date</legend>
      <input type="hidden" name="plan_json" value={JSON.stringify(days.map(({ key: _k, ...d }) => d))} />
      {days.length === 0 ? (
        <>
          <p className="hint" style={{ marginTop: 0 }}>
            {usual.length ? <>Right now this date shows the trip&apos;s usual {usual.length}-day plan. Give it its own plan to set the places, hotel and photos for each day.</> : <>Add where the group goes each day, the hotel they stay in, and photos of the places.</>}
          </p>
          <div className="ad-plan-start">
            {usual.length > 0 && <button type="button" className="btn b-ghost" onClick={() => start(usual.map(toForm))}><Icon name="copy" size={16} />Start from the usual plan</button>}
            <button type="button" className="btn b-ghost" onClick={() => start(Array.from({ length: Math.max(1, want) }, blankDay))}><Icon name="plus" size={16} />Write a new plan</button>
            {others.length > 0 && (
              <select className="inp sm" aria-label="Copy the plan from another date" value="" onChange={(e) => { const s = others[Number(e.target.value)]; if (s) start(s.days.map(toForm)) }}>
                <option value="">Copy from another date…</option>
                {others.map((o, i) => <option key={i} value={i}>{o.label}</option>)}
              </select>
            )}
          </div>
        </>
      ) : (
        <>
          <p className="hint" style={{ marginTop: 0 }}>Shown on the trip page and in the itinerary PDF for this date only. Open a day to fill it in.</p>
          {days.map((d, i) => {
            const isOpen = open === d.key
            const sum = [d.stay && `Hotel: ${d.stay}`, d.images.length ? `${d.images.length} photo${d.images.length > 1 ? 's' : ''}` : ''].filter(Boolean).join(' · ')
            const id = `pd-${d.key}`
            return (
              <div key={d.key} className={'ad-day' + (isOpen ? ' open' : '')}>
                <div className="ad-day-top">
                  <button type="button" className="ad-day-sum" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : d.key)}>
                    <span className="n">Day {i + 1}</span>
                    <span className="t"><b>{d.title || (isBlankDay(d) ? 'Not filled in yet' : 'No title yet')}</b><small>{[dayDate(i), sum].filter(Boolean).join(' · ')}</small></span>
                    <span className="e">{isOpen ? 'Close' : 'Edit'}</span>
                  </button>
                  <button type="button" className="btn b-ghost sm" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move day ${i + 1} earlier`}><Icon name="up" size={14} /></button>
                  <button type="button" className="btn b-ghost sm" onClick={() => move(i, 1)} disabled={i === days.length - 1} aria-label={`Move day ${i + 1} later`}><Icon name="down" size={14} /></button>
                  <button type="button" className="btn b-danger sm" onClick={() => remove(d)} aria-label={`Remove day ${i + 1}`}><Icon name="close" size={14} /></button>
                </div>
                {/* kept mounted while closed, so photo uploads carry on in the background */}
                <div className="ad-day-body" hidden={!isOpen}>
                  <div className="fld"><label className="l" htmlFor={id + 't'}>Title</label><input id={id + 't'} className="inp" value={d.title} maxLength={140} onChange={(e) => upd(d.key, { title: e.target.value })} placeholder="Pokhara sightseeing and boating" /></div>
                  <div className="g3">
                    <div className="fld"><label className="l" htmlFor={id + 's'}>Hotel for the night</label><input id={id + 's'} className="inp" value={d.stay} maxLength={120} onChange={(e) => upd(d.key, { stay: e.target.value })} placeholder="Hotel Middle Path, Pokhara" /></div>
                    <div className="fld"><label className="l" htmlFor={id + 'm'}>Meals</label><input id={id + 'm'} className="inp" value={d.meals} maxLength={60} onChange={(e) => upd(d.key, { meals: e.target.value })} placeholder="Breakfast, dinner" /></div>
                    <div className="fld"><label className="l" htmlFor={id + 'r'}>Travel</label><input id={id + 'r'} className="inp" value={d.travel} maxLength={120} onChange={(e) => upd(d.key, { travel: e.target.value })} placeholder="6 h drive, 200 km" /></div>
                  </div>
                  <div className="fld"><label className="l" htmlFor={id + 'h'}>Places to visit (one per line)</label><textarea id={id + 'h'} className="inp" rows={3} value={d.highlights} onChange={(e) => upd(d.key, { highlights: e.target.value })} placeholder={'Phewa Lake\nDavis Falls\nSarangkot sunrise'} /></div>
                  <div className="fld"><label className="l" htmlFor={id + 'd'}>What happens that day</label><textarea id={id + 'd'} className="inp" rows={5} value={d.description} maxLength={4000} onChange={(e) => upd(d.key, { description: e.target.value })} placeholder="Wake up early for the sunrise, then breakfast at the hotel…" /></div>
                  <label className="l">Photos of the places and the hotel</label>
                  <GalleryEditor initial={d.images} onChange={(images) => upd(d.key, { images })} onBusy={(on) => busy(d.key, on)} />
                </div>
              </div>
            )
          })}
          <div className="ad-plan-start">
            <button type="button" className="btn b-ghost" onClick={add} disabled={days.length >= 31}><Icon name="plus" size={16} />Add a day</button>
            <button type="button" className="btn b-ghost" onClick={off}>Use the usual plan instead</button>
          </div>
          {want > 0 && days.length !== want && <p className="hint">This trip is {want} days long, but the plan has {days.length}.</p>}
        </>
      )}
    </fieldset>
  )
}
