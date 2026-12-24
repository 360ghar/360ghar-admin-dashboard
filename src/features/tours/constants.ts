import type {
  AdminTourModerationItem,
  AIJobQueue,
  AIJobStatus,
  AIJobType,
  CreditLedgerReason,
  TourModerationAction,
  TourModerationStatus,
  TourStatus,
  TourTier,
  TourVisibility,
} from '@/types/tours'

/** Own-key test. A key that an object inherits (for example `constructor`) is not a value. */
function hasOwn(map: object, key: string | null | undefined): key is string {
  return key != null && Object.prototype.hasOwnProperty.call(map, key)
}

/** Default page size of the tours admin lists (the backend default; the maximum is 100). */
export const TOURS_ADMIN_PAGE_SIZE = 20

// Every map is typed over a generated union: a value the backend adds fails the type check until it is placed here.

// ---------------------------------------------------------------------------
// AI jobs
// ---------------------------------------------------------------------------
export const TOUR_JOB_STATUS_LABELS: Record<AIJobStatus, string> = {
  pending: 'Pending',
  processing: 'Processing',
  completed: 'Completed',
  failed: 'Failed',
  cancelled: 'Cancelled',
}

export const TOUR_JOB_STATUSES = Object.keys(TOUR_JOB_STATUS_LABELS) as AIJobStatus[]

/** Stitch v3 moved from GPU to CPU. Each job row shows its recorded queue. */
export const TOUR_JOB_TYPE_LABELS: Record<AIJobType, string> = {
  analyze_scene: 'Analyze scene',
  analyze_scenes: 'Analyze all scenes',
  generate_description: 'Write scene description',
  generate_descriptions: 'Write all descriptions',
  generate_tour: 'Generate tour',
  optimize_tour: 'Optimize tour',
  spatial_connect: 'Connect scenes',
  analyze_floor_plan: 'Analyze floor plan',
  suggest_hotspots: 'Suggest hotspots',
  suggest_tour_hotspots: 'Suggest tour hotspots',
  panorama_stitch: 'Stitch panorama',
  pano_derive: 'Make panorama tiles',
  tour_media_purge: 'Delete tour media',
  pano_stitch_v3: 'Stitch panorama v3',
  pano_preprocess: 'Prepare panorama',
  building_massing: 'Build shell',
  atlas_draft: 'Create Atlas draft',
  stage_room: 'Stage or declutter room',
  floorplan_parse: 'Read floor plan',
  floorplan_build: 'Build floor plan (GPU)',
  floorplan_render: 'Render floor plan (GPU)',
  video_to_tour: 'Video to tour (GPU)',
  video_to_world: 'Video to 3D world (GPU)',
  depth: 'Estimate depth (GPU)',
  blur: 'Privacy blur (GPU)',
  inpaint: 'Inpaint (GPU)',
}

export const TOUR_JOB_TYPES = Object.keys(TOUR_JOB_TYPE_LABELS) as AIJobType[]

/** Label of a job type. `AdminAIJob.job_type` is a plain string, so an unknown type shows the raw value. */
export function tourJobTypeLabel(value: string): string {
  return hasOwn(TOUR_JOB_TYPE_LABELS, value) ? TOUR_JOB_TYPE_LABELS[value as AIJobType] : value
}

export const TOUR_JOB_QUEUE_LABELS: Record<AIJobQueue, string> = {
  cpu: 'CPU',
  gpu: 'GPU',
}

export const TOUR_JOB_QUEUES = Object.keys(TOUR_JOB_QUEUE_LABELS) as AIJobQueue[]

export function isTourJobStatus(value: string | null | undefined): value is AIJobStatus {
  return hasOwn(TOUR_JOB_STATUS_LABELS, value)
}

export function isTourJobType(value: string | null | undefined): value is AIJobType {
  return hasOwn(TOUR_JOB_TYPE_LABELS, value)
}

export function isTourJobQueue(value: string | null | undefined): value is AIJobQueue {
  return hasOwn(TOUR_JOB_QUEUE_LABELS, value)
}

