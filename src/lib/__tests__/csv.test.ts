import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import * as fc from 'fast-check'
import { downloadCsv, csvFilename } from '@/lib/csv'

/** jsdom's Blob has no `.text()` — read it via FileReader. */
const readBlob = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '')
    reader.onerror = () => reject(reader.error ?? new Error('read failed'))
    reader.readAsText(blob)
  })

describe('downloadCsv', () => {
  const captured: Blob[] = []

  beforeEach(() => {
    captured.length = 0
    // The delayed revoke must not outlive the stubs below.
    vi.useFakeTimers({ toFake: ['setTimeout'] })
    // `a.click()` triggers a jsdom "navigation not implemented" warning; the
    // download trigger itself is irrelevant to these assertions.
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    // jsdom's URL lacks createObjectURL/revokeObjectURL (Node's has them), so
    // install stubs on the global; the Record cast keeps the linter quiet.
    ;(URL as unknown as Record<string, unknown>).createObjectURL = (blob: Blob) => {
      captured.push(blob)
      return 'blob:mock'
    }
    ;(URL as unknown as Record<string, unknown>).revokeObjectURL = () => {}
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    delete (URL as unknown as Record<string, unknown>).createObjectURL
    delete (URL as unknown as Record<string, unknown>).revokeObjectURL
  })

  it('quotes and escapes cells', async () => {
    downloadCsv('x.csv', [{ a: 'say "hi"', b: 42 }])
    const text = await readBlob(captured[0])
    expect(text).toBe('a,b\n"say ""hi""","42"')
  })

  it('neutralises formula-trigger cells to prevent CSV injection', async () => {
    downloadCsv('x.csv', [{ a: '=SUM(A1)', b: '+1', c: '-2', d: '@cmd', e: 'safe' }])
    const text = await readBlob(captured[0])
    expect(text).toContain('"\'=SUM(A1)"')
    expect(text).toContain('"\'+1"')
    expect(text).toContain('"\'-2"')
    expect(text).toContain('"\'@cmd"')
    expect(text).toContain('"safe"')
  })

  it('keeps numbers as numbers, including negative ones', async () => {
    downloadCsv('x.csv', [{ a: -500, b: -0.5 }])
    expect(await readBlob(captured[0])).toBe('a,b\n"-500","-0.5"')
  })

  it('emits a headerless file for empty rows without throwing', () => {
    expect(() => downloadCsv('empty.csv', [])).not.toThrow()
    expect(captured.length).toBe(1)
  })

  it('gives back every cell to a spreadsheet, and never a formula', async () => {
    const cell = fc.oneof(fc.string({ unit: 'binary' }), fc.constantFrom('=1+1', '+1', '-2', '@x', '\t=1', '\r=1', 'a,b', 'a"b', 'a\nb', ''), fc.integer(), fc.boolean(), fc.constant(null))
    const rows = fc.array(fc.record({ name: cell, note: cell, amount: fc.integer() }), { minLength: 1, maxLength: 6 })
    await fc.assert(fc.asyncProperty(rows, async (given) => {
      captured.length = 0
      downloadCsv('x.csv', given)
      const text = await readBlob(captured[0])
      const cells = [...text.slice(text.indexOf('\n') + 1).matchAll(/"((?:[^"]|"")*)"([,\n]|$)/g)].map((m) => m[1].replaceAll('""', '"'))
      expect(cells).toHaveLength(given.length * 3)
      given.flatMap((row) => [row.name, row.note, row.amount]).forEach((value, index) => {
        const shown = cells[index]
        if (typeof value === 'string') {
          expect(shown).not.toMatch(/^[=+\-@\t\r]/)
          expect(shown === value || shown === `'${value}`).toBe(true)
        } else expect(shown).toBe(value === null ? '' : String(value))
      })
    }), { numRuns: 60 })
  })
})

describe('csvFilename', () => {
  it('prefixes with the current date', () => {
    const name = csvFilename('rent_roll')
    expect(name).toMatch(/^rent_roll_\d{4}-\d{2}-\d{2}\.csv$/)
  })

  it('uses the date in India at any instant', async () => {
    vi.useFakeTimers()
    try {
      await fc.assert(fc.property(
        fc.integer({ min: Date.UTC(2020, 0, 1), max: Date.UTC(2040, 0, 1) }),
        (instant) => {
          vi.setSystemTime(instant)
          const indiaDate = new Date(instant + 5.5 * 3_600_000).toISOString().slice(0, 10)
          expect(csvFilename('x')).toBe(`x_${indiaDate}.csv`)
        },
      ), { examples: [[Date.UTC(2026, 5, 17, 18, 30)], [Date.UTC(2026, 5, 17, 18, 29, 59)]] })
    } finally {
      vi.useRealTimers()
    }
  })
})
