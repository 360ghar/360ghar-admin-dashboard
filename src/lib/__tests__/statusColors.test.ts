import { describe, expect, it } from 'vitest'
import {
  getVisitStatusColor,
  getPropertyStatusColor,
  getListingModerationStatusColor,
  getBookingStatusColor,
  getBookingPaymentStatusColor,
  getRentChargeStatusColor,
  getTourJobStatusColor,
  getTourModerationStatusColor,
} from '../statusColors'
import { getVisitStatusLabel } from '@/features/visits/constants'

describe('visit status wire labels', () => {
  it('maps backend wire values, not python member names', () => {
    expect(getVisitStatusLabel('requested')).toBe('Requested')
    expect(getVisitStatusLabel('reschedule_suggested')).toBe('Reschedule suggested')
    expect(getVisitStatusLabel('confirmed')).toBe('Confirmed')
  })

  it('does not treat scheduled/no_show as known wire labels', () => {
    // Unknown wire values pass through as raw status for display
    expect(getVisitStatusLabel('scheduled')).toBe('scheduled')
    expect(getVisitStatusLabel('no_show')).toBe('no_show')
  })

  it('returns badge variants for wire statuses', () => {
    expect(getVisitStatusColor('requested')).toBe('warning')
    expect(getVisitStatusColor('reschedule_suggested')).toBe('warning')
    expect(getVisitStatusColor('confirmed')).toBe('info')
    expect(getVisitStatusColor('completed')).toBe('success')
    expect(getVisitStatusColor('cancelled')).toBe('destructive')
    expect(getVisitStatusColor('scheduled')).toBe('outline')
  })
})

describe('extended status colors', () => {
  it('maps property and moderation statuses', () => {
    expect(getPropertyStatusColor('available')).toBe('success')
    expect(getListingModerationStatusColor('pending_review')).toBe('warning')
    expect(getListingModerationStatusColor('paused')).toBe('outline')
    // The old made-up labels are not backend values.
    expect(getListingModerationStatusColor('approved')).toBe('outline')
  })
})

describe('booking colour maps follow the backend vocabulary', () => {
  it('covers checked_in, checked_out and every payment status', () => {
    expect(getBookingStatusColor('checked_in')).toBe('info')
    expect(getBookingStatusColor('checked_out')).toBe('secondary')
    expect(getBookingStatusColor('refunded')).toBe('outline')
    expect(getBookingPaymentStatusColor('pending')).toBe('warning')
    expect(getBookingPaymentStatusColor('failed')).toBe('destructive')
    expect(getBookingPaymentStatusColor('unpaid')).toBe('outline')
  })
})

describe('rent charge colours', () => {
  it('marks what is overdue apart from what is still open or paid', () => {
    expect(getRentChargeStatusColor('overdue')).toBe('destructive')
    expect(getRentChargeStatusColor('partial')).toBe('warning')
    expect(getRentChargeStatusColor('paid')).toBe('success')
    expect(getRentChargeStatusColor('unknown')).toBe('outline')
  })
})

describe('tour job and tour moderation colours', () => {
  it('maps every AI job status', () => {
    expect(getTourJobStatusColor('pending')).toBe('outline')
    expect(getTourJobStatusColor('processing')).toBe('info')
    expect(getTourJobStatusColor('completed')).toBe('success')
    expect(getTourJobStatusColor('failed')).toBe('destructive')
    expect(getTourJobStatusColor('cancelled')).toBe('outline')
  })

  it('maps every tour moderation status', () => {
    expect(getTourModerationStatusColor('none')).toBe('outline')
    expect(getTourModerationStatusColor('flagged')).toBe('warning')
    expect(getTourModerationStatusColor('approved')).toBe('success')
    expect(getTourModerationStatusColor('rejected')).toBe('destructive')
  })

  it('gives the outline fallback for null, undefined, unknown and inherited keys', () => {
    expect(getTourJobStatusColor(null)).toBe('outline')
    expect(getTourJobStatusColor(undefined)).toBe('outline')
    expect(getTourJobStatusColor('queued')).toBe('outline')
    expect(getTourJobStatusColor('constructor')).toBe('outline')
    expect(getTourModerationStatusColor(null)).toBe('outline')
    expect(getTourModerationStatusColor('pending_review')).toBe('outline')
    expect(getTourModerationStatusColor('constructor')).toBe('outline')
  })
})
