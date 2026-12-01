import 'server-only'
import { getTransporter } from '@/lib/email/mailer'
import { PRO_PRICE_EGP } from '@/lib/subscriptions/entitlements'

export type SubscriptionEmailKind =
  | 'welcome_pro'
  | 'renewal_receipt'
  | 'renewal_upcoming'
  | 'payment_failed'
  | 'canceled_confirmation'
  | 'ending_soon_canceled'
  | 'pro_expired'

function formatDate(d?: Date | string | null): string {
  if (!d) return ''
  const date = d instanceof Date ? d : new Date(d)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })
}

function getAppUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL || 'https://bok-bok-sandy.vercel.app').replace(/\/$/, '')
}

function buildEmailContent(
  kind: SubscriptionEmailKind,
  params: {
    expertName: string
    periodEnd?: Date | string | null
    amountEGP?: number
    invoiceRef?: string
    failureReason?: string
  },
): { subject: string; html: string } {
  const billingUrl = `${getAppUrl()}/dashboard/billing`
  const amount = params.amountEGP ?? PRO_PRICE_EGP
  const periodEndStr = formatDate(params.periodEnd)

  const wrap = (title: string, bodyHtml: string, ctaText: string) => `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; color: #142D4E; background: #ffffff; border: 1px solid #E2E8F0; border-radius: 14px; overflow: hidden;">
      <div style="background: #142D4E; padding: 24px 28px; color: #ffffff;">
        <div style="font-size: 13px; letter-spacing: 0.08em; text-transform: uppercase; color: #FCAD35; font-weight: 700;">BokBok Pro</div>
        <h1 style="margin: 8px 0 0; font-size: 20px; line-height: 1.3;">${title}</h1>
      </div>
      <div style="padding: 24px 28px; font-size: 14px; line-height: 1.65;">
        <p style="margin-top: 0;">Hi ${params.expertName || 'Expert'},</p>
        ${bodyHtml}
        <div style="margin-top: 24px;">
          <a href="${billingUrl}" style="display: inline-block; background: #FCAD35; color: #142D4E; text-decoration: none; font-weight: 700; padding: 11px 22px; border-radius: 10px;">${ctaText}</a>
        </div>
        <p style="margin-top: 24px; font-size: 12px; color: #64748B;">Commission rates remain unchanged (10% expert-referred / 20% BokBok-referred). Questions? Reply to this email.</p>
      </div>
    </div>
  `

  switch (kind) {
    case 'welcome_pro':
      return {
        subject: 'Welcome to BokBok Pro — GCC & Global markets unlocked',
        html: wrap(
          'Welcome to BokBok Pro!',
          `<p>Your <strong>BokBok Pro</strong> subscription is now active.</p>
           <p>You can now offer your services across <strong>Egypt, all GCC markets, and Globally</strong> with multi-currency pricing.</p>
           <p><strong>Amount paid:</strong> EGP ${amount} (flat, no extra VAT)<br/>
           ${params.invoiceRef ? `<strong>Receipt:</strong> ${params.invoiceRef}<br/>` : ''}
           <strong>Next renewal:</strong> ${periodEndStr}</p>`,
          'Manage Subscription & Markets',
        ),
      }
    case 'renewal_receipt':
      return {
        subject: `BokBok Pro renewal receipt — EGP ${amount}`,
        html: wrap(
          'Your BokBok Pro subscription renewed',
          `<p>Your monthly BokBok Pro subscription has been renewed automatically.</p>
           <p><strong>Amount charged:</strong> EGP ${amount}<br/>
           ${params.invoiceRef ? `<strong>Invoice:</strong> ${params.invoiceRef}<br/>` : ''}
           <strong>Active until:</strong> ${periodEndStr}</p>`,
          'View Billing & Invoices',
        ),
      }
    case 'renewal_upcoming':
      return {
        subject: `Upcoming BokBok Pro renewal on ${periodEndStr}`,
        html: wrap(
          'Your Pro plan renews in 3 days',
          `<p>This is a friendly reminder that your <strong>BokBok Pro</strong> subscription (EGP ${amount}) will renew automatically on <strong>${periodEndStr}</strong>.</p>
           <p>No action is needed unless you want to update your card or cancel before renewal.</p>`,
          'Manage Subscription',
        ),
      }
    case 'payment_failed':
      return {
        subject: 'Action required: BokBok Pro renewal payment failed',
        html: wrap(
          'We could not process your Pro renewal',
          `<p>Your automatic renewal of <strong>EGP ${amount}</strong> failed${params.failureReason ? ` (${params.failureReason})` : ''}.</p>
           <p>Your Pro access remains active during a <strong>3-day grace period</strong> while we retry daily. Please update your card to avoid any interruption to your GCC & Global visibility.</p>`,
          'Update Payment Card',
        ),
      }
    case 'canceled_confirmation':
      return {
        subject: 'BokBok Pro cancellation confirmed',
        html: wrap(
          'Your Pro subscription will not renew',
          `<p>We've confirmed your cancellation. You will <strong>keep full Pro access until ${periodEndStr}</strong>.</p>
           <p>After that date, your account will switch to <strong>Hobby (Free)</strong> — Egypt market only. None of your services, international pricing, or booking history will be deleted, and you can resume anytime before ${periodEndStr}.</p>`,
          'Manage or Resume Subscription',
        ),
      }
    case 'ending_soon_canceled':
      return {
        subject: `Your BokBok Pro access ends on ${periodEndStr}`,
        html: wrap(
          'Your Pro access ends in 3 days',
          `<p>Your canceled <strong>BokBok Pro</strong> plan will end on <strong>${periodEndStr}</strong>, after which your profile and services will only be visible in Egypt.</p>
           <p>Changed your mind? You can resume your Pro plan with one click before it ends.</p>`,
          'Resume Pro Plan',
        ),
      }
    case 'pro_expired':
      return {
        subject: 'Your BokBok account is now on the Hobby plan',
        html: wrap(
          'You are now on BokBok Hobby (Free)',
          `<p>Your BokBok Pro period has ended and your account is now on the free <strong>Hobby</strong> plan (Egypt market only).</p>
           <p>All of your services, international prices, and booking history are safely preserved. Upgrade back to Pro anytime to immediately restore GCC & Global visibility.</p>`,
          'Upgrade Back to Pro',
        ),
      }
  }
}

export async function sendSubscriptionEmail(params: {
  to: string
  expertName: string
  kind: SubscriptionEmailKind
  periodEnd?: Date | string | null
  amountEGP?: number
  invoiceRef?: string
  failureReason?: string
}): Promise<boolean> {
  try {
    if (!params.to) return false
    const transporter = getTransporter()
    if (!transporter) {
      console.log(`[Subscription Email (no SMTP)] ${params.kind} -> ${params.to}`)
      return false
    }
    const from = process.env.SMTP_FROM || process.env.SMTP_USER || 'no-reply@bokbok.com'
    const { subject, html } = buildEmailContent(params.kind, params)
    await transporter.sendMail({
      from,
      to: params.to,
      subject,
      html,
    })
    return true
  } catch (err) {
    console.warn(`[Subscription Email Warning] Failed to send ${params.kind}:`, err)
    return false
  }
}
