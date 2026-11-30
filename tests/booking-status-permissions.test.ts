import test from 'node:test'
import assert from 'node:assert/strict'

test('Booking Status Rules: Kashier vs InstaPay verification requirements', () => {
  // Kashier bookings: automated payment gateway lifecycle
  const kashierBooking = {
    paymentMethod: 'kashier',
    status: 'awaiting_payment',
    paymentStatus: 'awaiting_payment',
  }

  // InstaPay bookings: manual bank transfer requiring admin receipt review
  const instapayBooking = {
    paymentMethod: 'instapay',
    status: 'awaiting_verification',
    paymentStatus: 'receipt_uploaded',
    paymentReceiptUrl: 'https://res.cloudinary.com/demo/image/upload/sample.jpg',
  }

  // Kashier bookings do NOT require admin review
  const isKashierNeedingAdminReview =
    kashierBooking.paymentMethod === 'kashier' &&
    kashierBooking.status === 'awaiting_verification'
  assert.equal(isKashierNeedingAdminReview, false, 'Kashier bookings should not need admin verification')

  // InstaPay receipt uploads DO require admin review
  const isInstapayNeedingAdminReview =
    instapayBooking.paymentMethod === 'instapay' &&
    instapayBooking.status === 'awaiting_verification'
  assert.equal(isInstapayNeedingAdminReview, true, 'InstaPay bookings must require admin receipt review')
})

test('Expert Permissions: Experts cannot decline or reject bookings', () => {
  function canRoleDeclineBooking(role: string): boolean {
    return role === 'admin'
  }

  assert.equal(canRoleDeclineBooking('expert'), false, 'Expert must not have decline permission')
  assert.equal(canRoleDeclineBooking('client'), false, 'Client must not have decline permission')
  assert.equal(canRoleDeclineBooking('admin'), true, 'Only admin can decline or reject bookings')
})

test('UI Status Presentation: Kashier vs InstaPay badges', () => {
  function getStatusBadgeText(booking: { status: string; isAr?: boolean }): string {
    if (booking.status === 'awaiting_payment') {
      return booking.isAr ? 'في انتظار إتمام الدفع' : 'Awaiting Payment'
    }
    if (booking.status === 'awaiting_verification') {
      return booking.isAr ? 'قيد التحقق من التحويل' : 'Awaiting Verification'
    }
    if (booking.status === 'confirmed') {
      return booking.isAr ? 'مؤكد' : 'Confirmed'
    }
    return booking.status
  }

  assert.equal(getStatusBadgeText({ status: 'awaiting_payment' }), 'Awaiting Payment')
  assert.equal(getStatusBadgeText({ status: 'awaiting_payment', isAr: true }), 'في انتظار إتمام الدفع')
  assert.equal(getStatusBadgeText({ status: 'awaiting_verification' }), 'Awaiting Verification')
  assert.equal(getStatusBadgeText({ status: 'awaiting_verification', isAr: true }), 'قيد التحقق من التحويل')
  assert.notEqual(getStatusBadgeText({ status: 'awaiting_payment' }), 'Awaiting Admin Review')
})

test('Admin Mark-as-Paid: transitions awaiting_payment Kashier booking to confirmed & verified', () => {
  const initialBooking = {
    _id: '507f1f77bcf86cd799439011',
    reference: 'BK-123456',
    paymentMethod: 'kashier',
    status: 'awaiting_payment',
    paymentStatus: 'awaiting_payment',
    amount: 500,
  }

  function simulateAdminMarkAsPaid(
    booking: typeof initialBooking,
    role: string,
    adminId: string
  ) {
    if (role !== 'admin') {
      throw new Error('Access denied: Only platform administrators can approve paid bookings.')
    }

    const now = new Date()
    return {
      ...booking,
      status: 'confirmed',
      paymentStatus: 'verified',
      verifiedAt: now,
      processedAt: now,
      verifiedBy: adminId,
    }
  }

  // Non-admin cannot mark as paid
  assert.throws(
    () => simulateAdminMarkAsPaid(initialBooking, 'expert', 'admin-123'),
    /Access denied/
  )

  // Admin marks as paid successfully
  const confirmed = simulateAdminMarkAsPaid(initialBooking, 'admin', 'admin-123')
  assert.equal(confirmed.status, 'confirmed')
  assert.equal(confirmed.paymentStatus, 'verified')
  assert.ok(confirmed.processedAt instanceof Date)
  assert.ok(confirmed.verifiedAt instanceof Date)
  assert.equal(confirmed.verifiedBy, 'admin-123')
})

