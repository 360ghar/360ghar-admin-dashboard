import { describe, it, expect } from 'vitest'
import { purposePrice } from '@/features/properties/lib/price'

describe('purposePrice', () => {
  it('uses monthly_rent for a rent listing', () => {
    expect(purposePrice({ purpose: 'rent', monthly_rent: 45000, base_price: 1 })).toEqual({ amount: 45000, unit: '/month' })
  })

  it('uses nightly_rate, then daily_rate, for a short stay', () => {
    expect(purposePrice({ purpose: 'short_stay', nightly_rate: 2500, daily_rate: 2500, base_price: 1 })).toEqual({ amount: 2500, unit: '/night' })
    expect(purposePrice({ purpose: 'short_stay', daily_rate: 1800, base_price: 1 })).toEqual({ amount: 1800, unit: '/night' })
  })

  it('uses base_price for a sale and as the rent fallback', () => {
    expect(purposePrice({ purpose: 'buy', base_price: 9000000 })).toEqual({ amount: 9000000, unit: '' })
    expect(purposePrice({ purpose: 'rent', monthly_rent: null, base_price: 7000 })).toEqual({ amount: 7000, unit: '/month' })
  })

  it('shows no price for a short stay without a nightly rate: base_price is not a nightly rate', () => {
    expect(purposePrice({ purpose: 'short_stay', base_price: 9000000 }).amount).toBeNull()
    expect(purposePrice({ purpose: 'short_stay', nightly_rate: null, daily_rate: null, base_price: 9000000 }).amount).toBeNull()
  })

  it('never shows one kind of price as another, for every purpose and every set of known prices', () => {
    for (const purpose of ['buy', 'rent', 'short_stay'] as const) {
      for (let known = 0; known < 16; known += 1) {
        const has = (bit: number, amount: number) => (known & bit ? amount : null)
        const [base, monthly, nightly, daily] = [has(1, 1), has(2, 2), has(4, 3), has(8, 4)]
        const { amount, unit } = purposePrice({ purpose, base_price: base, monthly_rent: monthly, nightly_rate: nightly, daily_rate: daily } as Parameters<typeof purposePrice>[0])
        const right = { buy: [base, ''], rent: [monthly ?? base, '/month'], short_stay: [nightly ?? daily, '/night'] }[purpose]
        expect([purpose, known, amount, unit]).toEqual([purpose, known, ...right])
      }
    }
  })
})
