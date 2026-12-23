import { addDays, fmtDate } from './format'
import type { Departure, GalleryImage, ItineraryDay } from './types'

/** True when this date has its own day-by-day plan (migration 011). Otherwise it uses the trip's usual one. */
export const hasOwnPlan = (d?: Pick<Departure, 'itinerary'> | null) => !!d?.itinerary?.length

/** The plan to show for a date: its own, else the trip's. */
export const planFor = (trip: { itinerary: ItineraryDay[] }, d?: Pick<Departure, 'itinerary'> | null): ItineraryDay[] =>
  hasOwnPlan(d) ? d!.itinerary! : trip.itinerary

/** Photos of one day. Trip plans have a single `image`; departure plans have `images` with captions. */
export const dayImages = (d: ItineraryDay): GalleryImage[] =>
  d.images?.length ? d.images : d.image ? [{ src: d.image, caption: '' }] : []

/** Plan days as the website and the PDF show them, with real dates when the departure date is known. */
export function showDays(days: ItineraryDay[], departDate?: string, date: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' }) {
  return days.map((d, i) => ({
    n: i + 1,
    date: departDate ? fmtDate(addDays(departDate, i), date) : undefined,
    title: d.title || 'Details coming soon',
    text: d.description || d.text || '',
    highlights: d.highlights,
    meals: d.meals,
    stay: d.stay,
    travel: d.travel,
    images: dayImages(d),
  }))
}

/* ───────────── the admin form ───────────── */
export type PlanDayForm = { title: string; description: string; stay: string; meals: string; travel: string; highlights: string; images: GalleryImage[] }
export const blankDay = (): PlanDayForm => ({ title: '', description: '', stay: '', meals: '', travel: '', highlights: '', images: [] })
export const toForm = (d: ItineraryDay): PlanDayForm => ({
  title: d.title ?? '', description: d.description ?? d.text ?? '', stay: d.stay ?? '', meals: d.meals ?? '', travel: d.travel ?? '',
  highlights: (d.highlights ?? []).join('\n'), images: dayImages(d).map((g) => ({ src: g.src, caption: g.caption ?? '' })),
})
export const isBlankDay = (d: PlanDayForm) => !(d.title + d.description + d.stay + d.meals + d.travel + d.highlights).trim() && !d.images.length