// ---------------------------------------------------------------------------
// Credits
// ---------------------------------------------------------------------------
export const TOUR_TIER_LABELS: Record<TourTier, string> = {
  free: 'Free',
  agent: 'Agent',
  builder: 'Builder',
  team: 'Team',
}

export const TOUR_TIERS = Object.keys(TOUR_TIER_LABELS) as TourTier[]

export const CREDIT_LEDGER_REASON_LABELS: Record<CreditLedgerReason, string> = {
  monthly_grant: 'Monthly grant',
  reserve: 'Job reserve',
  refund: 'Job refund',
  adjust: 'Admin adjustment',
}

// ---------------------------------------------------------------------------
// Moderation
// ---------------------------------------------------------------------------
export const TOUR_MODERATION_STATUS_LABELS: Record<TourModerationStatus, string> = {
  none: 'Not reviewed',
  flagged: 'Flagged',
  approved: 'Approved',
  rejected: 'Rejected',
}

/** Status choices of the review queue. `none` is not offered, because it lists every tour. */
export const TOUR_MODERATION_QUEUE_STATUSES = ['flagged', 'rejected', 'approved'] as const satisfies readonly TourModerationStatus[]

export const TOUR_MODERATION_ACTION_LABELS: Record<TourModerationAction, string> = {
  flag: 'Flag',
  approve: 'Approve',
  reject: 'Reject',
}

export const TOUR_MODERATION_ACTIONS = Object.keys(TOUR_MODERATION_ACTION_LABELS) as TourModerationAction[]

/** The status that each action gives (backend `ACTION_STATUS` in `app/services/tour/moderation.py`). */
export const TOUR_MODERATION_ACTION_STATUS: Record<TourModerationAction, TourModerationStatus> = {
  flag: 'flagged',
  approve: 'approved',
  reject: 'rejected',
}

/** Actions that change the status of a tour. The action that gives the current status is left out (D9). */
export function tourModerationActionsFor(status: string | null | undefined): TourModerationAction[] {
  return TOUR_MODERATION_ACTIONS.filter((action) => TOUR_MODERATION_ACTION_STATUS[action] !== status)
}

export const TOUR_STATUS_LABELS: Record<TourStatus, string> = {
  draft: 'Draft',
  published: 'Published',
  archived: 'Archived',
}

export const TOUR_VISIBILITY_LABELS: Record<TourVisibility, string> = {
  private: 'Private',
  unlisted: 'Unlisted',
  public: 'Public',
}

/** Flagged and rejected tours are hidden on every public path. */
export function isHiddenModerationStatus(status: string | null | undefined): boolean {
  return status === 'flagged' || status === 'rejected'
}

// ---------------------------------------------------------------------------
// Preview link
// ---------------------------------------------------------------------------
/** Host of the public tours viewer. The fixed embed contract uses the same host. */
export const TOURS_WEB_ORIGIN = 'https://tours.360ghar.com'

/**
 * Public viewer link of a tour. The viewer opens only a tour that the public can see, so the card shows it only
 * when `tourPreviewUnavailableReason` gives null.
 */
export function tourPreviewUrl(tourId: string): string {
  return `${TOURS_WEB_ORIGIN}/view/${encodeURIComponent(tourId)}`
}

export const TOUR_PREVIEW_HIDDEN_TEXT = 'Preview is not available for hidden tours yet'
export const TOUR_PREVIEW_NOT_PUBLIC_TEXT = 'Preview is not available for tours that are not public'

/**
 * Why the viewer link cannot open a tour, or null when it can. The backend (`get_tour`) gives 404 to every caller
 * except the owner, admins too, unless the tour is published, not private, and not flagged or rejected. The admin
 * API has no read path for a hidden tour yet (gap G3 of the plan).
 */
export function tourPreviewUnavailableReason(
  item: Pick<AdminTourModerationItem, 'status' | 'visibility' | 'moderation_status'>,
): string | null {
  if (isHiddenModerationStatus(item.moderation_status)) return TOUR_PREVIEW_HIDDEN_TEXT
  if (item.status !== 'published' || item.visibility === 'private') return TOUR_PREVIEW_NOT_PUBLIC_TEXT
  return null
}
