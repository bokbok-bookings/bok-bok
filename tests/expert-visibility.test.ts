import test from 'node:test'
import assert from 'node:assert/strict'
import {
  isExpertPubliclyActive,
  isExpertDeleted,
  isExpertSuspended,
  buildArchivedExpertSlug,
  PUBLIC_ACTIVE_EXPERT_FILTER,
} from '../lib/experts/visibility'

test('Expert Visibility: approved & legacy experts are publicly active', () => {
  assert.equal(isExpertPubliclyActive({ status: 'approved', isDeleted: false }), true)
  assert.equal(isExpertPubliclyActive({ status: 'approved' }), true)
  assert.equal(isExpertPubliclyActive({}), true) // Legacy seeded doc without status field
})

test('Expert Visibility: suspended, pending, rejected, and soft-deleted experts are hidden', () => {
  assert.equal(isExpertPubliclyActive({ status: 'suspended' }), false)
  assert.equal(isExpertSuspended({ status: 'suspended' }), true)

  assert.equal(isExpertPubliclyActive({ status: 'pending_review' }), false)
  assert.equal(isExpertPubliclyActive({ status: 'draft' }), false)
  assert.equal(isExpertPubliclyActive({ status: 'rejected' }), false)

  assert.equal(isExpertPubliclyActive({ status: 'deleted', isDeleted: true }), false)
  assert.equal(isExpertPubliclyActive({ status: 'approved', isDeleted: true }), false)
  assert.equal(isExpertDeleted({ status: 'deleted' }), true)
  assert.equal(isExpertDeleted({ isDeleted: true }), true)
  assert.equal(isExpertPubliclyActive(null), false)
  assert.equal(isExpertPubliclyActive(undefined), false)
})

test('Soft Delete Slug Archiving: releases original slug cleanly and avoids double-suffixing', () => {
  const archived = buildArchivedExpertSlug('ahmed-hassan', 1732971200000)
  assert.equal(archived, 'ahmed-hassan_deleted_1732971200000')

  const reArchived = buildArchivedExpertSlug(archived, 1732979999999)
  assert.equal(reArchived, 'ahmed-hassan_deleted_1732979999999')
})

test('MongoDB Public Filter: excludes isDeleted and restricts to approved or legacy', () => {
  assert.deepEqual(PUBLIC_ACTIVE_EXPERT_FILTER, {
    isDeleted: { $ne: true },
    $or: [{ status: 'approved' }, { status: { $exists: false } }],
  })
})
