import React from 'react'
import type { Metadata } from 'next'
import { SubscriptionPlansSection } from '@/components/pricing/subscription-plans-section'

export const metadata: Metadata = {
  title: 'Pricing — BokBok Hobby & Pro Plans',
  description:
    'Start free forever with BokBok Hobby in Egypt, or upgrade to BokBok Pro (EGP 399/month) to unlock GCC & Global markets with multi-currency pricing.',
}

export default function PricingPage() {
  return (
    <main className="min-h-screen bg-background px-5 sm:px-8 lg:px-12 pb-20">
      <SubscriptionPlansSection showFaq />
    </main>
  )
}
