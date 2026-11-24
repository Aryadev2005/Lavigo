import type { Metadata } from 'next'
import { ReviewForm } from '@/components/ReviewForm'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Write a review', robots: { index: false, follow: false } }

export default async function NewReview({ searchParams }: { searchParams: Promise<{ booking?: string }> }) {
  const sp = await searchParams
  const code = (sp.booking || '').toUpperCase()
  // the booking code links the review to the trip for the owner, but nothing about it is shown here
  const booking = /^LVG-[0-9A-Z]{5}$/.test(code) ? code : ''
  const tripTitle = ''
  return (
    <div className="pg">
      <header className="pg-hero pg-hero-sm">
        <div className="m-wrap">
          <p className="lv-eyebrow">Review Lavigo</p>
          <h1 className="pg-h">How was <em>{tripTitle || 'your trip'}?</em></h1>
          <p className="pg-sub">Tell the next group what it was really like: the hotels, the food, the trip leader, the road. Reviews appear on the website once the owner has read them.</p>
        </div>
      </header>
      <section className="m-sec">
        <div className="m-wrap" style={{ maxWidth: 720 }}>
          <ReviewForm name="" booking={booking} />
        </div>
      </section>
    </div>
  )
}
