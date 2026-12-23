import { describe, expect, it } from 'vitest'
import { operationSchema } from '../../operations/validations'
import { customerActionSchema } from '../validations'

describe('staff action input', () => {
  it('trims the action value and rejects blank reasons', () => {
    const form = { value: '  buyer ', reason: 'phone call', due: null }
    expect(customerActionSchema.parse(form).value).toBe('buyer')
    const due = new Date('2026-12-31T12:00:00Z').toISOString()
    expect(customerActionSchema.parse({ ...form, due }).due).toBe(due)
    expect(customerActionSchema.safeParse({ ...form, reason: '   ' }).success).toBe(false)
    expect(customerActionSchema.safeParse({ ...form, reason: 'a'.repeat(241) }).success).toBe(false)
  })

  it('checks operational limits and optional selections', () => {
    const form = { reason: 'adjust service hours', sla_hours: 720, modules: ['team'] }
    expect(operationSchema.parse(form)).toEqual(form)
    expect(operationSchema.safeParse({ ...form, sla_hours: 721 }).success).toBe(false)
    expect(operationSchema.safeParse({ ...form, title: '   ' }).success).toBe(false)
    expect(operationSchema.safeParse({ ...form, modules: ['invalid'] }).success).toBe(false)
  })
})
