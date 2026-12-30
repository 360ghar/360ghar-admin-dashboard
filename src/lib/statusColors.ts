import type { BadgeProps } from '@/components/ui/badge'
import type { components } from '@/lib/api/schema.gen'

/**
 * Shared status-to-Badge variant mapper. Used by BookingCard, VisitCard,
 * and any other component that displays entity statuses as badges.
 */

type BookingStatus = components['schemas']['BookingStatus']
type BookingPaymentStatus = components['schemas']['PaymentStatus']
type VisitStatus = components['schemas']['VisitStatus']

// Every map is typed over the generated union: a value the backend adds fails the type check until it is placed here.
const BOOKING_STATUS_COLORS: Record<BookingStatus, BadgeProps['variant']> = {
  pending: 'warning',
  confirmed: 'info',
  checked_in: 'info',
  checked_out: 'secondary',
  cancelled: 'destructive',
  completed: 'success',
}

const BOOKING_PAYMENT_STATUS_COLORS: Record<BookingPaymentStatus, BadgeProps['variant']> = {
  pending: 'warning',
  partial: 'warning',
  paid: 'success',
  refunded: 'outline',
  failed: 'destructive',
}

const VISIT_STATUS_COLORS: Record<VisitStatus, BadgeProps['variant']> = {
  requested: 'warning',
  confirmed: 'info',
  reschedule_suggested: 'warning',
  completed: 'success',
  cancelled: 'destructive',
}

/** Own-key lookup. An unknown value is `undefined`, never a real status. */
function lookup<T>(map: Record<string, T>, key: string | null | undefined): T | undefined {
  return key != null && Object.prototype.hasOwnProperty.call(map, key) ? map[key] : undefined
}

export function getBookingStatusColor(status: string | null | undefined): BadgeProps['variant'] {
  return lookup(BOOKING_STATUS_COLORS, status) ?? 'outline'
}

export function getBookingPaymentStatusColor(status: string | null | undefined): BadgeProps['variant'] {
  return lookup(BOOKING_PAYMENT_STATUS_COLORS, status) ?? 'outline'
}

export function getVisitStatusColor(status: string | null | undefined): BadgeProps['variant'] {
  return lookup(VISIT_STATUS_COLORS, status) ?? 'outline'
}

type RentChargeStatus = components['schemas']['RentChargeStatus']

const RENT_CHARGE_STATUS_COLORS: Record<RentChargeStatus, BadgeProps['variant']> = {
  pending: 'warning',
  partial: 'warning',
  paid: 'success',
  overdue: 'destructive',
  waived: 'outline',
}

export function getRentChargeStatusColor(status: string | null | undefined): BadgeProps['variant'] {
  return lookup(RENT_CHARGE_STATUS_COLORS, status) ?? 'outline'
}

type PropertyStatus = components['schemas']['PropertyStatus']
type ListingModerationStatus = components['schemas']['ListingModerationStatus']

const PROPERTY_STATUS_COLORS: Record<PropertyStatus, BadgeProps['variant']> = {
  available: 'success',
  sold: 'secondary',
  rented: 'secondary',
  under_offer: 'outline',
  maintenance: 'destructive',
}

const LISTING_MODERATION_STATUS_COLORS: Record<ListingModerationStatus, BadgeProps['variant']> = {
  pending_review: 'warning',
  live: 'success',
  paused: 'outline',
  rejected: 'destructive',
}

export function getPropertyStatusColor(status: string | null | undefined): BadgeProps['variant'] {
  return lookup(PROPERTY_STATUS_COLORS, status) ?? 'outline'
}

/** Badge variant for a flatmates listing moderation status (`pending_review`, `live`, `paused`, `rejected`). */
export function getListingModerationStatusColor(status: string | null | undefined): BadgeProps['variant'] {
  return lookup(LISTING_MODERATION_STATUS_COLORS, status) ?? 'outline'
}

type AIJobStatus = components['schemas']['AIJobStatus']
type TourModerationStatus = components['schemas']['TourModerationStatus']

const TOUR_JOB_STATUS_COLORS: Record<AIJobStatus, BadgeProps['variant']> = {
  pending: 'outline',
  processing: 'info',
  completed: 'success',
  failed: 'destructive',
  cancelled: 'outline',
}

const TOUR_MODERATION_STATUS_COLORS: Record<TourModerationStatus, BadgeProps['variant']> = {
  none: 'outline',
  flagged: 'warning',
  approved: 'success',
  rejected: 'destructive',
}

/** Badge variant for a tour AI job status (`pending`, `processing`, `completed`, `failed`, `cancelled`). */
export function getTourJobStatusColor(status: string | null | undefined): BadgeProps['variant'] {
  return lookup(TOUR_JOB_STATUS_COLORS, status) ?? 'outline'
}

/** Badge variant for a tour moderation status (`none`, `flagged`, `approved`, `rejected`). */
export function getTourModerationStatusColor(status: string | null | undefined): BadgeProps['variant'] {
  return lookup(TOUR_MODERATION_STATUS_COLORS, status) ?? 'outline'
}
