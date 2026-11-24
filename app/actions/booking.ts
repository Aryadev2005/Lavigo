'use server'

import { headers } from 'next/headers'
import { createHash } from 'node:crypto'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { adminClient, writesConfigured } from '@/lib/supabase'
import { ADVANCE, CHILD_FACTOR, CHILD_MAX_AGE, HOLD_HOURS, IP_MAX_HOLDS, IP_MAX_SEATS, MAX_ONLINE_TRAVELLERS } from '@/lib/config'
import { bookingUrl } from '@/lib/booking-key'
import { SUPABASE_SERVICE } from '@/lib/env'
import { ageOn } from '@/lib/age'
import { getCustomer, saveProfile } from '@/lib/customer'
import type { Gender, Passenger, TicketBy } from '@/lib/types'

export type ReserveState = { error?: string }

/** The visitor's IP address (set by Vercel, not by the browser), hashed so we never store the raw address. */
async function ipHash(): Promise<string | null> {
  const h = await headers()
  const ip = (h.get('x-real-ip') || h.get('x-forwarded-for')?.split(',')[0] || '').trim()
  return ip ? createHash('sha256').update(`lavigo:${SUPABASE_SERVICE ?? ''}:${ip}`).digest('hex').slice(0, 32) : null
}
const noColumn = (e: { code?: string; message?: string } | null) => Boolean(e && (e.code === '42703' || e.code === 'PGRST204' || /client_ip_hash/.test(e.message || '')))

function cleanPhone(raw: string) {
  let d = raw.replace(/\D/g, '')
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2)
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1)
  return d
}

const MESSAGES: Record<string, string> = {
  departure_closed: 'Bookings for this departure are closed. Please message us on WhatsApp.',
  departure_past: 'This departure has already left. Please pick another date.',
  too_many_holds: 'You already have two bookings waiting for payment. Please complete or cancel those first, or message us on WhatsApp.',
  rate_limited: 'Too many attempts from this number. Please try again later or message us on WhatsApp.',
  bad_phone: 'Please enter a valid 10-digit mobile number.',
  bad_name: 'Please enter your full name.',
  bad_travellers: 'Travellers must be between 1 and 20.',
  bad_gender: 'Please choose male or female for every traveller.',
  bad_ticket_by: 'Please choose who books the train or flight tickets.',
  departure_not_found: 'That departure is no longer available.',
  bad_dob: 'Please enter a real date of birth for every traveller.',
  adult_required: `At least one traveller must be an adult (over ${CHILD_MAX_AGE}).`,
}

