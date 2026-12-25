import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import type { AdminTourJobsQuery } from '@/types/tours'
import { TOUR_JOB_QUEUES, TOUR_JOB_STATUSES, TOUR_JOB_TYPES } from '../constants'
import {
  TOUR_ID_MAX_LENGTH,
  TOUR_USER_ID_MAX,
  parseTourJobFilters,
  parseUserIdParam,
  tourJobFiltersKey,
  tourJobFiltersToSearchParams,
  type TourJobFilters,
} from '../lib/jobFilters'

describe('tour job filters in the URL', () => {
  it('round-trips every filter through the search params', () => {
    const filters: TourJobFilters = {
      status: 'failed',
      job_type: 'pano_stitch_v3',
      queue: 'gpu',
      user_id: 5,
      tour_id: '3f2b9c1e-0000-4000-8000-000000000001',
    }
    const params = tourJobFiltersToSearchParams(filters)
    expect(params.toString()).toBe(
      'status=failed&job_type=pano_stitch_v3&queue=gpu&user_id=5&tour_id=3f2b9c1e-0000-4000-8000-000000000001',
    )
    expect(parseTourJobFilters(params)).toEqual(filters)
    // The filters are a valid list query as they are.
    const query: AdminTourJobsQuery = { ...filters, limit: 20 }
    expect(query.user_id).toBe(5)
  })

  it('round-trips no filters as empty params', () => {
    expect(tourJobFiltersToSearchParams({}).toString()).toBe('')
    expect(parseTourJobFilters(new URLSearchParams())).toEqual({})
    expect(parseTourJobFilters(new URLSearchParams(''))).toEqual({})
  })

  it('drops unknown enum values, also inherited object keys', () => {
    const params = new URLSearchParams('status=queued&job_type=constructor&queue=tpu')
    expect(parseTourJobFilters(params)).toEqual({})
    // A job type this client does not know cannot be a filter value.
    expect(parseTourJobFilters(new URLSearchParams('job_type=future_type&status=failed'))).toEqual({ status: 'failed' })
  })

  it.each(['0', '-3', '1.5', '1e3', 'abc', '', '9007199254740993', ' 5x', '9876543210', '2147483648'])('drops the user id %j', (userId) => {
    expect(parseTourJobFilters(new URLSearchParams({ user_id: userId, queue: 'cpu' }))).toEqual({ queue: 'cpu' })
  })

  it('drops an empty tour id and a tour id longer than 36 characters, and trims the rest', () => {
    expect(parseTourJobFilters(new URLSearchParams({ tour_id: '   ' }))).toEqual({})
    expect(parseTourJobFilters(new URLSearchParams({ tour_id: 'x'.repeat(37) }))).toEqual({})
    expect(parseTourJobFilters(new URLSearchParams({ tour_id: 'x'.repeat(36) }))).toEqual({ tour_id: 'x'.repeat(36) })
    expect(parseTourJobFilters(new URLSearchParams({ tour_id: ' t-1 ' }))).toEqual({ tour_id: 't-1' })
  })

  it('never writes an empty or undefined filter into the URL', () => {
    expect(tourJobFiltersToSearchParams({ status: undefined, tour_id: '', user_id: undefined }).toString()).toBe('')
  })
})

describe('tourJobFiltersKey', () => {
  it('is the same for the same filters in another key order', () => {
    const a: TourJobFilters = { user_id: 5, status: 'failed', queue: 'gpu' }
    const b: TourJobFilters = { queue: 'gpu', status: 'failed', user_id: 5 }
    expect(tourJobFiltersKey(a)).toBe(tourJobFiltersKey(b))
  })

  it('treats an undefined filter as no filter, and differs when a filter changes', () => {
    expect(tourJobFiltersKey({ status: undefined })).toBe(tourJobFiltersKey({}))
    expect(tourJobFiltersKey({ status: 'failed' })).not.toBe(tourJobFiltersKey({ status: 'pending' }))
    expect(tourJobFiltersKey({ user_id: 5 })).not.toBe(tourJobFiltersKey({}))
  })
})

describe('parseUserIdParam', () => {
  it('reads a positive whole number up to the int4 maximum of the tours tables', () => {
    expect(parseUserIdParam('5')).toBe(5)
    expect(parseUserIdParam(' 42 ')).toBe(42)
    expect(TOUR_USER_ID_MAX).toBe(2_147_483_647)
    expect(parseUserIdParam('2147483647')).toBe(TOUR_USER_ID_MAX)
  })

  it.each([
    null, undefined, '', '  ', '0', '-1', '+5', '1.5', '1e3', '0x10', '#5', 'abc',
    // Above the int4 maximum: a 10-digit phone number, the maximum + 1, the largest safe integer and more.
    '9876543210', '2147483648', String(Number.MAX_SAFE_INTEGER), '9007199254740993',
  ])(
    'gives null for %j',
    (value) => {
      expect(parseUserIdParam(value)).toBeNull()
    },
  )
})

describe('any filters and any address', () => {
  const filters = fc.record({
    status: fc.constantFrom(...TOUR_JOB_STATUSES), job_type: fc.constantFrom(...TOUR_JOB_TYPES), queue: fc.constantFrom(...TOUR_JOB_QUEUES),
    user_id: fc.integer({ min: 1, max: TOUR_USER_ID_MAX }), tour_id: fc.string({ minLength: 1, maxLength: 36 }).filter((id) => id.trim() === id),
  }, { requiredKeys: [] })

  it('gives back the filters that were written, through a real address', async () => {
    await fc.assert(fc.property(filters, (given) => {
      expect(parseTourJobFilters(new URLSearchParams(tourJobFiltersToSearchParams(given).toString()))).toEqual(given)
    }))
  })

  it('reads any address as filters the backend takes, and has one key for one set of filters', async () => {
    const value = fc.oneof(fc.string(), fc.integer().map(String), fc.maxSafeNat().map(String), fc.constantFrom('failed', 'gpu', 'depth', 'constructor', ' 5 ', '007'))
    const address = fc.dictionary(fc.constantFrom('status', 'job_type', 'queue', 'user_id', 'tour_id', 'x'), value)
    await fc.assert(fc.property(address, (query) => {
      const read = parseTourJobFilters(new URLSearchParams(query))
      if (read.user_id !== undefined) expect(Number.isInteger(read.user_id) && read.user_id >= 1 && read.user_id <= TOUR_USER_ID_MAX).toBe(true)
      if (read.tour_id !== undefined) expect(read.tour_id.length >= 1 && read.tour_id.length <= TOUR_ID_MAX_LENGTH).toBe(true)
      const written = tourJobFiltersToSearchParams(read)
      expect(parseTourJobFilters(written)).toEqual(read)
      expect(tourJobFiltersKey(parseTourJobFilters(written))).toBe(tourJobFiltersKey(read))
    }))
  })
})
