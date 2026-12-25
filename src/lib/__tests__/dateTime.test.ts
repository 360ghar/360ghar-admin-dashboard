import * as fc from 'fast-check'
import { describe, expect, it, vi } from 'vitest'
import { localInputToServerTimestamp, parseServerTimestamp, serverTimestampToLocalInput } from '@/lib/dateTime'

const minute = fc.date({ min: new Date('2000-01-01T00:00:00Z'), max: new Date('2100-01-01T00:00:00Z'), noInvalidDate: true })
  .map((date) => new Date(Math.floor(date.getTime() / 60_000) * 60_000))

describe('server and form times', () => {
  it.each(['Asia/Kolkata', 'America/New_York', 'Pacific/Auckland'])('sends back the same minute that the form showed in %s', async (zone) => {
    vi.stubEnv('TZ', zone)
    try {
      await fc.assert(fc.property(minute, (date) => {
        const shown = serverTimestampToLocalInput(date.toISOString())
        const sent = new Date(localInputToServerTimestamp(shown)!)
        // The hour that repeats when summer time ends has two instants for one text. The text must still match.
        expect(serverTimestampToLocalInput(sent)).toBe(shown)
        expect([0, 3_600_000]).toContain(Math.abs(sent.getTime() - date.getTime()))
        if (zone === 'Asia/Kolkata') expect(sent.getTime()).toBe(date.getTime())
      }))
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it('reads a time without a zone as UTC, the same as with Z or an offset', async () => {
    vi.stubEnv('TZ', 'Asia/Kolkata')
    await fc.assert(fc.property(minute, (date) => {
      const iso = date.toISOString()
      for (const text of [iso, iso.replace('Z', ''), iso.replace('.000Z', ''), iso.replace('Z', '+00:00')]) {
        expect(parseServerTimestamp(text)?.getTime()).toBe(date.getTime())
      }
    })).finally(() => vi.unstubAllEnvs())
  })
})
