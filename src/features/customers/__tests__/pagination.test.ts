import { expect, it } from 'vitest'
import { pageOffset } from '../pagination'

it('bounds directory offsets and starts each page on a record boundary', () => {
  for (const input of ['', 'Infinity', '-50', '2.5', '10', 'invalid']) expect(pageOffset(input)).toBe(0)
  expect(pageOffset('73')).toBe(50)
  expect(pageOffset('100')).toBe(100)
  expect(pageOffset('1000001')).toBe(1000000)
})
