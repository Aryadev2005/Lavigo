import { redirect } from 'next/navigation'

// Customer accounts are switched off: anyone can book with just a phone number.
// Old sign-in links go straight back to where the visitor was heading.
export const dynamic = 'force-dynamic'

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const raw = (await searchParams).next || '/'
  const safe = raw.startsWith('/') && !raw.startsWith('//') && !/^\/(admin|account|login|verify-phone)/.test(raw)
  redirect(safe ? raw : '/')
}
