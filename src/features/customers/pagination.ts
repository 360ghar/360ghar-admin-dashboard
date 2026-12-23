// Directory, timeline and audit endpoints return 50 records per page.
export const pageSize = 50
export const maxOffset = 1_000_000

export function pageOffset(input: string) {
  const n = Number(input)
  return Number.isSafeInteger(n) && n > 0 ? Math.min(maxOffset, Math.floor(n / pageSize) * pageSize) : 0
}
