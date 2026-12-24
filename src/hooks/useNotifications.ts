import { useState, useEffect, useMemo, useCallback } from 'react'
import { selectCurrentUser } from '@/features/auth/slices/authSlice'
import { useAppSelector } from '@/hooks/redux'
import {
  useGetMyNotificationsQuery,
  useMarkDeliveryOpenedMutation,
  type NotificationItem as ServerNotification,
} from '@/features/core/api/notificationsApi'
import { isNotificationTypeKey, type NotificationTypeKey } from '@/features/core/notificationTypes'

export type NotificationType =
  | 'visit_reminder'
  | 'booking_update'
  | 'payment_received'
  | 'property_available'
  | 'system_message'
  | 'marketing'
  | 'general'

export interface NotificationItem {
  /** Delivery id, the value the `opened` route takes. */
  id: string
  type: NotificationType
  title: string
  message: string
  isRead: boolean
  /** ISO timestamp */
  createdAt: string
}

/**
 * Category of each backend notification type. Typed over the full `type_key`
 * union: a key the backend adds fails the type check until it is placed here.
 */
const TYPE_CATEGORY: Record<NotificationTypeKey, NotificationType> = {
  booking_confirmed: 'booking_update',
  payment_failed: 'booking_update',
  document_approved: 'system_message',
  chat_message: 'general',
  password_changed: 'system_message',
  security_alert: 'system_message',
  app_update: 'system_message',
  policy_update: 'system_message',
  promotion_generic: 'marketing',
  discount_offer: 'marketing',
  win_back: 'marketing',
  upsell_suggestion: 'marketing',
  onboarding_nudge: 'marketing',
  visit_reminder: 'visit_reminder',
  property_recommendation: 'property_available',
  daily_digest: 'marketing',
  flatmate_new_message: 'general',
  flatmate_new_match: 'general',
  flatmate_listing_approved: 'property_available',
  flatmate_listing_rejected: 'property_available',
  flatmate_account_suspended: 'system_message',
  flatmate_account_warned: 'system_message',
  flatmate_report_actioned: 'system_message',
  flatmate_report_dismissed: 'system_message',
  flatmate_visit_scheduled: 'visit_reminder',
  flatmate_visit_confirmed: 'visit_reminder',
  auction_alert_match: 'property_available',
  watchlist_new_filing: 'property_available',
  watchlist_possession_change: 'property_available',
  watchlist_price_change: 'property_available',
  watchlist_stage_change: 'property_available',
  admin_broadcast: 'system_message',
}

/** Category from the backend `type` field. A missing or unknown type is `general`. */
function categoryOf(type: string | null | undefined): NotificationType {
  return type && isNotificationTypeKey(type) ? TYPE_CATEGORY[type] : 'general'
}

function toNotificationItem(entry: ServerNotification): NotificationItem {
  return {
    id: entry.id,
    type: categoryOf(entry.type),
    title: entry.title,
    message: entry.body,
    isRead: entry.read_at != null,
    createdAt: entry.created_at ?? new Date().toISOString(),
  }
}

/** The signed-in user's own inbox. */
export const useNotifications = () => {
  const accountId = useAppSelector(selectCurrentUser)?.supabase_user_id ?? null
  const { currentData, isFetching } = useGetMyNotificationsQuery({ limit: 50 }, { skip: !accountId })
  const [markDeliveryOpened] = useMarkDeliveryOpenedMutation()

  // Ids already reported as opened, so they show as read without waiting for a refetch.
  const [openedIds, setOpenedIds] = useState<Set<string>>(new Set())
  useEffect(() => setOpenedIds(new Set()), [accountId])

  const notifications = useMemo(
    () => (currentData?.items ?? [])
      .map(toNotificationItem)
      .map((item) => openedIds.has(item.id) ? { ...item, isRead: true } : item)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [currentData, openedIds],
  )
  const unreadCount = useMemo(() => notifications.filter((n) => !n.isRead).length, [notifications])

  const markOpened = useCallback((ids: string[]) => {
    setOpenedIds((prev) => new Set([...prev, ...ids]))
    for (const deliveryId of ids) {
      void markDeliveryOpened({ deliveryId }).unwrap().catch(() => {
        // Best effort: the next refetch shows the server's state.
      })
    }
  }, [markDeliveryOpened])

  const markAsRead = useCallback((id: string) => markOpened([id]), [markOpened])
  const markAllAsRead = useCallback(
    () => markOpened(notifications.filter((n) => !n.isRead).map((n) => n.id)),
    [markOpened, notifications],
  )

  return { notifications, unreadCount, isFetching, markAsRead, markAllAsRead }
}
