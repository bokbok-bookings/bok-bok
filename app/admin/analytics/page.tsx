import React from 'react'
import { EarningsAnalyticsView } from '@/components/dashboard/earnings-analytics-view'

export const dynamic = 'force-dynamic'

export default function AdminAnalyticsPage() {
  return <EarningsAnalyticsView mode="admin" />
}
