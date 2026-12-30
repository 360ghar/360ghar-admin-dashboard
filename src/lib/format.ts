/**
 * Locale-aware display formatting (India / INR defaults; `formatUsd` is en-US for GPU costs).
 *
 * Centralizes currency, number, percent, compact and date/relative-time
 * formatting so every screen renders values consistently. Parsing of server
 * timestamps is delegated to `dateTime.ts` (which normalizes naive UTC stamps).
 *
 * These helpers are display-only — never use them to build API payloads
 * (use `localInputToServerTimestamp` in `dateTime.ts` for that).
 */
import { parseServerTimestamp } from '@/lib/dateTime'

const LOCALE = 'en-IN'
const DEFAULT_FALLBACK = '—'

const currencyFormatter = new Intl.NumberFormat(LOCALE, {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
})

const currencyFormatterPaise = new Intl.NumberFormat(LOCALE, {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

// GPU costs are billed in US dollars and one job can cost less than one cent.
const usdFormatter = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 4,
})

const numberFormatter = new Intl.NumberFormat(LOCALE)

const dateFormatter = new Intl.DateTimeFormat(LOCALE, {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
})

// `YYYY-MM-DD` parses as UTC midnight, so UTC keeps its calendar day in every zone.
const dateOnlyFormatter = new Intl.DateTimeFormat(LOCALE, {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
})

const dateTimeFormatter = new Intl.DateTimeFormat(LOCALE, {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

// Calendar filters and day boundaries use India time, independent of the viewer's locale.
const indiaDay = { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' } as const
const indiaDateFormatter = new Intl.DateTimeFormat(LOCALE, indiaDay)
const indiaTimeFormatter = new Intl.DateTimeFormat(LOCALE, {
  ...indiaDay, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})

export function formatIndiaDate(value: string | Date | null | undefined): string {
  const date = parseServerTimestamp(value)
  return date ? indiaDateFormatter.format(date) : DEFAULT_FALLBACK
}

export function formatIndiaDateTime(value: string | Date | null | undefined): string {
  const date = parseServerTimestamp(value)
  return date ? indiaTimeFormatter.format(date) + ' IST' : DEFAULT_FALLBACK
}

const relativeFormatter = new Intl.RelativeTimeFormat(LOCALE, { numeric: 'auto' })

const RELATIVE_DIVISIONS: { amount: number; unit: Intl.RelativeTimeFormatUnit }[] = [
  { amount: 60, unit: 'second' },
  { amount: 60, unit: 'minute' },
  { amount: 24, unit: 'hour' },
  { amount: 7, unit: 'day' },
  { amount: 4.34524, unit: 'week' },
  { amount: 12, unit: 'month' },
  { amount: Number.POSITIVE_INFINITY, unit: 'year' },
]

function toFiniteNumber(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null
  const n = typeof value === 'string' ? Number(value) : value
  return Number.isFinite(n) ? n : null
}

/** Format an amount as INR currency (e.g. `₹1,20,000`). Pass `fractionDigits: 2` for paise. */
export function formatCurrency(
  value: number | string | null | undefined,
  options?: { fractionDigits?: 0 | 2; fallback?: string },
): string {
  const n = toFiniteNumber(value)
  if (n === null) return options?.fallback ?? DEFAULT_FALLBACK
  return (options?.fractionDigits === 2 ? currencyFormatterPaise : currencyFormatter).format(n)
}

/** Format an amount as US dollars with 2 to 4 fraction digits (e.g. `$0.0123`, `$1.50`). */
export function formatUsd(value: number | string | null | undefined, options?: { fallback?: string }): string {
  const n = toFiniteNumber(value)
  return n === null ? (options?.fallback ?? DEFAULT_FALLBACK) : usdFormatter.format(n)
}

/**
 * Format a duration in seconds: `4.2 s` under 10 s, `42 s` under 1 min, `3 min 05 s` under 1 h,
 * else `1 h 02 min`. The value is rounded to the display unit before the unit is selected,
 * so 59.6 s shows `1 min 00 s`, not `60 s`. Null, negative or not finite gives the fallback.
 */
export function formatDurationSeconds(value: number | string | null | undefined, fallback = DEFAULT_FALLBACK): string {
  const n = toFiniteNumber(value)
  if (n === null || n < 0) return fallback
  const tenths = Math.round(n * 10) / 10
  if (tenths < 10) return `${tenths.toFixed(1)} s`
  const total = Math.round(n)
  if (total < 60) return `${total} s`
  const pad = (part: number) => String(part).padStart(2, '0')
  if (total < 3600) return `${Math.floor(total / 60)} min ${pad(total % 60)} s`
  return `${Math.floor(total / 3600)} h ${pad(Math.floor((total % 3600) / 60))} min`
}

/** Group-separated integer/decimal (e.g. `1,20,000`). */
export function formatNumber(value: number | string | null | undefined, fallback = DEFAULT_FALLBACK): string {
  const n = toFiniteNumber(value)
  return n === null ? fallback : numberFormatter.format(n)
}

/**
 * Format a value that is already expressed as a percentage (0–100), e.g. an
 * occupancy rate of `87.5` → `87.5%`. Defaults to no decimals for integers.
 */
export function formatPercent(
  value: number | string | null | undefined,
  options?: { fractionDigits?: number; fallback?: string },
): string {
  const n = toFiniteNumber(value)
  if (n === null) return options?.fallback ?? DEFAULT_FALLBACK
  const digits = options?.fractionDigits ?? (Number.isInteger(n) ? 0 : 1)
  return `${n.toFixed(digits)}%`
}

/** Absolute date (e.g. `04 Jun 2026`). */
export function formatDate(value: string | Date | null | undefined, fallback = DEFAULT_FALLBACK): string {
  const date = parseServerTimestamp(value)
  if (!date) return fallback
  const isDateOnly = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())
  return (isDateOnly ? dateOnlyFormatter : dateFormatter).format(date)
}

/** Absolute date + time (e.g. `04 Jun 2026, 14:30`). */
export function formatDateTime(value: string | Date | null | undefined, fallback = DEFAULT_FALLBACK): string {
  const date = parseServerTimestamp(value)
  return date ? dateTimeFormatter.format(date) : fallback
}

/** Human relative time (e.g. `2 hours ago`, `in 3 days`). */
export function formatRelativeTime(value: string | Date | null | undefined, fallback = ''): string {
  const date = parseServerTimestamp(value)
  if (!date) return fallback
  let duration = (date.getTime() - Date.now()) / 1000
  for (const division of RELATIVE_DIVISIONS) {
    const rounded = Math.round(duration)
    if (Math.abs(rounded) < division.amount) {
      return relativeFormatter.format(rounded, division.unit)
    }
    duration /= division.amount
  }
  return fallback
}

/** Words with their own spelling. */
const WORDS = new Map([
  ...['ac', 'hvac', 'id', 'kyc', 'noc', 'otp', 'pg'].map((word) => [word, word.toUpperCase()] as const),
  ['ios', 'iOS'],
  ['whatsapp', 'WhatsApp'],
])

/** An API code as text: `builder_floor` → `Builder floor`, `phone_otp` → `Phone OTP`. Other text stays as it is. */
export function humanize(value: string | null | undefined, fallback = DEFAULT_FALLBACK): string {
  if (!value) return fallback
  if (!/^[a-z0-9]+(_[a-z0-9]+)*$/.test(value)) return value
  return value.split('_').map((word, i) => WORDS.get(word) ?? (i ? word : word[0].toUpperCase() + word.slice(1))).join(' ')
}
