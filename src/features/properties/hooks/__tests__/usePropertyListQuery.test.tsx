import { act, renderHook } from '@testing-library/react'
import * as fc from 'fast-check'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { usePropertyListQuery } from '../usePropertyListQuery'

vi.mock('@/features/core/api/amenitiesApi', () => ({
  useGetAmenitiesQuery: () => ({ data: [{ id: 1, title: 'Gym' }], error: undefined, refetch: vi.fn() }),
}))

describe('usePropertyListQuery params', () => {
  beforeEach(() => localStorage.clear())

  it('sends the status filter and enum values only, and never a radius', () => {
    const { result } = renderHook(() => usePropertyListQuery('acct', 'admin'))
    act(() => result.current.setFilters({ status: 'sold', propertyType: 'villa', purpose: 'buy', furnishing: 'furnished', amenities: [1] }))
    const params = result.current.params
    expect(params).toMatchObject({ status: 'sold', property_type: ['villa'], purpose: 'buy', furnishing: ['furnished'], amenities: ['Gym'] })
    expect(params).not.toHaveProperty('radius')
  })

  it('keeps numeric filters inside the backend bounds and drops the rest', () => {
    const { result } = renderHook(() => usePropertyListQuery('acct', 'admin'))
    act(() => result.current.setFilters({ bedroomsMin: '3.7', bedroomsMax: '99', priceMin: '-5', priceMax: '2500000', windowsMin: '101' }))
    const params = result.current.params
    expect(params.bedrooms_min).toBe(3)
    expect(params).not.toHaveProperty('bedrooms_max')
    expect(params).not.toHaveProperty('price_min')
    expect(params.price_max).toBe(2500000)
    expect(params).not.toHaveProperty('windows_min')
  })

  // The backend answers 422, an error instead of the list, for a value out of range or a range the wrong way round.
  it('asks the backend for a valid range, whatever is typed', async () => {
    const typed = fc.oneof(fc.string(), fc.integer({ min: -5, max: 105 }).map(String), fc.double().map(String), fc.constantFrom('', '1e10', '9999999999.99', '3.7', '-0.5'))
    const { result } = renderHook(() => usePropertyListQuery('acct', 'admin'))
    await fc.assert(fc.property(
      fc.record({ priceMin: typed, priceMax: typed, bedroomsMin: typed, bedroomsMax: typed, windowsMin: typed }),
      (filters) => {
        act(() => result.current.setFilters(filters))
        const { price_min, price_max, bedrooms_min, bedrooms_max, windows_min } = result.current.params
        for (const [value, max] of [[price_min, 9999999999.99], [price_max, 9999999999.99], [bedrooms_min, 50], [bedrooms_max, 50], [windows_min, 100]] as const) {
          if (value != null) expect(value >= 0 && value <= max).toBe(true)
        }
        for (const count of [bedrooms_min, bedrooms_max, windows_min]) if (count != null) expect(Number.isInteger(count)).toBe(true)
        if (price_min != null && price_max != null) expect(price_min).toBeLessThanOrEqual(price_max)
        if (bedrooms_min != null && bedrooms_max != null) expect(bedrooms_min).toBeLessThanOrEqual(bedrooms_max)
      },
    ))
  })

  it('keeps both numbers of a range, the lower one as the minimum, in whichever order they are typed', async () => {
    const { result } = renderHook(() => usePropertyListQuery('acct', 'admin'))
    const price = fc.double({ min: 0, max: 9999999999.99, noNaN: true })
    const rooms = fc.integer({ min: 0, max: 50 })
    await fc.assert(fc.property(price, price, rooms, rooms, (price1, price2, rooms1, rooms2) => {
      act(() => result.current.setFilters({
        priceMin: String(price1), priceMax: String(price2), bedroomsMin: String(rooms1), bedroomsMax: String(rooms2),
      }))
      const { price_min, price_max, bedrooms_min, bedrooms_max } = result.current.params
      expect([price_min, price_max]).toEqual([Math.min(price1, price2), Math.max(price1, price2)])
      expect([bedrooms_min, bedrooms_max]).toEqual([Math.min(rooms1, rooms2), Math.max(rooms1, rooms2)])
    }), { examples: [[2500000, 1000000, 5, 2], [1000000, 2500000, 2, 5]] })
  })
})
