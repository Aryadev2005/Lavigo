import { redirect } from 'next/navigation'

// Customer accounts are switched off. Bookings are found with the booking code and phone number.
export default function AccountPage() {
  redirect('/my-bookings')
}
