import type { BookingDoc, ExpertDoc } from '@/lib/db'

function getEmailLogoUrl(): string {
  if (process.env.EMAIL_LOGO_URL) {
    return process.env.EMAIL_LOGO_URL
  }
  const rawBase =
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.APP_URL ||
    'https://bokboknetwork.com'
  // Email clients (Gmail, Apple Mail, Outlook) cannot fetch images from localhost or ngrok interstitial tunnels
  const isNonPublicAssetHost = /localhost|127\.0\.0\.1|ngrok/i.test(rawBase)
  const base = isNonPublicAssetHost ? 'https://bokboknetwork.com' : rawBase
  return `${base.replace(/\/$/, '')}/logo.PNG`
}

export function emailLayout({
  title,
  preheader,
  contentHtml,
}: {
  title: string
  preheader: string
  contentHtml: string
}): string {
  const logoUrl = getEmailLogoUrl()
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${title}</title>
  <style>
    body { margin: 0; padding: 0; background-color: #FFFFFF; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #142D4E; }
    a { color: #FCAD35; text-decoration: underline; font-weight: 600; }
    a.btn, a.btn:link, a.btn:visited { color: #142D4E !important; text-decoration: none !important; }
    .wrapper { width: 100%; max-width: 600px; margin: 0 auto; background-color: #FFFFFF; border-radius: 24px; border: 1px solid #E2E8F0; overflow: hidden; margin-top: 24px; margin-bottom: 24px; }
    .header { background-color: #FFFFFF; padding: 32px 32px 24px; text-align: center; border-bottom: 1px solid #E2E8F0; }
    .logo-img { display: block; margin: 0 auto; max-width: 160px; width: 150px; height: auto; border: 0; }
    .tagline { color: #142D4E; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 1.5px; margin-top: 10px; opacity: 0.75; }
    .body { padding: 36px 32px; background-color: #FFFFFF; color: #142D4E; }
    .h1 { font-size: 22px; font-weight: 700; color: #142D4E; margin: 0 0 16px; line-height: 1.3; }
    .p { font-size: 14px; line-height: 1.65; color: #142D4E; margin: 0 0 16px; }
    .highlight-card { background-color: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 16px; padding: 20px; margin: 24px 0; }
    .meta-row { display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid #E2E8F0; font-size: 13px; }
    .meta-row:last-child { border-bottom: none; }
    .meta-label { color: #142D4E; opacity: 0.75; font-weight: 600; }
    .meta-val { color: #142D4E; font-weight: 700; text-align: right; }
    .btn { display: inline-block; background-color: #FCAD35; color: #142D4E !important; font-size: 14px; font-weight: 700; padding: 14px 28px; text-decoration: none !important; border-radius: 9999px; text-align: center; margin: 12px 0; }
    .btn-secondary { background-color: #FCAD35; color: #142D4E !important; }
    .btn-meet { background-color: #FCAD35; color: #142D4E !important; }
    .footer { background-color: #FFFFFF; border-top: 1px solid #E2E8F0; padding: 24px 32px; text-align: center; font-size: 12px; color: #142D4E; }
    .alert-box { background-color: #FFFFFF; border: 1px solid #FCAD35; border-radius: 12px; padding: 14px 18px; margin: 20px 0; font-size: 13px; color: #142D4E; line-height: 1.5; }
    .success-box { background-color: #FFFFFF; border: 1px solid #FCAD35; border-radius: 12px; padding: 14px 18px; margin: 20px 0; font-size: 13px; color: #142D4E; line-height: 1.5; }
  </style>
</head>
<body style="margin: 0; padding: 0; background-color: #FFFFFF; color: #142D4E;">
  <div style="display:none;font-size:1px;color:#FFFFFF;line-height:1px;max-height:0px;max-width:0px;opacity:0;overflow:hidden;">
    ${preheader}
  </div>
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #FFFFFF; padding: 16px;">
    <tr>
      <td align="center" style="background-color: #FFFFFF;">
        <div class="wrapper" style="background-color: #FFFFFF;">
          <div class="header" style="background-color: #FFFFFF;">
            <img src="${logoUrl}" alt="Bok Bok" width="150" class="logo-img" style="display:block;margin:0 auto;max-width:160px;width:150px;height:auto;border:0;" />
            <div class="tagline" style="color: #142D4E;">Expert Consultations &amp; Knowledge</div>
          </div>
          <div class="body" style="background-color: #FFFFFF; color: #142D4E;">
            ${contentHtml}
          </div>
          <div class="footer" style="background-color: #FFFFFF; color: #142D4E;">
            <p style="margin: 0 0 8px; color: #142D4E;">&copy; ${new Date().getFullYear()} Bok Bok. All rights reserved.</p>
            <p style="margin: 0; font-size: 11px; color: #142D4E; opacity: 0.75;">Exclusively using Google Meet for all online sessions. Google Calendar is not required.</p>
          </div>
        </div>
      </td>
    </tr>
  </table>
</body>
</html>`
}

interface CommonEmailParams {
  booking: BookingDoc
  expertName: string
  clientName: string
  serviceTitle: string
  rescheduleUrl?: string
  bookingUrl?: string
}

/**
 * 0. Email Verification on Signup
 */
export function renderEmailVerificationEmail(params: {
  name: string
  verificationUrl: string
}): { subject: string; html: string; text: string } {
  const { name, verificationUrl } = params
  const subject = 'Verify your email address - Bok Bok'

  const contentHtml = `
    <h2 class="h1">Welcome to Bok Bok!</h2>
    <p class="p">
      Hello ${name}, thank you for creating your Bok Bok account. Please verify your email address to confirm your registration and activate your account.
    </p>

    <div style="text-align: center; margin: 32px 0;">
      <a href="${verificationUrl}" target="_blank" class="btn" style="background-color: #FCAD35; color: #142D4E; text-decoration: none;">Verify Email Address</a>
    </div>

    <div class="alert-box">
      <strong>Security notice:</strong> This verification link will expire in 24 hours. If you did not create a Bok Bok account, you can safely ignore this email.
    </div>

    <p class="p" style="font-size: 12px; color: #8b94a1; word-break: break-all;">
      If the button above does not work, copy and paste this link into your browser:<br/>
      <a href="${verificationUrl}" style="color: #FCAD35; font-weight: 600;">${verificationUrl}</a>
    </p>
  `

  const text = `Welcome to Bok Bok!
Hello ${name},

Please verify your email address by visiting this link:
${verificationUrl}

This link is valid for 24 hours. If you didn't create an account, you can ignore this message.`

  return {
    subject,
    html: emailLayout({
      title: subject,
      preheader: 'Please verify your email address for Bok Bok.',
      contentHtml,
    }),
    text,
  }
}

/**
 * 0.1. Password Reset Request Email
 */
export function renderPasswordResetEmail(params: {
  name: string
  resetUrl: string
}): { subject: string; html: string; text: string } {
  const { name, resetUrl } = params
  const subject = 'Reset your password - Bok Bok'

  const contentHtml = `
    <h2 class="h1">Reset Your Password</h2>
    <p class="p">
      Hello ${name}, we received a request to reset your password for your Bok Bok account. Click the button below to choose a new password.
    </p>

    <div style="text-align: center; margin: 32px 0;">
      <a href="${resetUrl}" target="_blank" class="btn" style="background-color: #FCAD35; color: #142D4E; text-decoration: none;">Reset Password</a>
    </div>

    <div class="alert-box">
      <strong>Important:</strong> This password reset link is valid for 1 hour. If you did not request this password reset, please ignore this email or contact support if you have concerns. Your password will remain unchanged until you access the link above and create a new one.
    </div>

    <p class="p" style="font-size: 12px; color: #8b94a1; word-break: break-all;">
      If the button above does not work, copy and paste this link into your browser:<br/>
      <a href="${resetUrl}" style="color: #FCAD35; font-weight: 600;">${resetUrl}</a>
    </p>
  `

  const text = `Reset Your Password - Bok Bok
Hello ${name},

We received a request to reset your password for your Bok Bok account.

To reset your password, visit the following link:
${resetUrl}

This link is valid for 1 hour. If you did not request a password reset, you can safely ignore this email.`

  return {
    subject,
    html: emailLayout({
      title: subject,
      preheader: 'Reset your password for Bok Bok.',
      contentHtml,
    }),
    text,
  }
}

/**
 * 0.2. Event Registration Request Received Email (to Registrant)
 */
export function renderEventRegistrationReceivedEmail(params: {
  booking: BookingDoc
  expertName: string
  clientName: string
  serviceTitle: string
  isFree: boolean
  bookingUrl: string
}): { subject: string; html: string; text: string } {
  const { booking, expertName, clientName, serviceTitle, isFree, bookingUrl } = params
  const subject = `Registration Request Received: ${serviceTitle} [${booking.reference || 'EV'}]`

  const contentHtml = `
    <h2 class="h1">We Received Your Registration Request!</h2>
    <p class="p">
      Hello ${clientName}, your spot for <strong>${serviceTitle}</strong> with <strong>${expertName}</strong> is currently reserved pending ${isFree ? 'host/admin approval' : 'payment verification'}.
    </p>

    <div class="highlight-card">
      <div class="meta-row"><span class="meta-label">Reference</span><span class="meta-val">${booking.reference || 'EV'}</span></div>
      <div class="meta-row"><span class="meta-label">Event</span><span class="meta-val">${serviceTitle}</span></div>
      <div class="meta-row"><span class="meta-label">Date</span><span class="meta-val">${booking.date}</span></div>
      <div class="meta-row"><span class="meta-label">Time</span><span class="meta-val">${booking.time} (${booking.timezone || 'Africa/Cairo'})</span></div>
      <div class="meta-row"><span class="meta-label">Fee</span><span class="meta-val">${isFree ? 'Free' : `${booking.amount} ${booking.currency || 'EGP'}`}</span></div>
    </div>

    <div class="alert-box">
      <strong>What happens next?</strong> Once your registration is approved, we will send you a confirmation email with your session access details.
    </div>

    <div style="text-align: center; margin: 24px 0;">
      <a href="${bookingUrl}" target="_blank" class="btn" style="background-color: #FCAD35; color: #142D4E; text-decoration: none;">View Registration Status</a>
    </div>
  `

  const text = `Registration Request Received - Bok Bok
Hello ${clientName},

Your registration request for "${serviceTitle}" with ${expertName} (${booking.date} at ${booking.time}) has been received.
Reference: ${booking.reference || 'EV'}
Status: Pending ${isFree ? 'host/admin approval' : 'payment verification'}

View status: ${bookingUrl}`

  return {
    subject,
    html: emailLayout({
      title: subject,
      preheader: `Your registration request for ${serviceTitle} has been received.`,
      contentHtml,
    }),
    text,
  }
}

/**
 * 0.3. Event Waitlist / Notify-Me Confirmation Email (to Registrant)
 */
export function renderEventWaitlistJoinedEmail(params: {
  clientName: string
  expertName: string
  serviceTitle: string
  date?: string
  isComingSoon?: boolean
  eventUrl: string
}): { subject: string; html: string; text: string } {
  const { clientName, expertName, serviceTitle, date, isComingSoon, eventUrl } = params
  const subject = isComingSoon
    ? `You're on the Early-Access List: ${serviceTitle}`
    : `You're on the Waitlist: ${serviceTitle}`

  const contentHtml = `
    <h2 class="h1">${isComingSoon ? "You're on the Notification List!" : "You're on the Waitlist!"}</h2>
    <p class="p">
      Hello ${clientName}, thank you for your interest in <strong>${serviceTitle}</strong> with <strong>${expertName}</strong>${date ? ` (${date})` : ''}.
    </p>
    <div class="alert-box">
      ${isComingSoon
      ? 'This event is currently marked as <strong>Coming Soon</strong>. We will notify you as soon as registration opens!'
      : 'This event is currently at full capacity. If a seat opens up or additional spots are added, you will be notified by email.'
    }
    </div>
    <div style="text-align: center; margin: 24px 0;">
      <a href="${eventUrl}" target="_blank" class="btn" style="background-color: #FCAD35; color: #142D4E; text-decoration: none;">View Event Details</a>
    </div>
  `

  const text = `${subject}
Hello ${clientName},

${isComingSoon
      ? `We've added you to the early notification list for "${serviceTitle}" with ${expertName}.`
      : `We've added you to the waitlist for "${serviceTitle}" with ${expertName}. We'll email you if a spot opens up.`
    }

Event page: ${eventUrl}`

  return {
    subject,
    html: emailLayout({
      title: subject,
      preheader: subject,
      contentHtml,
    }),
    text,
  }
}

/**
 * 0.4. Waitlist Promoted to Confirmed Seat Email
 */
export function renderEventWaitlistPromotedEmail(params: {
  booking: BookingDoc
  expertName: string
  clientName: string
  serviceTitle: string
  bookingUrl: string
}): { subject: string; html: string; text: string } {
  const { booking, expertName, clientName, serviceTitle, bookingUrl } = params
  const subject = `Good News! Your Seat is Confirmed: ${serviceTitle} [${booking.reference || 'EV'}]`

  const contentHtml = `
    <h2 class="h1">A Seat Opened Up — You're In!</h2>
    <p class="p">
      Hello ${clientName}, great news! You have been promoted from the waitlist and your seat for <strong>${serviceTitle}</strong> with <strong>${expertName}</strong> is now <strong>confirmed</strong>.
    </p>

    <div class="highlight-card">
      <div class="meta-row"><span class="meta-label">Reference</span><span class="meta-val">${booking.reference || 'EV'}</span></div>
      <div class="meta-row"><span class="meta-label">Date</span><span class="meta-val">${booking.date}</span></div>
      <div class="meta-row"><span class="meta-label">Time</span><span class="meta-val">${booking.time} (${booking.timezone || 'Africa/Cairo'})</span></div>
    </div>

    <div class="success-box">
      Your joining link will unlock automatically 15 minutes before the session starts on your booking page and in your Bok Bok account.
    </div>

    <div style="text-align: center; margin: 24px 0;">
      <a href="${bookingUrl}" target="_blank" class="btn" style="background-color: #FCAD35; color: #142D4E; text-decoration: none;">Open Your Booking Hub</a>
    </div>
  `

  const text = `Good News! Your Seat is Confirmed - Bok Bok
Hello ${clientName},

You have been promoted from the waitlist for "${serviceTitle}" with ${expertName} (${booking.date} at ${booking.time}).
Reference: ${booking.reference || 'EV'}

Open your booking hub: ${bookingUrl}`

  return {
    subject,
    html: emailLayout({
      title: subject,
      preheader: `You have been promoted from the waitlist for ${serviceTitle}!`,
      contentHtml,
    }),
    text,
  }
}

/**
 * 0.5. Booking Received (Awaiting Verification) Email
 */
export function renderBookingReceivedEmail(params: {
  booking: BookingDoc
  expertName: string
  clientName: string
  serviceTitle: string
  recipientRole: 'client' | 'expert' | 'admin'
  bookingUrl?: string
}): { subject: string; html: string; text: string } {
  const { booking, expertName, clientName, serviceTitle, recipientRole, bookingUrl } = params
  const isClient = recipientRole === 'client'
  const isAdmin = recipientRole === 'admin'

  const subject = isClient
    ? `Booking Request Received: ${serviceTitle} with ${expertName} [${booking.reference || 'BK'}]`
    : isAdmin
      ? `New Booking Received [Awaiting Verification]: ${booking.reference || 'BK'} - ${clientName}`
      : `New Consultation Booked: ${serviceTitle} with ${clientName} [${booking.reference || 'BK'}]`

  const hasHttpsReceipt =
    isAdmin &&
    typeof booking.paymentReceiptUrl === 'string' &&
    booking.paymentReceiptUrl.startsWith('https://')

  const contentHtml = `
    <h2 class="h1">${isClient
      ? 'We Received Your Booking Request!'
      : isAdmin
        ? 'New Booking Awaiting Payment Verification'
        : 'New Booking Received'
    }</h2>
    <p class="p">
      ${isClient
      ? `Hello ${clientName}, thank you for booking a session with <strong>${expertName}</strong>. Our team is currently verifying your payment. Once approved, you will receive full confirmation with your Google Meet link.`
      : isAdmin
        ? `A new booking has been placed by <strong>${clientName}</strong> for <strong>${expertName}</strong> and requires payment verification.`
        : `Hello ${expertName}, client <strong>${clientName}</strong> has submitted a booking request for your service. We are verifying the payment and will confirm the session shortly.`
    }
    </p>

    <div class="highlight-card">
      <div class="meta-row">
        <span class="meta-label">Reference</span>
        <span class="meta-val">#${booking.reference || booking._id?.toString()}</span>
      </div>
      <div class="meta-row">
        <span class="meta-label">Service</span>
        <span class="meta-val">${serviceTitle}</span>
      </div>
      <div class="meta-row">
        <span class="meta-label">Expert</span>
        <span class="meta-val">${expertName}</span>
      </div>
      ${isAdmin ? `
      <div class="meta-row">
        <span class="meta-label">Client</span>
        <span class="meta-val">${clientName}</span>
      </div>
      ${booking.clientEmail ? `
      <div class="meta-row">
        <span class="meta-label">Client Email</span>
        <span class="meta-val">${booking.clientEmail}</span>
      </div>` : ''}
      ${booking.clientPhone ? `
      <div class="meta-row">
        <span class="meta-label">Client Phone</span>
        <span class="meta-val">${booking.clientPhone}</span>
      </div>` : ''}
      <div class="meta-row">
        <span class="meta-label">Amount</span>
        <span class="meta-val">${booking.amount ?? 0} ${booking.currency || 'EGP'}</span>
      </div>
      ${hasHttpsReceipt ? `
      <div class="meta-row">
        <span class="meta-label">InstaPay Receipt</span>
        <span class="meta-val"><a href="${booking.paymentReceiptUrl}" target="_blank" style="color: #FCAD35; font-weight: 600;">View Receipt ↗</a></span>
      </div>` : ''}
      ` : ''}
      <div class="meta-row">
        <span class="meta-label">Date &amp; Time</span>
        <span class="meta-val">${booking.date} at ${booking.time} (Cairo Time)</span>
      </div>
      <div class="meta-row">
        <span class="meta-label">Duration</span>
        <span class="meta-val">${booking.durationMinutes} minutes</span>
      </div>
      <div class="meta-row">
        <span class="meta-label">Status</span>
        <span class="meta-val" style="color: #FCAD35;">Awaiting Verification</span>
      </div>
    </div>

    ${bookingUrl
      ? `<div style="text-align: center; margin: 24px 0;">
            <a href="${bookingUrl}" target="_blank" class="btn" style="background-color: #FCAD35; color: #142D4E; text-decoration: none;">${isAdmin ? 'Review & Verify Booking' : 'View Booking Details'}</a>
          </div>`
      : ''
    }
  `

  const adminTextLines = isAdmin
    ? [
      booking.clientEmail ? `Client Email: ${booking.clientEmail}` : '',
      booking.clientPhone ? `Client Phone: ${booking.clientPhone}` : '',
      `Amount: ${booking.amount ?? 0} ${booking.currency || 'EGP'}`,
      hasHttpsReceipt ? `InstaPay Receipt: ${booking.paymentReceiptUrl}` : '',
    ]
      .filter(Boolean)
      .join('\n')
    : ''

  const text = `${subject}
Service: ${serviceTitle}
Expert: ${expertName}
Client: ${clientName}
${adminTextLines ? `${adminTextLines}\n` : ''}Date & Time: ${booking.date} at ${booking.time}
Status: Awaiting Verification
${bookingUrl ? `${isAdmin ? 'Review & Verify Booking' : 'View details'}: ${bookingUrl}` : ''}`

  return {
    subject,
    html: emailLayout({
      title: subject,
      preheader: `Booking ${booking.reference || 'BK'} received and awaiting verification.`,
      contentHtml,
    }),
    text,
  }
}

/**
 * 1. Booking Confirmation Email
 */
export function renderBookingConfirmationEmail(params: CommonEmailParams & {
  recipientRole: 'client' | 'expert'
  meetLink?: string
}): { subject: string; html: string; text: string } {
  const { booking, expertName, clientName, serviceTitle, rescheduleUrl, recipientRole } = params
  const isClient = recipientRole === 'client'

  const subject = isClient
    ? `Booking Confirmed: ${serviceTitle} with ${expertName} [${booking.reference || 'BK'}]`
    : `New Confirmed Session: ${serviceTitle} with ${clientName} [${booking.reference || 'BK'}]`

  const contentHtml = `
    <h2 class="h1">${isClient ? 'Your Consultation is Confirmed!' : 'You Have a Confirmed Session!'}</h2>
    <p class="p">
      ${isClient
      ? `Hello ${clientName}, your appointment with <strong>${expertName}</strong> has been confirmed. Below are your session details.`
      : `Hello ${expertName}, a new session with client <strong>${clientName}</strong> has been confirmed.`}
    </p>

    <div class="highlight-card">
      <div class="meta-row">
        <span class="meta-label">Reference</span>
        <span class="meta-val">#${booking.reference || booking._id?.toString() || '—'}</span>
      </div>
      <div class="meta-row">
        <span class="meta-label">Service</span>
        <span class="meta-val">${serviceTitle}</span>
      </div>
      <div class="meta-row">
        <span class="meta-label">${isClient ? 'Expert' : 'Client'}</span>
        <span class="meta-val">${isClient ? expertName : clientName}</span>
      </div>
      <div class="meta-row">
        <span class="meta-label">Date</span>
        <span class="meta-val">${booking.date}</span>
      </div>
      <div class="meta-row">
        <span class="meta-label">Time</span>
        <span class="meta-val">${booking.time} (${booking.timezone || 'Africa/Cairo'})</span>
      </div>
      <div class="meta-row">
        <span class="meta-label">Duration</span>
        <span class="meta-val">${booking.durationMinutes} minutes</span>
      </div>
      <div class="meta-row">
        <span class="meta-label">Format</span>
        <span class="meta-val">Online (Google Meet)</span>
      </div>
    </div>

    <div style="background-color: #F1F5F9; border: 1px solid #FCAD35; border-radius: 12px; padding: 16px 20px; margin: 24px 0;">
      <div style="font-weight: 700; color: #142D4E; margin-bottom: 6px; font-size: 14px; display: flex; align-items: center; gap: 8px;">
        <span>Where to Find Your Meeting Link</span>
      </div>
      <p style="margin: 0; font-size: 13px; color: #4a5568; line-height: 1.5;">
        Your Google Meet joining link will be provided on your <strong>Booking Page</strong> (unlocked <strong>15 minutes before the session starts</strong>) and emailed to you in a reminder at <strong>10:00 AM on your session day</strong> and again <strong>15 minutes before start</strong>.
      </p>
    </div>

    ${rescheduleUrl ? `
      <div style="text-align: center; margin: 24px 0;">
        <a href="${rescheduleUrl}" target="_blank" class="btn" style="background-color: #FCAD35; color: #142D4E; text-decoration: none;">
          Open Booking Page
        </a>
        <p style="margin: 10px 0 0; font-size: 11px; color: #8b94a1; word-break: break-all;">
          Booking Link: <a href="${rescheduleUrl}" target="_blank" style="color: #FCAD35; font-weight: 600;">${rescheduleUrl}</a>
        </p>
      </div>
      <div style="margin: 20px 0 8px; border-top: 1px solid #E2E8F0; padding-top: 16px;">
        <p class="p" style="font-size: 12px; color: #637084; margin: 0;">
          ${isClient
        ? `Need to reschedule? You can manage your appointment or change your time up to ${booking.rescheduleDeadlineHours || 24} hours before the session via your booking page above.`
        : `You can view full session details and access the meeting room 15 minutes before start using the booking page link above.`}
        </p>
      </div>
    ` : ''}
  `

  const text = `${isClient ? 'Booking Confirmed!' : 'New Confirmed Booking!'}
Service: ${serviceTitle}
${isClient ? `Expert: ${expertName}` : `Client: ${clientName}`}
Date: ${booking.date}
Time: ${booking.time} (${booking.timezone || 'Africa/Cairo'})
Duration: ${booking.durationMinutes}m
Format: Online (Google Meet)

Where to Find Your Meeting Link: Your Google Meet joining link will be provided on your Booking Page (unlocked 15 minutes before the session starts) and emailed to you 15 minutes before the session starts.
${rescheduleUrl ? `\nBooking Page (with access token): ${rescheduleUrl}` : ''}
Reference: ${booking.reference || ''}`

  return {
    subject,
    html: emailLayout({
      title: subject,
      preheader: `Your session on ${booking.date} at ${booking.time} is confirmed.`,
      contentHtml,
    }),
    text,
  }
}

/**
 * 2. Meeting Link Updated Email
 */
export function renderMeetLinkUpdatedEmail(params: CommonEmailParams & {
  recipientRole: 'client' | 'expert'
  meetLink: string
}): { subject: string; html: string; text: string } {
  const { booking, expertName, clientName, serviceTitle, meetLink, rescheduleUrl } = params

  const subject = `Updated Google Meet Link: ${serviceTitle} [${booking.reference || 'BK'}]`

  const contentHtml = `
    <h2 class="h1">Meeting Link Updated</h2>
    <p class="p">
      The Google Meet link for your upcoming session has been updated. Please use the new link below to join the call.
    </p>

    <div class="highlight-card">
      <div class="meta-row">
        <span class="meta-label">Session</span>
        <span class="meta-val">${serviceTitle}</span>
      </div>
      <div class="meta-row">
        <span class="meta-label">Date &amp; Time</span>
        <span class="meta-val">${booking.date} at ${booking.time} (${booking.timezone || 'Africa/Cairo'})</span>
      </div>
      <div class="meta-row">
        <span class="meta-label">Updated Link</span>
        <span class="meta-val"><a href="${meetLink}" target="_blank" style="color: #FCAD35; font-weight: bold;">${meetLink}</a></span>
      </div>
    </div>

    <div style="text-align: center; margin: 24px 0;">
      <a href="${meetLink}" target="_blank" class="btn btn-meet" style="background-color: #FCAD35; color: #142D4E; text-decoration: none;">Open Updated Google Meet</a>
    </div>

    ${rescheduleUrl ? `
      <p class="p" style="font-size: 12px; color: #8b94a1; text-align: center;">
        <a href="${rescheduleUrl}" style="color: #FCAD35; font-weight: 600;">View Booking Details</a>
      </p>
    ` : ''}
  `

  const text = `Updated Google Meet Link:
Session: ${serviceTitle}
Date & Time: ${booking.date} at ${booking.time}
New Meet Link: ${meetLink}`

  return {
    subject,
    html: emailLayout({
      title: subject,
      preheader: `New Google Meet link updated for your session on ${booking.date}.`,
      contentHtml,
    }),
    text,
  }
}

/**
 * 3. Alert to Expert: Missing Google Meet Link
 */
export function renderMissingMeetLinkAlertEmail(params: CommonEmailParams & {
  dashboardUrl: string
}): { subject: string; html: string; text: string } {
  const { booking, expertName, clientName, serviceTitle, dashboardUrl } = params

  const subject = `Action Required: Add Google Meet Link for ${clientName} [${booking.reference || 'BK'}]`

  const contentHtml = `
    <h2 class="h1" style="color: #b83a2c;">Action Required: Missing Google Meet Link</h2>
    <p class="p">
      Hello ${expertName}, your upcoming session with <strong>${clientName}</strong> is scheduled soon, but the <strong>Google Meet link has not been added yet</strong>.
    </p>
    <div class="alert-box">
      <strong>Important:</strong> Automated reminders to the client have been paused because the meeting link is missing. Please add your Google Meet link immediately so the client can receive their joining link.
    </div>

    <div class="highlight-card">
      <div class="meta-row">
        <span class="meta-label">Client</span>
        <span class="meta-val">${clientName}</span>
      </div>
      <div class="meta-row">
        <span class="meta-label">Session</span>
        <span class="meta-val">${serviceTitle}</span>
      </div>
      <div class="meta-row">
        <span class="meta-label">Scheduled For</span>
        <span class="meta-val">${booking.date} at ${booking.time} (${booking.timezone || 'Africa/Cairo'})</span>
      </div>
    </div>

    <div style="text-align: center; margin: 24px 0;">
      <a href="${dashboardUrl}" target="_blank" class="btn" style="background-color: #FCAD35; color: #142D4E; text-decoration: none;">Add Google Meet Link in Dashboard</a>
    </div>
  `

  const text = `Action Required: Missing Google Meet link for booking ${booking.reference || ''}.
Session with ${clientName} on ${booking.date} at ${booking.time}.
Please open your dashboard to add the Google Meet link: ${dashboardUrl}`

  return {
    subject,
    html: emailLayout({
      title: subject,
      preheader: `Action Required: Add Google Meet link for ${clientName}.`,
      contentHtml,
    }),
    text,
  }
}

/**
 * 4. Reminder 1: First Reminder of the Day
 */
export function renderDayOfReminderEmail(params: CommonEmailParams & {
  recipientRole: 'client' | 'expert'
  meetLink?: string
}): { subject: string; html: string; text: string } {
  const { booking, expertName, clientName, serviceTitle, rescheduleUrl, recipientRole } = params
  const isClient = recipientRole === 'client'

  const subject = `Today's Session: ${serviceTitle} at ${booking.time} [${booking.reference || 'BK'}]`

  const contentHtml = `
    <h2 class="h1">Reminder: Your Session is Today!</h2>
    <p class="p">
      Hello ${isClient ? clientName : expertName}, this is a reminder that your session is scheduled for <strong>today</strong> at <strong>${booking.time}</strong>.
    </p>

    <div class="highlight-card">
      <div class="meta-row">
        <span class="meta-label">Reference</span>
        <span class="meta-val">#${booking.reference || booking._id?.toString() || '—'}</span>
      </div>
      <div class="meta-row">
        <span class="meta-label">Session</span>
        <span class="meta-val">${serviceTitle}</span>
      </div>
      <div class="meta-row">
        <span class="meta-label">${isClient ? 'Expert' : 'Client'}</span>
        <span class="meta-val">${isClient ? expertName : clientName}</span>
      </div>
      <div class="meta-row">
        <span class="meta-label">Time</span>
        <span class="meta-val">${booking.time} (${booking.timezone || 'Africa/Cairo'})</span>
      </div>
      <div class="meta-row">
        <span class="meta-label">Duration</span>
        <span class="meta-val">${booking.durationMinutes} minutes</span>
      </div>
      <div class="meta-row">
        <span class="meta-label">Format</span>
        <span class="meta-val">Online (Google Meet)</span>
      </div>
    </div>

    <div style="background-color: #F1F5F9; border: 1px solid #FCAD35; border-radius: 12px; padding: 16px 20px; margin: 24px 0;">
      <div style="font-weight: 700; color: #142D4E; margin-bottom: 6px; font-size: 14px; display: flex; align-items: center; gap: 8px;">
        <span>Meeting Link Provided on Your Booking Page</span>
      </div>
      <p style="margin: 0; font-size: 13px; color: #4a5568; line-height: 1.5;">
        Your Google Meet joining link will be provided directly on your <strong>Booking Page</strong> below — it unlocks automatically <strong>15 minutes before the session starts</strong>. We will also send you a final reminder email 15 minutes before start.
      </p>
    </div>

    ${rescheduleUrl ? `
      <div style="text-align: center; margin: 24px 0;">
        <a href="${rescheduleUrl}" target="_blank" class="btn" style="background-color: #FCAD35; color: #142D4E; text-decoration: none;">
          Open Booking Page
        </a>
        <p style="margin: 10px 0 0; font-size: 11px; color: #8b94a1; word-break: break-all;">
          Booking Page Link: <a href="${rescheduleUrl}" target="_blank" style="color: #FCAD35; font-weight: 600;">${rescheduleUrl}</a>
        </p>
      </div>
    ` : ''}
  `

  const text = `Reminder: Your session is today!
Service: ${serviceTitle}
${isClient ? `Expert: ${expertName}` : `Client: ${clientName}`}
Time: ${booking.time} (${booking.timezone || 'Africa/Cairo'})
Duration: ${booking.durationMinutes}m
Format: Online (Google Meet)

Google Meet Link: Your meeting link will be provided on your Booking Page below (unlocking 15 minutes before the session starts) and emailed to you 15 minutes before start.
${rescheduleUrl ? `\nBooking Page (meeting link will be provided here): ${rescheduleUrl}` : ''}
Reference: ${booking.reference || ''}`

  return {
    subject,
    html: emailLayout({
      title: subject,
      preheader: `Your session is today at ${booking.time}. Joining link will be emailed 15 minutes before start.`,
      contentHtml,
    }),
    text,
  }
}

/**
 * 5. Reminder 2: Before the Session (10-30m)
 */
export function renderBeforeSessionReminderEmail(params: CommonEmailParams & {
  recipientRole: 'client' | 'expert'
  meetLink: string
  minutesBefore: number
}): { subject: string; html: string; text: string } {
  const { booking, expertName, clientName, serviceTitle, meetLink, minutesBefore, recipientRole } = params
  const isClient = recipientRole === 'client'

  const subject = `Starting in ${minutesBefore} Minutes: ${serviceTitle} [${booking.reference || 'BK'}]`

  const contentHtml = `
    <h2 class="h1">Starting in ${minutesBefore} Minutes!</h2>
    <p class="p">
      Hello ${isClient ? clientName : expertName}, your session is about to begin. Please click the button below to join the Google Meet room.
    </p>

    <div class="highlight-card" style="border: 2px solid #00796b;">
      <div class="meta-row">
        <span class="meta-label">Session</span>
        <span class="meta-val">${serviceTitle}</span>
      </div>
      <div class="meta-row">
        <span class="meta-label">Starting At</span>
        <span class="meta-val" style="font-size: 16px; color: #00796b;">${booking.time} (${booking.timezone || 'Africa/Cairo'})</span>
      </div>
      <div class="meta-row">
        <span class="meta-label">Joining Link</span>
        <span class="meta-val"><a href="${meetLink}" target="_blank" style="color: #FCAD35; font-weight: bold;">${meetLink}</a></span>
      </div>
    </div>

    <div style="text-align: center; margin: 28px 0;">
      <a href="${meetLink}" target="_blank" class="btn btn-meet" style="background-color: #FCAD35; color: #142D4E; text-decoration: none; font-size: 16px; padding: 16px 36px;">
        Join Google Meet Now
      </a>
    </div>
  `

  const text = `Starting in ${minutesBefore} Minutes!
Session: ${serviceTitle}
Time: ${booking.time}
Join Link: ${meetLink}`

  return {
    subject,
    html: emailLayout({
      title: subject,
      preheader: `Starting in ${minutesBefore} minutes: ${serviceTitle}. Join now!`,
      contentHtml,
    }),
    text,
  }
}

/**
 * 6. Reschedule Confirmation Email
 */
export function renderRescheduleConfirmedEmail(params: CommonEmailParams & {
  previousDate: string
  previousTime: string
  changedByRole: 'client' | 'expert' | 'admin'
  meetLink?: string
}): { subject: string; html: string; text: string } {
  const { booking, expertName, clientName, serviceTitle, previousDate, previousTime, changedByRole, meetLink, rescheduleUrl } = params

  const subject = `Session Rescheduled: ${serviceTitle} is now on ${booking.date} at ${booking.time}`

  const contentHtml = `
    <h2 class="h1">Session Rescheduled</h2>
    <p class="p">
      Your session has been successfully rescheduled by the <strong>${changedByRole}</strong>.
    </p>

    <div class="highlight-card">
      <div class="meta-row">
        <span class="meta-label">Service</span>
        <span class="meta-val">${serviceTitle}</span>
      </div>
      <div class="meta-row" style="opacity: 0.7;">
        <span class="meta-label">Previous Time</span>
        <span class="meta-val"><del>${previousDate} at ${previousTime}</del></span>
      </div>
      <div class="meta-row" style="background-color: #ecfdf5; margin: 8px -8px -8px; padding: 10px 8px; border-radius: 8px;">
        <span class="meta-label" style="color: #065f46;">New Date &amp; Time</span>
        <span class="meta-val" style="color: #065f46; font-size: 15px;">${booking.date} at ${booking.time} (${booking.timezone || 'Africa/Cairo'})</span>
      </div>
      ${meetLink ? `
      <div class="meta-row">
        <span class="meta-label">Google Meet Link</span>
        <span class="meta-val"><a href="${meetLink}" target="_blank" style="color: #FCAD35; font-weight: bold;">${meetLink}</a></span>
      </div>` : ''}
    </div>

    ${meetLink ? `
      <div style="text-align: center; margin: 24px 0;">
        <a href="${meetLink}" target="_blank" class="btn btn-meet" style="background-color: #FCAD35; color: #142D4E; text-decoration: none;">Open Google Meet</a>
      </div>
    ` : ''}

    ${rescheduleUrl ? `
      <p class="p" style="font-size: 12px; color: #8b94a1; text-align: center;">
        <a href="${rescheduleUrl}" style="color: #FCAD35; font-weight: 600;">View Updated Booking Page</a>
      </p>
    ` : ''}
  `

  const text = `Session Rescheduled:
Service: ${serviceTitle}
Previous: ${previousDate} at ${previousTime}
New Time: ${booking.date} at ${booking.time}
${meetLink ? `Google Meet Link: ${meetLink}\n` : ''}`

  return {
    subject,
    html: emailLayout({
      title: subject,
      preheader: `Your session has been rescheduled to ${booking.date} at ${booking.time}.`,
      contentHtml,
    }),
    text,
  }
}

/**
 * 7. Post-Session Attendance Prompt Email
 */
export function renderAttendancePromptEmail(params: CommonEmailParams & {
  party: 'client' | 'expert'
  attendanceUrl: string
  reportingWindowHours: number
}): { subject: string; html: string; text: string } {
  const { booking, expertName, clientName, serviceTitle, party, attendanceUrl, reportingWindowHours } = params
  const isClient = party === 'client'

  const subject = `Please Confirm: Did your session take place? [${booking.reference || 'BK'}]`

  const contentHtml = `
    <h2 class="h1">Did Your Session Take Place?</h2>
    <p class="p">
      Hello ${isClient ? clientName : expertName}, your scheduled session <strong>${serviceTitle}</strong> has ended.
    </p>
    <p class="p">
      To maintain quality and keep accurate records, please confirm whether the session took place and whether both parties attended.
    </p>

    <div class="highlight-card">
      <div class="meta-row">
        <span class="meta-label">Session</span>
        <span class="meta-val">${serviceTitle}</span>
      </div>
      <div class="meta-row">
        <span class="meta-label">Date &amp; Time</span>
        <span class="meta-val">${booking.date} at ${booking.time}</span>
      </div>
      <div class="meta-row">
        <span class="meta-label">Reporting Window</span>
        <span class="meta-val">Within ${reportingWindowHours} hours</span>
      </div>
    </div>

    <div style="text-align: center; margin: 28px 0;">
      <a href="${attendanceUrl}" target="_blank" class="btn" style="background-color: #FCAD35; color: #142D4E; text-decoration: none;">Confirm Session Attendance</a>
    </div>

    <p class="p" style="font-size: 12px; color: #8b94a1; text-align: center;">
      If you experienced any issues or the other party was absent, you will be able to report it on the confirmation page.
    </p>
  `

  const text = `Did your session take place?
Session: ${serviceTitle}
Date & Time: ${booking.date} at ${booking.time}
Please confirm attendance within ${reportingWindowHours} hours: ${attendanceUrl}`

  return {
    subject,
    html: emailLayout({
      title: subject,
      preheader: `Please confirm attendance for ${serviceTitle}.`,
      contentHtml,
    }),
    text,
  }
}

/**
 * 8. Attendance Dispute Notification to Admin
 */
export function renderAttendanceDisputeAdminEmail(params: CommonEmailParams & {
  expertReport: string
  clientReport: string
  adminDisputeUrl: string
}): { subject: string; html: string; text: string } {
  const { booking, expertName, clientName, serviceTitle, expertReport, clientReport, adminDisputeUrl } = params

  const subject = `[Dispute Alert] Conflicting Attendance for Booking ${booking.reference || booking._id?.toString()}`

  const contentHtml = `
    <h2 class="h1" style="color: #b83a2c;">Attendance Dispute Flagged</h2>
    <p class="p">
      The client and expert submitted conflicting attendance reports for booking <strong>#${booking.reference || booking._id?.toString()}</strong>.
    </p>

    <div class="highlight-card">
      <div class="meta-row">
        <span class="meta-label">Service</span>
        <span class="meta-val">${serviceTitle}</span>
      </div>
      <div class="meta-row">
        <span class="meta-label">Expert (${expertName}) Report</span>
        <span class="meta-val" style="color: #b83a2c; font-weight: bold;">${expertReport}</span>
      </div>
      <div class="meta-row">
        <span class="meta-label">Client (${clientName}) Report</span>
        <span class="meta-val" style="color: #b83a2c; font-weight: bold;">${clientReport}</span>
      </div>
      <div class="meta-row">
        <span class="meta-label">Session Date</span>
        <span class="meta-val">${booking.date} at ${booking.time}</span>
      </div>
    </div>

    <div style="text-align: center; margin: 24px 0;">
      <a href="${adminDisputeUrl}" target="_blank" class="btn btn-secondary" style="background-color: #FCAD35; color: #142D4E; text-decoration: none;">Review &amp; Resolve Dispute</a>
    </div>
  `

  const text = `Attendance Dispute Flagged:
Booking: ${booking.reference || ''}
Expert (${expertName}): ${expertReport}
Client (${clientName}): ${clientReport}
Resolve at: ${adminDisputeUrl}`

  return {
    subject,
    html: emailLayout({
      title: subject,
      preheader: `Conflicting attendance reports for booking ${booking.reference || ''}.`,
      contentHtml,
    }),
    text,
  }
}

/**
 * 9. Post-Session Review Invitation Email to Client
 * Sent automatically once the post-session refund/problem reporting period ends and nothing is on hold.
 */
export function renderReviewInviteEmail(params: CommonEmailParams & {
  reviewUrl: string
}): { subject: string; html: string; text: string } {
  const { booking, expertName, clientName, serviceTitle, reviewUrl } = params

  const subject = `How was your session with ${expertName}? Share your review — Bok Bok`

  const contentHtml = `
    <h2 class="h1">Your Review Window Is Now Open</h2>
    <p class="p">
      Hi ${clientName},<br/><br/>
      We hope you had a valuable session with <strong>${expertName}</strong> for <strong>${serviceTitle}</strong>!
      Your feedback helps other learners discover great experts and helps us keep Bok Bok's quality high.
    </p>

    <div class="highlight-card">
      <div class="meta-row">
        <span class="meta-label">Session</span>
        <span class="meta-val">${serviceTitle}</span>
      </div>
      <div class="meta-row">
        <span class="meta-label">Expert</span>
        <span class="meta-val">${expertName}</span>
      </div>
      <div class="meta-row">
        <span class="meta-label">Date</span>
        <span class="meta-val">${booking.date} at ${booking.time}</span>
      </div>
      <div class="meta-row">
        <span class="meta-label">Reference</span>
        <span class="meta-val">${booking.reference || booking._id?.toString() || ''}</span>
      </div>
    </div>

    <div style="text-align: center; margin: 28px 0;">
      <a href="${reviewUrl}" target="_blank" class="btn" style="background-color: #FCAD35; color: #142D4E; text-decoration: none;">Rate &amp; Review Your Session</a>
    </div>

    <p class="p" style="font-size: 13px; color: #637084;">
      It only takes 30 seconds — you can rate both the expert and the service directly on your booking page.
    </p>
  `

  const text = `Hi ${clientName},

Your review window is now open for your session "${serviceTitle}" with ${expertName} (${booking.date} at ${booking.time}).

Please share your rating and feedback here:
${reviewUrl}

Thank you for using Bok Bok!`

  return {
    subject,
    html: emailLayout({
      title: subject,
      preheader: `Share your rating and review for your session with ${expertName}.`,
      contentHtml,
    }),
    text,
  }
}

function escapeHtmlEmail(str?: string | null): string {
  if (!str) return ''
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/**
 * 10. Booking Cancelled Email (to Client or Expert)
 */
export function renderBookingCancelledEmail(params: {
  booking: BookingDoc
  expertName: string
  clientName: string
  serviceTitle: string
  recipientRole: 'client' | 'expert'
  cancelledByRole: 'client' | 'expert' | 'admin'
  reason?: string
  refundPercentage: number
  refundAmount: number
  requiresAdminRefund: boolean
  bookingUrl: string
}) {
  const {
    booking,
    expertName,
    clientName,
    serviceTitle,
    recipientRole,
    cancelledByRole,
    reason,
    refundPercentage,
    refundAmount,
    requiresAdminRefund,
    bookingUrl,
  } = params

  const isClient = recipientRole === 'client'
  const ref = booking.reference || booking._id?.toString() || ''
  const currency = booking.currency || 'EGP'
  const subject = isClient
    ? `Booking Cancelled: ${serviceTitle} (#${ref})`
    : `Session Cancelled by ${cancelledByRole === 'client' ? clientName : cancelledByRole}: ${serviceTitle} (#${ref})`

  const refundBlock = isClient
    ? requiresAdminRefund
      ? `<div class="alert-box">
          <strong>InstaPay Refund Request Submitted (${refundPercentage}% · ${refundAmount} ${escapeHtmlEmail(currency)}):</strong><br/>
          Based on the booking's cancellation policy, you are eligible for a refund of <strong>${refundAmount} ${escapeHtmlEmail(currency)}</strong>.
          Because this session was paid via InstaPay, your refund request has been sent to our admin team for processing.
        </div>`
      : refundAmount > 0
        ? `<div class="success-box">
            <strong>Eligible Refund:</strong> ${refundPercentage}% (${refundAmount} ${escapeHtmlEmail(currency)}) according to the booking's cancellation policy.
          </div>`
        : `<div class="highlight-card">
            <strong>Refund Summary:</strong> 0% refund (0 ${escapeHtmlEmail(currency)}) according to the booking's cancellation policy.
          </div>`
    : `<div class="highlight-card">
        This time slot (${escapeHtmlEmail(booking.date)} at ${escapeHtmlEmail(booking.time)}) has been released back to your availability.
      </div>`

  const contentHtml = `
    <h1 class="h1">${isClient ? 'Your Booking Has Been Cancelled' : 'A Scheduled Session Was Cancelled'}</h1>
    <p class="p">
      ${isClient ? `Hi ${escapeHtmlEmail(clientName)},` : `Hi ${escapeHtmlEmail(expertName)},`}
    </p>
    <p class="p">
      ${isClient
      ? `Your session <strong>${escapeHtmlEmail(serviceTitle)}</strong> with <strong>${escapeHtmlEmail(expertName)}</strong> has been cancelled.`
      : `The session <strong>${escapeHtmlEmail(serviceTitle)}</strong> with <strong>${escapeHtmlEmail(clientName)}</strong> has been cancelled.`}
    </p>

    <div class="highlight-card">
      <div class="meta-row">
        <span class="meta-label">Reference</span>
        <span class="meta-val">#${escapeHtmlEmail(ref)}</span>
      </div>
      <div class="meta-row">
        <span class="meta-label">Session</span>
        <span class="meta-val">${escapeHtmlEmail(serviceTitle)}</span>
      </div>
      <div class="meta-row">
        <span class="meta-label">Original Date &amp; Time</span>
        <span class="meta-val">${escapeHtmlEmail(booking.date)} at ${escapeHtmlEmail(booking.time)}</span>
      </div>
      ${reason ? `<div class="meta-row">
        <span class="meta-label">Cancellation Reason</span>
        <span class="meta-val">${escapeHtmlEmail(reason)}</span>
      </div>` : ''}
    </div>

    ${refundBlock}

    <div style="text-align: center; margin: 24px 0;">
      <a href="${bookingUrl}" target="_blank" class="btn" style="background-color: #FCAD35; color: #142D4E; text-decoration: none;">View Booking Details</a>
    </div>
  `

  const text = `${subject}

Session: ${serviceTitle}
Date & Time: ${booking.date} at ${booking.time}
Reference: #${ref}
${reason ? `Reason: ${reason}\n` : ''}${isClient
      ? requiresAdminRefund
        ? `Refund Status: InstaPay refund request of ${refundAmount} ${currency} (${refundPercentage}%) has been sent to our admin team.`
        : `Eligible Refund: ${refundAmount} ${currency} (${refundPercentage}%).`
      : 'Your time slot has been released.'
    }

View Booking: ${bookingUrl}`

  return {
    subject,
    html: emailLayout({
      title: subject,
      preheader: `Booking #${ref} has been cancelled.`,
      contentHtml,
    }),
    text,
  }
}

/**
 * 11. Admin Cancellation & InstaPay Refund Request Email
 */
export function renderAdminRefundRequestEmail(params: {
  booking: BookingDoc
  expertName: string
  clientName: string
  serviceTitle: string
  reason?: string
  instapayAddress?: string
  policyType: string
  hoursBeforeSession: number
  refundPercentage: number
  refundAmount: number
  adminBookingsUrl: string
}) {
  const {
    booking,
    expertName,
    clientName,
    serviceTitle,
    reason,
    instapayAddress,
    policyType,
    hoursBeforeSession,
    refundPercentage,
    refundAmount,
    adminBookingsUrl,
  } = params

  const ref = booking.reference || booking._id?.toString() || ''
  const currency = booking.currency || 'EGP'
  const subject = `[Action Required] InstaPay Refund Request (${refundAmount} ${currency}) — #${ref}`

  const contentHtml = `
    <h1 class="h1">InstaPay Cancellation &amp; Refund Request</h1>
    <p class="p">
      A booking paid via <strong>InstaPay</strong> was cancelled and qualifies for a policy-based refund. Please review and transfer the refund amount to the client.
    </p>

    <div class="alert-box">
      <strong>Refund Amount Due:</strong> ${refundAmount} ${escapeHtmlEmail(currency)} (${refundPercentage}% of ${booking.amount || 0} ${escapeHtmlEmail(currency)})<br/>
      <strong>Policy Applied:</strong> ${escapeHtmlEmail(policyType)} (${Math.floor(hoursBeforeSession)}h remaining before session)
    </div>

    <div class="highlight-card">
      <div class="meta-row">
        <span class="meta-label">Booking Reference</span>
        <span class="meta-val">#${escapeHtmlEmail(ref)}</span>
      </div>
      <div class="meta-row">
        <span class="meta-label">Client</span>
        <span class="meta-val">${escapeHtmlEmail(clientName)} (${escapeHtmlEmail(booking.clientEmail)})</span>
      </div>
      ${booking.clientPhone ? `<div class="meta-row">
        <span class="meta-label">Client Phone</span>
        <span class="meta-val">${escapeHtmlEmail(booking.clientPhone)}</span>
      </div>` : ''}
      ${instapayAddress ? `<div class="meta-row">
        <span class="meta-label">Client InstaPay Handle / Phone</span>
        <span class="meta-val">${escapeHtmlEmail(instapayAddress)}</span>
      </div>` : ''}
      <div class="meta-row">
        <span class="meta-label">Expert &amp; Service</span>
        <span class="meta-val">${escapeHtmlEmail(expertName)} · ${escapeHtmlEmail(serviceTitle)}</span>
      </div>
      <div class="meta-row">
        <span class="meta-label">Session Slot</span>
        <span class="meta-val">${escapeHtmlEmail(booking.date)} at ${escapeHtmlEmail(booking.time)}</span>
      </div>
      ${reason ? `<div class="meta-row">
        <span class="meta-label">Cancellation Reason</span>
        <span class="meta-val">${escapeHtmlEmail(reason)}</span>
      </div>` : ''}
    </div>

    <div style="text-align: center; margin: 24px 0;">
      <a href="${adminBookingsUrl}" target="_blank" class="btn" style="background-color: #FCAD35; color: #142D4E; text-decoration: none;">Review &amp; Process Refund in Admin</a>
    </div>
  `

  const text = `InstaPay Refund Request Required

Reference: #${ref}
Client: ${clientName} (${booking.clientEmail}) ${booking.clientPhone ? `| Phone: ${booking.clientPhone}` : ''}
${instapayAddress ? `InstaPay Handle/Phone: ${instapayAddress}\n` : ''}Expert & Service: ${expertName} - ${serviceTitle}
Original Slot: ${booking.date} at ${booking.time}
Policy: ${policyType} (${Math.floor(hoursBeforeSession)}h before session)
Refund Amount Due: ${refundAmount} ${currency} (${refundPercentage}%)
${reason ? `Reason: ${reason}\n` : ''}
Process in Admin Panel: ${adminBookingsUrl}`

  return {
    subject,
    html: emailLayout({
      title: subject,
      preheader: `InstaPay refund request of ${refundAmount} ${currency} for booking #${ref}.`,
      contentHtml,
    }),
    text,
  }
}

/**
 * 12. Refund Processed Notification Email (to Client)
 */
export function renderRefundProcessedEmail(params: {
  booking: BookingDoc
  clientName: string
  serviceTitle: string
  refundAmount: number
  refundPercentage: number
  refundReference?: string
  adminNotes?: string
  bookingUrl: string
}) {
  const {
    booking,
    clientName,
    serviceTitle,
    refundAmount,
    refundPercentage,
    refundReference,
    adminNotes,
    bookingUrl,
  } = params

  const ref = booking.reference || booking._id?.toString() || ''
  const currency = booking.currency || 'EGP'
  const subject = `Your InstaPay Refund Has Been Processed (#${ref})`

  const contentHtml = `
    <h1 class="h1">Your Refund Has Been Sent!</h1>
    <p class="p">Hi ${escapeHtmlEmail(clientName)},</p>
    <p class="p">
      Our admin team has processed your InstaPay refund for your cancelled session <strong>${escapeHtmlEmail(serviceTitle)}</strong>.
    </p>

    <div class="success-box">
      <strong>Refunded Amount:</strong> ${refundAmount} ${escapeHtmlEmail(currency)} (${refundPercentage}%)<br/>
      ${refundReference ? `<strong>Transfer Reference:</strong> ${escapeHtmlEmail(refundReference)}<br/>` : ''}
      ${adminNotes ? `<strong>Note:</strong> ${escapeHtmlEmail(adminNotes)}` : ''}
    </div>

    <div style="text-align: center; margin: 24px 0;">
      <a href="${bookingUrl}" target="_blank" class="btn" style="background-color: #FCAD35; color: #142D4E; text-decoration: none;">View Booking Details</a>
    </div>
  `

  const text = `Hi ${clientName},

Your InstaPay refund of ${refundAmount} ${currency} (${refundPercentage}%) for cancelled booking #${ref} (${serviceTitle}) has been processed.
${refundReference ? `Transfer Reference: ${refundReference}\n` : ''}${adminNotes ? `Notes: ${adminNotes}\n` : ''}
View Booking: ${bookingUrl}`

  return {
    subject,
    html: emailLayout({
      title: subject,
      preheader: `Your InstaPay refund of ${refundAmount} ${currency} has been processed.`,
      contentHtml,
    }),
    text,
  }
}


