// The JavaScript that every page, sign-in included, downloads before it can start (gzip).
// It was 504 kB while the charts, markdown and table libraries shared chunks with small common helpers.
// When this fails, find what pulled a page-only library into the entry; do not raise the limit.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'

const LIMIT_KB = 320
const html = readFileSync('dist/index.html', 'utf8')
const files = [...html.matchAll(/(?:src|href)="\/(assets\/[^"]+\.js)"/g)].map((match) => match[1])
assert(files.length, 'No scripts found in dist/index.html')
const size = files.reduce((sum, file) => sum + gzipSync(readFileSync(`dist/${file}`)).length, 0) / 1000
assert(size <= LIMIT_KB, `Entry JavaScript is ${size.toFixed(1)} kB gzip, the limit is ${LIMIT_KB} kB`)
console.log(`Entry JavaScript: ${size.toFixed(1)} kB gzip of ${LIMIT_KB} kB`)
