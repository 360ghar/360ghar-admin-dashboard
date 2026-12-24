/** Shared file download and CSV export helpers. */

/**
 * Spreadsheet formula triggers: text cells starting with these are neutralised
 * with a leading apostrophe to prevent CSV formula injection when the export
 * is opened in Excel/Sheets.
 */
const FORMULA_TRIGGERS = new Set(['=', '+', '-', '@', '\t', '\r'])

/**
 * Escape one CSV cell. Every value is quoted; embedded quotes are doubled.
 */
const escapeCsv = (v: unknown) => {
  const s = v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v as string | number | boolean | bigint)
  const neutralised = typeof v === 'string' && FORMULA_TRIGGERS.has(s.charAt(0)) ? `'${s}` : s
  return `"${neutralised.replaceAll('"', '""')}"`
}

/** Save a blob as a file. The URL is revoked late because some browsers read it after the click. */
export const downloadBlob = (filename: string, blob: Blob) => {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export const downloadCsv = (filename: string, rows: Record<string, unknown>[]) => {
  // No rows still download an empty file.
  const headers = Array.from(new Set(rows.flatMap((r) => Object.keys(r))))
  const csv = [headers.join(','), ...rows.map((r) => headers.map((h) => escapeCsv(r[h])).join(','))].join('\n')
  downloadBlob(filename, new Blob([csv], { type: 'text/csv;charset=utf-8' }))
}

// sv-SE writes dates as YYYY-MM-DD.
const indiaDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' })

/** Build a filename with today's date in India, e.g. `properties_2026-06-18.csv`. */
export const csvFilename = (prefix: string) => `${prefix}_${indiaDay.format(new Date())}.csv`
