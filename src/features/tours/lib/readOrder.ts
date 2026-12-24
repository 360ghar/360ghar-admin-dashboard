/** Stamp the value when its own read starts. A pending refetch retains this stamp in the cache. */
let last = 0
export function readOrder() {
  last = Math.max(last + 1, Date.now())
  return last
}
