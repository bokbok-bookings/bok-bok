import { NextResponse } from 'next/server'
import crypto from 'crypto'
import bcrypt from 'bcryptjs'
import { ObjectId } from 'mongodb'
import { getUsersCollection, getExpertsCollection } from '@/lib/db'
import { createSession } from '@/lib/auth/session'
import { sendTransactionalEmail } from '@/lib/email/mailer'
import { renderEmailVerificationEmail } from '@/lib/email/templates'
import { getAppBaseUrl } from '@/lib/email/scheduler'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  try {
    const body = await request.json()
    const {
      email: rawEmail,
      password,
      displayName,
      fName: rawFName,
      lName: rawLName,
      role: rawRole,
      accountType: rawAccountType,
    } = body

    const cleanFName = rawFName ? String(rawFName).trim() : String(displayName || '').trim().split(/\s+/)[0] || ''
    const cleanLName = rawLName
      ? String(rawLName).trim()
      : String(displayName || '')
        .trim()
        .split(/\s+/)
        .slice(1)
        .join(' ') || ''

    const name = `${cleanFName} ${cleanLName}`.trim() || String(displayName || '').trim()

    if (!rawEmail || !password || !name) {
      return NextResponse.json(
        { success: false, error: 'First name, last name, email, and password are required' },
        { status: 400 }
      )
    }

    if (password.length < 6) {
      return NextResponse.json(
        { success: false, error: 'Password must be at least 6 characters' },
        { status: 400 }
      )
    }

    const email = String(rawEmail).trim().toLowerCase()
    const role = rawRole === 'expert' ? 'expert' : 'client'
    const accountType = rawAccountType === 'organization' ? 'organization' : 'expert'

    const usersCol = await getUsersCollection()
    const escapedEmail = email.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const existing = await usersCol.findOne({
      $or: [
        { email },
        { email: { $regex: new RegExp(`^${escapedEmail}$`, 'i') } },
      ],
    })

    if (existing) {
      if (!existing.passwordHash || existing.passwordHash.trim() === '') {
        return NextResponse.json(
          {
            success: false,
            isGoogleAccount: true,
            error:
              'An account with this email was registered using Google. Please sign in with Google, or click "Forgot password?" on the login page to set a password.',
            errorAr:
              'تم تسجيل هذا الحساب مسبقاً باستخدام Google. يرجى تسجيل الدخول عبر Google أو استخدام "نسيت كلمة المرور؟" في صفحة تسجيل الدخول لتعيين كلمة مرور.',
          },
          { status: 409 }
        )
      }

      return NextResponse.json(
        {
          success: false,
          error: 'An account with this email already exists. Please sign in or reset your password.',
          errorAr: 'يوجد حساب مسجل بهذا البريد الإلكتروني بالفعل. يرجى تسجيل الدخول أو استعادة كلمة المرور.',
        },
        { status: 409 }
      )
    }

    const salt = await bcrypt.genSalt(10)
    const passwordHash = await bcrypt.hash(password, salt)

    const userId = new ObjectId()
    let expertId: ObjectId | undefined = undefined

    if (role === 'expert') {
      expertId = new ObjectId()
      const expertsCol = await getExpertsCollection()

      // Generate a clean slug from fName and lName
      const slugSource = cleanFName && cleanLName ? `${cleanFName}-${cleanLName}` : name
      const baseSlug =
        slugSource
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/(^-|-$)+/g, '') || `expert-${Date.now().toString(36)}`

      let finalSlug = baseSlug
      const existingSlug = await expertsCol.findOne({ slug: finalSlug })
      if (existingSlug) {
        finalSlug = `${baseSlug}-${Math.floor(1000 + Math.random() * 9000)}`
      }

      await expertsCol.insertOne({
        _id: expertId,
        id: expertId.toString(),
        userId: userId,
        accountType,
        fName: cleanFName,
        lName: cleanLName,
        name: name,
        slug: finalSlug,
        role: 'Consultant',
        location: 'Cairo, Egypt',
        image: '',
        avatarUrl: '',
        rating: '',
        reviews: 0,
        price: '500 EGP',
        priceNumber: 500,
        tags: [],
        durationMinutes: 30,
        about: '',
        bio: '',
        status: 'draft',
        preferredPayoutMethod: 'instapay',
        createdAt: new Date(),
        updatedAt: new Date(),
      })
    }

    const verificationToken = crypto.randomBytes(32).toString('hex')
    const verificationExpires = new Date(Date.now() + 24 * 60 * 60 * 1000) // 24 hours

    await usersCol.insertOne({
      _id: userId,
      email,
      passwordHash,
      authProvider: 'local',
      displayName: name,
      fName: cleanFName,
      lName: cleanLName,
      accountType: role === 'expert' ? accountType : undefined,
      role,
      expertId,
      status: 'pending',
      emailVerified: false,
      emailVerificationToken: verificationToken,
      emailVerificationExpiresAt: verificationExpires,
      createdAt: new Date(),
      updatedAt: new Date(),
      lastLoginAt: new Date(),
    })

    // Send verification email via Brevo SMTP
    try {
      const baseUrl = getAppBaseUrl()
      const verificationUrl = `${baseUrl}/api/auth/verify?token=${verificationToken}`
      const emailContent = renderEmailVerificationEmail({
        name,
        verificationUrl,
      })

      await sendTransactionalEmail({
        emailType: 'email_verification',
        recipientEmail: email,
        recipientName: name,
        recipientRole: role === 'expert' ? 'expert' : 'client',
        subject: emailContent.subject,
        html: emailContent.html,
        text: emailContent.text,
      })
    } catch (emailErr) {
      console.error('Failed to send verification email:', emailErr)
      // Do not block signup if email provider is temporarily unreachable
    }

    // Establish JWT session
    await createSession({
      id: userId.toString(),
      email,
      displayName: name,
      role,
      expertId: expertId?.toString(),
    })

    const redirectTo = role === 'expert' ? '/onboarding' : '/'

    return NextResponse.json({
      success: true,
      redirectTo,
      user: {
        id: userId.toString(),
        email,
        displayName: name,
        role,
        expertId: expertId?.toString(),
      },
    })
  } catch (error: any) {
    console.error('Signup error:', error)
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to create account' },
      { status: 500 }
    )
  }
}