export async function reserveSeats(_prev: ReserveState, fd: FormData): Promise<ReserveState> {
  // honeypot: real people never fill this hidden field
  if (String(fd.get('website') || '').trim()) return { error: 'Something went wrong. Please try again.' }
  if (!writesConfigured) return { error: 'Online booking is not switched on yet. Please message us on WhatsApp to book.' }

  // No account needed. If the visitor happens to be signed in, the booking is still linked to them.
  const me = await getCustomer().catch(() => null)

  const departureId = String(fd.get('departure_id') || '')
  const phone = cleanPhone(String(fd.get('phone') || ''))
  const email = me?.email || String(fd.get('email') || '').trim().toLowerCase().slice(0, 120)
  const names = fd.getAll('pax_name').map((v) => String(v).trim().replace(/\s+/g, ' ').slice(0, 80))
  const genders = fd.getAll('pax_gender').map((v) => String(v))
  const dobs = fd.getAll('pax_dob').map((v) => String(v).trim())
  const ticketBy: TicketBy = fd.get('ticket_by') === 'self' ? 'self' : 'agency'
  const fromCity = ticketBy === 'agency' ? String(fd.get('from_city') || '').trim().slice(0, 60) : ''

  if (!departureId) return { error: 'Please choose a departure date.' }
  if (!names.length || genders.length !== names.length) return { error: MESSAGES.bad_travellers }
  if (names.length > MAX_ONLINE_TRAVELLERS) return { error: `Online bookings are for up to ${MAX_ONLINE_TRAVELLERS} travellers. For a bigger group, please message us on WhatsApp.` }
  if (names.some((x) => x.length < 2)) return { error: 'Please enter the full name of every traveller.' }
  if (genders.some((g) => g !== 'male' && g !== 'female')) return { error: MESSAGES.bad_gender }
  const todayIso = new Date().toISOString().slice(0, 10)
  if (dobs.length !== names.length || dobs.some((d) => !/^\d{4}-\d{2}-\d{2}$/.test(d) || d > todayIso || d < '1910-01-01')) return { error: MESSAGES.bad_dob }
  if (ticketBy === 'agency' && fromCity.length < 2) return { error: 'Tell us which city you are travelling from, so we can book your tickets.' }
  if (!/^[6-9]\d{9}$/.test(phone)) return { error: MESSAGES.bad_phone }
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { error: 'That email address does not look right.' }

  const passengers: Passenger[] = names.map((name, i) => ({ name, gender: genders[i] as Gender, dob: dobs[i] }))
  const sb = adminClient()

  // Abuse guard on top of the per-phone limits in the database: one connection can't block lots of
  // seats with made-up numbers. Skipped until migration 010 adds the column.
  const ip = await ipHash()
  if (ip) {
    const { data: mine, error: ipErr } = await sb.from('bookings').select('travellers')
      .eq('client_ip_hash', ip).eq('status', 'held').gt('hold_expires_at', new Date().toISOString())
    if (!ipErr && mine) {
      const seats = mine.reduce((t, r) => t + Number(r.travellers || 0), 0)
      if (mine.length >= IP_MAX_HOLDS || seats + passengers.length > IP_MAX_SEATS)
        return { error: 'There are already several unpaid bookings from your connection. Please confirm those on WhatsApp first, or message us to book.' }
    } else if (ipErr && !noColumn(ipErr)) console.error('ip check failed', ipErr.message)
  }
  let { data, error } = await sb.rpc('create_hold_v3', {
    p_departure: departureId,
    p_user: me?.id ?? null,
    p_phone: phone,
    p_email: email || null,
    p_passengers: passengers,
    p_ticket_by: ticketBy,
    p_from_city: fromCity || null,
    p_hold_minutes: HOLD_HOURS * 60,
    p_child_max_age: CHILD_MAX_AGE,
    p_child_factor: CHILD_FACTOR,
  })
  const missing = (e: typeof error) => Boolean(e && (e.code === 'PGRST202' || /could not find the function/i.test(e.message)))
  // Guest booking before migration 010: create_hold_v3 still insists on an account, so hold the seats
  // with v2 and save the dates of birth and child pricing here instead.
  if (!me && error && /sign_in_required/.test(error.message)) {
    const { data: dep } = await sb.from('departures').select('depart_date,price').eq('id', departureId).maybeSingle()
    if (!dep) return { error: MESSAGES.departure_not_found }
    const kid = (p: Passenger) => (ageOn(p.dob, dep.depart_date) ?? 99) <= CHILD_MAX_AGE
    if (passengers.every(kid)) return { error: MESSAGES.adult_required }
    ;({ data, error } = await sb.rpc('create_hold_v2', {
      p_departure: departureId,
      p_phone: phone,
      p_email: email || null,
      p_passengers: passengers,
      p_ticket_by: ticketBy,
      p_from_city: fromCity || null,
      p_hold_minutes: HOLD_HOURS * 60,
    }))
    if (!error && data) {
      const total = Math.round(passengers.reduce((t, p) => t + Number(dep.price) * (kid(p) ? CHILD_FACTOR : 1), 0))
      await sb.from('bookings').update({ passengers, amount_total: total, amount_advance: Math.round(total * ADVANCE) }).eq('id', (data as { id: string }).id)
    }
  }
  // Before migration 008 there is no create_hold_v3 (no accounts or ages in the database yet): use v2.
  if (missing(error)) ({ data, error } = await sb.rpc('create_hold_v2', {
    p_departure: departureId,
    p_phone: phone,
    p_email: email || null,
    p_passengers: passengers,
    p_ticket_by: ticketBy,
    p_from_city: fromCity || null,
    p_hold_minutes: HOLD_HOURS * 60,
  }))

  // Before migration 005 is run there is no create_hold_v2: fall back to the original
  // function and keep the travellers, genders and ticket choice in the notes field.
  if (missing(error)) {
    const label = (p: Passenger) => `${p.name} (${p.gender === 'male' ? 'Male' : 'Female'})`
    const notes = [
      `Travellers: ${passengers.map(label).join(', ')}`,
      ticketBy === 'agency' ? `Tickets: Lavigo to book from ${fromCity}` : 'Tickets: booking own',
    ].join(' · ').slice(0, 1000)
    ;({ data, error } = await sb.rpc('create_hold', {
      p_departure: departureId,
      p_name: passengers[0].name,
      p_phone: phone,
      p_email: email || null,
      p_travellers: passengers.length,
      p_others: notes,
      p_hold_minutes: HOLD_HOURS * 60,
    }))
  }

  if (error) {
    const m = error.message || ''
    const seats = m.match(/not_enough_seats:(\d+)/)
    if (seats) {
      const n = Number(seats[1])
      return { error: n > 0 ? `Only ${n} seat${n > 1 ? 's' : ''} left on this date. Please reduce the number of travellers.` : 'Sorry, this departure just sold out.' }
    }
    const key = Object.keys(MESSAGES).find((k) => m.includes(k))
    if (key) return { error: MESSAGES[key] }
    console.error('create_hold failed', m)
    return { error: 'Could not hold your seats. Please try again or message us on WhatsApp.' }
  }

  const code = (data as { code: string }).code
  if (ip) await sb.from('bookings').update({ client_ip_hash: ip }).eq('code', code).then(({ error: e }) => { if (e && !noColumn(e)) console.error('ip save failed', e.message) })
  if (me && !me.name) await saveProfile({ id: me.id, email: me.email, name: names[0] })
  revalidatePath('/', 'layout') // refresh seat counts everywhere
  redirect(bookingUrl(code))
}
