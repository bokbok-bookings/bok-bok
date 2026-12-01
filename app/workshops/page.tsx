import type { Metadata } from 'next'
import { WorkshopsComingSoon } from '@/components/catalog/workshops-coming-soon'

export const metadata: Metadata = {
  title: 'Workshops — Coming Soon | Bok Bok',
  description: 'Hands-on interactive workshops are coming soon to Bok Bok. Explore 1-on-1 consultations and live webinars in the meantime.',
  openGraph: {
    title: 'Workshops — Coming Soon | Bok Bok',
    description: 'Hands-on interactive workshops are coming soon to Bok Bok.',
    type: 'website',
  },
}

export default function WorkshopsPage() {
  return <WorkshopsComingSoon />
}
