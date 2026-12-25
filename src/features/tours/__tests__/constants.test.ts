import { describe, expect, it } from 'vitest'
import type { TourModerationStatus, TourStatus, TourVisibility } from '@/types/tours'
import {
  CREDIT_LEDGER_REASON_LABELS,
  TOUR_JOB_QUEUE_LABELS,
  TOUR_JOB_STATUSES,
  TOUR_JOB_TYPE_LABELS,
  TOUR_JOB_TYPES,
  TOUR_MODERATION_ACTION_LABELS,
  TOUR_MODERATION_ACTION_STATUS,
  TOUR_MODERATION_QUEUE_STATUSES,
  TOUR_MODERATION_STATUS_LABELS,
  TOUR_STATUS_LABELS,
  TOUR_TIERS,
  TOUR_VISIBILITY_LABELS,
  TOURS_WEB_ORIGIN,
  TOUR_PREVIEW_HIDDEN_TEXT,
  TOUR_PREVIEW_NOT_PUBLIC_TEXT,
  isHiddenModerationStatus,
  isTourJobQueue,
  isTourJobStatus,
  isTourJobType,
  tourJobTypeLabel,
  tourModerationActionsFor,
  tourPreviewUnavailableReason,
  tourPreviewUrl,
} from '../constants'

describe('tour job labels', () => {
  it('labels all 26 job types and marks the 7 GPU-only types', () => {
    expect(TOUR_JOB_TYPES).toHaveLength(26)
    const gpuTypes = TOUR_JOB_TYPES.filter((type) => TOUR_JOB_TYPE_LABELS[type].endsWith(' (GPU)'))
    expect(gpuTypes.sort()).toEqual(
      ['blur', 'depth', 'floorplan_build', 'floorplan_render', 'inpaint', 'video_to_tour', 'video_to_world'],
    )
  })

  it('shows the label of a known type', () => {
    expect(tourJobTypeLabel('pano_stitch_v3')).toBe('Stitch panorama v3')
    expect(tourJobTypeLabel('pano_preprocess')).toBe('Prepare panorama')
    expect(tourJobTypeLabel('analyze_scene')).toBe('Analyze scene')
  })

  it('shows the raw value of an unknown job type, also for inherited object keys', () => {
    expect(tourJobTypeLabel('future_gpu_type')).toBe('future_gpu_type')
    expect(tourJobTypeLabel('constructor')).toBe('constructor')
    expect(tourJobTypeLabel('toString')).toBe('toString')
  })

  it('lists every status and queue, and checks enum values by own key', () => {
    expect(TOUR_JOB_STATUSES).toEqual(['pending', 'processing', 'completed', 'failed', 'cancelled'])
    expect(TOUR_JOB_QUEUE_LABELS).toEqual({ cpu: 'CPU', gpu: 'GPU' })
    expect(isTourJobStatus('failed')).toBe(true)
    expect(isTourJobStatus('constructor')).toBe(false)
    expect(isTourJobType('depth')).toBe(true)
    expect(isTourJobType('hasOwnProperty')).toBe(false)
    expect(isTourJobQueue('gpu')).toBe(true)
    expect(isTourJobQueue('tpu')).toBe(false)
  })
})

describe('credit and moderation labels', () => {
  it('lists the tiers and labels the ledger reasons', () => {
    expect(TOUR_TIERS).toEqual(['free', 'agent', 'builder', 'team'])
    expect(CREDIT_LEDGER_REASON_LABELS).toEqual({
      monthly_grant: 'Monthly grant',
      reserve: 'Job reserve',
      refund: 'Job refund',
      adjust: 'Admin adjustment',
    })
  })

  it('offers flagged first in the moderation queue and never offers none', () => {
    expect(TOUR_MODERATION_QUEUE_STATUSES).toEqual(['flagged', 'rejected', 'approved'])
    expect(Object.keys(TOUR_MODERATION_ACTION_LABELS)).toEqual(['flag', 'approve', 'reject'])
  })

  it('offers every action except the one that gives the current status', () => {
    expect(TOUR_MODERATION_ACTION_STATUS).toEqual({ flag: 'flagged', approve: 'approved', reject: 'rejected' })
    expect(tourModerationActionsFor('flagged')).toEqual(['approve', 'reject'])
    expect(tourModerationActionsFor('rejected')).toEqual(['flag', 'approve'])
    expect(tourModerationActionsFor('approved')).toEqual(['flag', 'reject'])
    expect(tourModerationActionsFor('none')).toEqual(['flag', 'approve', 'reject'])
  })

  it('labels the tour status and visibility', () => {
    expect(TOUR_STATUS_LABELS).toEqual({ draft: 'Draft', published: 'Published', archived: 'Archived' })
    expect(TOUR_VISIBILITY_LABELS).toEqual({ private: 'Private', unlisted: 'Unlisted', public: 'Public' })
  })

  it('treats only flagged and rejected tours as hidden', () => {
    expect(isHiddenModerationStatus('flagged')).toBe(true)
    expect(isHiddenModerationStatus('rejected')).toBe(true)
    expect(isHiddenModerationStatus('approved')).toBe(false)
    expect(isHiddenModerationStatus('none')).toBe(false)
    expect(isHiddenModerationStatus(null)).toBe(false)
  })
})

