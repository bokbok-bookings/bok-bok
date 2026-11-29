import { NextRequest, NextResponse } from 'next/server'
import { convertToEGP } from '@/lib/kashier'

export const dynamic = 'force-dynamic'

/**
 * GET /api/payments/kashier/rate?amount=75&currency=SAR
 *
 * Public endpoint to fetch live Kashier conversion rate from any
 * supported currency (USD, SAR, AED, KWD, QAR, BHD, OMR) to EGP.
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const currency = (searchParams.get('currency') || 'EGP').toUpperCase()
    const rawAmount = Number(searchParams.get('amount') || 0)

    if (isNaN(rawAmount) || rawAmount < 0) {
      return NextResponse.json(
        { success: false, error: 'Invalid amount' },
        { status: 400 },
      )
    }

    const { egpAmount, rate, fromCurrency } = await convertToEGP(rawAmount, currency)

    return NextResponse.json({
      success: true,
      originalAmount: rawAmount,
      originalCurrency: fromCurrency,
      exchangeRate: rate,
      chargedAmountEGP: egpAmount,
    })
  } catch (err: any) {
    console.error('[Kashier Rate Error]:', err?.message)
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to lookup exchange rate' },
      { status: 500 },
    )
  }
}
