import * as fc from 'fast-check'
import { expect, it } from 'vitest'
import { maxOffset, pageOffset, pageSize } from '../pagination'

it('bounds directory offsets and starts each page on a record boundary', () => {
  for (const input of ['', 'Infinity', '-50', '2.5', '10', 'invalid']) expect(pageOffset(input)).toBe(0)
  expect(pageOffset('73')).toBe(50)
  expect(pageOffset('100')).toBe(100)
  expect(pageOffset('1000001')).toBe(1000000)
})

it('gives a page start the backend takes for every row number', () => {
  // The backend takes 0 to 1,000,000. One expect per run keeps the whole range fast.
  let wrong: number | null = null
  for (let row = 0; row <= maxOffset + pageSize * 2; row += 1) {
    const start = pageOffset(String(row))
    const right = row <= maxOffset ? start % pageSize === 0 && start <= row && row - start < pageSize : start === maxOffset
    if (!right) { wrong = row; break }
  }
  expect(wrong).toBeNull()
})

it('stays in range for any text in the address bar', async () => {
  await fc.assert(fc.property(fc.oneof(fc.string(), fc.double().map(String), fc.maxSafeInteger().map(String), fc.bigInt().map(String)), (text) => {
    const start = pageOffset(text)
    expect(start >= 0 && start <= maxOffset && start % pageSize === 0).toBe(true)
  }))
})
