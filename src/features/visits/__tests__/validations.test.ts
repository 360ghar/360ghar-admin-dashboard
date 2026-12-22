import { describe, expect, it } from 'vitest'
import { scheduleVisitSchema, visitFormSchema } from '../validations'

describe.each([
  ['visitFormSchema', visitFormSchema, 'Date is required'],
  ['scheduleVisitSchema', scheduleVisitSchema, 'Date and time are required'],
] as const)('visit scheduling (%s)', (_name, schema, required) => {
  const fields = { user_id: 1, property_id: 2 }

  it.each([
    ['', required],
    ['2001-01-01T00:00:00Z', 'Scheduled date must be in the future'],
    ['invalid', 'Scheduled date must be in the future'],
  ])('reports the correct date error for %s', (scheduled_date, message) => {
    const result = schema.safeParse({ ...fields, scheduled_date })
    expect(result.error?.issues).toMatchObject([{ path: ['scheduled_date'], message }])
  })

  it('does not run the date check when the property is missing', () => {
    const result = schema.safeParse({ user_id: 1, scheduled_date: '2001-01-01T00:00:00Z' })
    expect(result.error?.issues.map((issue) => issue.path)).toEqual([['property_id']])
  })

  it('accepts a future date', () => {
    const scheduled_date = new Date(Date.now() + 86_400_000).toISOString()
    expect(schema.safeParse({ ...fields, scheduled_date }).success).toBe(true)
  })
})