describe('tour preview link', () => {
  it('uses the public tours viewer host', () => {
    expect(TOURS_WEB_ORIGIN).toBe('https://tours.360ghar.com')
    expect(tourPreviewUrl('3f2b9c1e-0000-4000-8000-000000000001'))
      .toBe('https://tours.360ghar.com/view/3f2b9c1e-0000-4000-8000-000000000001')
  })

  it('encodes the tour id so it cannot change the path', () => {
    expect(tourPreviewUrl('a/b c?x=1')).toBe('https://tours.360ghar.com/view/a%2Fb%20c%3Fx%3D1')
    expect(tourPreviewUrl('../admin')).toBe('https://tours.360ghar.com/view/..%2Fadmin')
  })

  it('offers the link only for a published tour that is not private and not hidden (backend get_tour)', () => {
    const open = { status: 'published', visibility: 'public', moderation_status: 'approved' } as const
    expect(tourPreviewUnavailableReason(open)).toBeNull()
    expect(tourPreviewUnavailableReason({ ...open, visibility: 'unlisted' })).toBeNull()
    expect(tourPreviewUnavailableReason({ ...open, moderation_status: 'none' })).toBeNull()

    expect(tourPreviewUnavailableReason({ ...open, moderation_status: 'flagged' })).toBe(TOUR_PREVIEW_HIDDEN_TEXT)
    expect(tourPreviewUnavailableReason({ ...open, moderation_status: 'rejected' })).toBe(TOUR_PREVIEW_HIDDEN_TEXT)
    // A hidden tour gives the hidden text first, also when it is a draft.
    expect(tourPreviewUnavailableReason({ ...open, status: 'draft', moderation_status: 'flagged' })).toBe(TOUR_PREVIEW_HIDDEN_TEXT)

    expect(tourPreviewUnavailableReason({ ...open, status: 'draft' })).toBe(TOUR_PREVIEW_NOT_PUBLIC_TEXT)
    expect(tourPreviewUnavailableReason({ ...open, status: 'archived' })).toBe(TOUR_PREVIEW_NOT_PUBLIC_TEXT)
    expect(tourPreviewUnavailableReason({ ...open, visibility: 'private' })).toBe(TOUR_PREVIEW_NOT_PUBLIC_TEXT)
  })
})

describe('every state of a tour', () => {
  it('offers the preview link in exactly the states the backend opens', () => {
    for (const status of Object.keys(TOUR_STATUS_LABELS) as TourStatus[]) {
      for (const visibility of Object.keys(TOUR_VISIBILITY_LABELS) as TourVisibility[]) {
        for (const moderation_status of Object.keys(TOUR_MODERATION_STATUS_LABELS) as TourModerationStatus[]) {
          const opens = status === 'published' && visibility !== 'private' && !['flagged', 'rejected'].includes(moderation_status)
          expect([status, visibility, moderation_status, tourPreviewUnavailableReason({ status, visibility, moderation_status }) === null])
            .toEqual([status, visibility, moderation_status, opens])
        }
      }
    }
  })

  it('can always leave a moderation status, and no offered action keeps it', () => {
    for (const status of Object.keys(TOUR_MODERATION_STATUS_LABELS)) {
      const reached = tourModerationActionsFor(status).map((action) => TOUR_MODERATION_ACTION_STATUS[action])
      expect(new Set([...reached, status, 'none'])).toEqual(new Set(['none', 'flagged', 'approved', 'rejected']))
      expect(reached).not.toContain(status)
    }
  })
})
