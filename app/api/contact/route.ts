import { NextResponse } from 'next/server'
import { sendTransactionalEmail } from '@/lib/email/mailer'
import { emailLayout } from '@/lib/email/templates'
import { checkRateLimit } from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'

const CONTACT_RECIPIENT_EMAIL = 'bokbok.bookings@gmail.com'

const TOPIC_LABELS: Record<string, { en: string; ar: string }> = {
  recommendation: { en: 'Recommendation / Suggestion', ar: 'توصية أو اقتراح' },
  opinion: { en: 'Opinion & Platform Feedback', ar: 'رأي وتقييم للمنصة' },
  expert_suggestion: { en: 'Suggest an Expert or Topic', ar: 'اقتراح خبير أو موضوع جديد' },
  support: { en: 'Support & Inquiry', ar: 'دعم واستفسار' },
  other: { en: 'Other', ar: 'أخرى' },
}

function escapeHtml(str: string): string {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export async function POST(request: Request) {
  try {
    const rateLimit = checkRateLimit(request, 'contact-form', 5, 60_000)
    if (!rateLimit.allowed) {
      return NextResponse.json(
        {
          success: false,
          error: 'Too many messages sent. Please wait a minute and try again.',
        },
        {
          status: 429,
          headers: { 'Retry-After': String(rateLimit.retryAfterSeconds) },
        },
      )
    }

    const body = await request.json().catch(() => null)
    if (!body || typeof body !== 'object') {
      return NextResponse.json(
        { success: false, error: 'Invalid request payload' },
        { status: 400 },
      )
    }

    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 120) : ''
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase().slice(0, 160) : ''
    const phone = typeof body.phone === 'string' ? body.phone.trim().slice(0, 40) : ''
    const topicKey =
      typeof body.topic === 'string' && TOPIC_LABELS[body.topic] ? body.topic : 'recommendation'
    const customSubject =
      typeof body.subject === 'string' ? body.subject.trim().slice(0, 150) : ''
    const message = typeof body.message === 'string' ? body.message.trim().slice(0, 3000) : ''

    if (name.length < 2) {
      return NextResponse.json(
        { success: false, error: 'Please enter your name (at least 2 characters).' },
        { status: 400 },
      )
    }

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json(
        { success: false, error: 'Please enter a valid email address.' },
        { status: 400 },
      )
    }

    if (message.length < 10) {
      return NextResponse.json(
        { success: false, error: 'Please enter a message of at least 10 characters.' },
        { status: 400 },
      )
    }

    const topicLabel = TOPIC_LABELS[topicKey].en
    const subjectLine = customSubject
      ? `[Bok Bok · ${topicLabel}] ${customSubject}`
      : `[Bok Bok · ${topicLabel}] New message from ${name}`

    const safeName = escapeHtml(name)
    const safeEmail = escapeHtml(email)
    const safePhone = escapeHtml(phone)
    const safeTopic = escapeHtml(topicLabel)
    const safeSubject = escapeHtml(customSubject || '—')
    const safeMessageHtml = escapeHtml(message).replace(/\n/g, '<br/>')

    const contentHtml = `
      <h2 class="h1">New Contact Message Received</h2>
      <div class="highlight-card">
        <div class="meta-row">
          <span class="meta-label">Category</span>
          <span class="meta-val">${safeTopic}</span>
        </div>
        <div class="meta-row">
          <span class="meta-label">From</span>
          <span class="meta-val">${safeName}</span>
        </div>
        <div class="meta-row">
          <span class="meta-label">Email</span>
          <span class="meta-val"><a href="mailto:${safeEmail}" style="color: #FCAD35; font-weight: 600;">${safeEmail}</a></span>
        </div>
        ${safePhone ? `<div class="meta-row"><span class="meta-label">Phone / WhatsApp</span><span class="meta-val">${safePhone}</span></div>` : ''}
        <div class="meta-row">
          <span class="meta-label">Subject</span>
          <span class="meta-val">${safeSubject}</span>
        </div>
      </div>
      <div style="background:#FFFFFF;border:1px solid #E2E8F0;border-radius:14px;padding:16px;font-size:14px;line-height:1.65;color:#142D4E;">
        <p style="margin:0 0 8px;font-size:11px;font-weight:700;text-transform:uppercase;color:#142D4E;opacity:0.75;">Message</p>
        <div>${safeMessageHtml}</div>
      </div>
      <p class="p" style="margin:20px 0 0;font-size:12px;">
        Reply directly to this email to respond to <strong>${safeName}</strong> (<a href="mailto:${safeEmail}" style="color: #FCAD35; font-weight: 600;">${safeEmail}</a>).
      </p>
    `

    const html = emailLayout({
      title: escapeHtml(subjectLine),
      preheader: `New ${safeTopic} message from ${safeName}`,
      contentHtml,
    })

    const text = `New Bok Bok Contact / Recommendation Message

Category: ${topicLabel}
From: ${name}
Email: ${email}
${phone ? `Phone: ${phone}\n` : ''}Subject: ${customSubject || '—'}

Message:
${message}`

    const result = await sendTransactionalEmail({
      emailType: 'contact_message',
      recipientEmail: CONTACT_RECIPIENT_EMAIL,
      recipientName: 'Bok Bok Team',
      recipientRole: 'admin',
      replyTo: email,
      subject: subjectLine,
      html,
      text,
    })

    if (!result.success) {
      return NextResponse.json(
        {
          success: false,
          error: 'We could not send your message right now. Please try again shortly or email bokbok.bookings@gmail.com directly.',
        },
        { status: 502 },
      )
    }

    return NextResponse.json({
      success: true,
      message: 'Thank you! Your message has been sent to the Bok Bok team.',
    })
  } catch (error: any) {
    console.error('[Contact API Error]:', error)
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to send message' },
      { status: 500 },
    )
  }
}
