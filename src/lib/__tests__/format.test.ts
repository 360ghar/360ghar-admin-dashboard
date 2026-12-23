import { describe, it, expect } from 'vitest'
import {
  formatIndiaDate,
  formatIndiaDateTime,
  formatCompact,
  formatCurrency,
  formatDate,
  formatDurationSeconds,
  formatNumber,
  formatPercent,
  formatRelativeTime,
  formatUsd,
} from '@/lib/format'

describe('format', () => {
  it('keeps calendar times on the same IST day as their heading', () => {
    const visit = '2026-12-23T20:00:00Z'
    expect(formatIndiaDate(visit)).toBe('24 Dec 2026')
    expect(formatIndiaDateTime(visit)).toMatch(/24 Dec 2026.*01:30 IST/)
  })

  describe('formatCurrency', () => {
    it('formats INR with the rupee symbol and no fraction by default', () => {
      const result = formatCurrency(120000)
      expect(result).toContain('₹')
      expect(result).toContain('1,20,000')
    })

    it('returns the fallback for null/undefined/non-numeric input', () => {
      expect(formatCurrency(null)).toBe('—')
      expect(formatCurrency(undefined)).toBe('—')
      expect(formatCurrency('abc')).toBe('—')
      expect(formatCurrency(null, { fallback: 'N/A' })).toBe('N/A')
    })

    it('accepts numeric strings', () => {
      expect(formatCurrency('5000')).toContain('5,000')
    })
  })

  describe('formatNumber', () => {
    it('group-separates integers (en-IN)', () => {
      expect(formatNumber(1234567)).toBe('12,34,567')
    })
    it('falls back for invalid input', () => {
      expect(formatNumber(undefined)).toBe('—')
    })
  })

  describe('formatPercent', () => {
    it('treats the value as an already-computed percentage', () => {
      expect(formatPercent(87)).toBe('87%')
      expect(formatPercent(87.5)).toBe('87.5%')
    })
    it('falls back for invalid input', () => {
      expect(formatPercent(null)).toBe('—')
    })
  })

  describe('formatCompact', () => {
    it('compacts large numbers', () => {
      expect(formatCompact(1500)).toMatch(/1\.5\s?K/i)
    })
  })

  describe('formatDate', () => {
    it('formats a date and falls back on invalid input', () => {
      expect(formatDate('2026-06-04T10:00:00Z')).toContain('2026')
      expect(formatDate(null)).toBe('—')
      expect(formatDate('not-a-date')).toBe('—')
    })
  })

  describe('formatRelativeTime', () => {
    it('produces relative phrases for recent timestamps', () => {
      const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString()
      expect(formatRelativeTime(twoHoursAgo)).toMatch(/hour/i)
    })
    it('returns the fallback for empty input', () => {
      expect(formatRelativeTime(null)).toBe('')
      expect(formatRelativeTime(undefined, 'n/a')).toBe('n/a')
    })
  })

  describe('formatUsd', () => {
    it('shows US dollars with 2 to 4 fraction digits', () => {
      expect(formatUsd(0.0123)).toBe('$0.0123')
      expect(formatUsd(1.5)).toBe('$1.50')
      expect(formatUsd(0)).toBe('$0.00')
      expect(formatUsd(1234.5)).toBe('$1,234.50')
      expect(formatUsd(0.123456)).toBe('$0.1235')
    })

    it('returns the fallback for null, undefined and values that are not finite', () => {
      expect(formatUsd(null)).toBe('—')
      expect(formatUsd(undefined)).toBe('—')
      expect(formatUsd(Number.NaN)).toBe('—')
      expect(formatUsd(Number.POSITIVE_INFINITY)).toBe('—')
      expect(formatUsd(null, { fallback: 'n/a' })).toBe('n/a')
    })
  })

  describe('formatDurationSeconds', () => {
    it('shows one decimal under 10 seconds', () => {
      expect(formatDurationSeconds(0)).toBe('0.0 s')
      expect(formatDurationSeconds(4.2)).toBe('4.2 s')
    })

    it('shows whole seconds under 1 minute', () => {
      expect(formatDurationSeconds(42)).toBe('42 s')
      expect(formatDurationSeconds(42.4)).toBe('42 s')
    })

    it('shows minutes and padded seconds under 1 hour', () => {
      expect(formatDurationSeconds(185)).toBe('3 min 05 s')
      expect(formatDurationSeconds(600)).toBe('10 min 00 s')
    })

    it('shows hours and padded minutes from 1 hour', () => {
      expect(formatDurationSeconds(3720)).toBe('1 h 02 min')
      expect(formatDurationSeconds(3600)).toBe('1 h 00 min')
      expect(formatDurationSeconds(90_000)).toBe('25 h 00 min')
    })

    it('rounds before it picks the unit, so a boundary never shows 10.0 s, 60 s or 60 min', () => {
      expect(formatDurationSeconds(9.96)).toBe('10 s')
      expect(formatDurationSeconds(59.6)).toBe('1 min 00 s')
      expect(formatDurationSeconds(3599.6)).toBe('1 h 00 min')
    })

    it('returns the fallback for null, negative and values that are not finite', () => {
      expect(formatDurationSeconds(null)).toBe('—')
      expect(formatDurationSeconds(undefined)).toBe('—')
      expect(formatDurationSeconds(-1)).toBe('—')
      expect(formatDurationSeconds(Number.NaN)).toBe('—')
      expect(formatDurationSeconds(Number.POSITIVE_INFINITY)).toBe('—')
      expect(formatDurationSeconds(null, 'n/a')).toBe('n/a')
    })
  })
})
