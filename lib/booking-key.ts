import 'server-only'
import { createHmac, timingSafeEqual } from 'node:crypto'
import { SUPABASE_SERVICE } from './env'

// Booking codes are short (LVG-XXXXX) and could be guessed, so the booking page also needs this
// key, which only the server can make. Links from "Hold my seats" and from My bookings (code +
// phone) carry it. Anyone else who types /booking/LVG-XXXXX is asked for the phone number.
const secret = () => SUPABASE_SERVICE || process.env.BOOKING_LINK_SECRET || ''

export function bookingKey(code: string): string {
  return createHmac('sha256', secret()).update(`booking:${code.toUpperCase()}`).digest('base64url').slice(0, 22)
}

export function checkBookingKey(code: string, key: string | undefined): boolean {
  if (!key || !secret()) return false
  const a = Buffer.from(bookingKey(code))
  const b = Buffer.from(key)
  return a.length === b.length && timingSafeEqual(a, b)
}

export const bookingUrl = (code: string) => `/booking/${code.toUpperCase()}?k=${bookingKey(code)}`
