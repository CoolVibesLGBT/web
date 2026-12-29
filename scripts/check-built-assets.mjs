import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'

const root = path.resolve(process.argv[2] || 'dist')
const checked = new Set()
const origin = 'https://artifact.invalid'
const missing = new Set()
function reference(url, owner) {
  const resolved = new URL(url, new URL(owner, origin))
  if (resolved.origin !== origin || url.startsWith('#')) return
  const name = decodeURIComponent(resolved.pathname).replace(/^\/+/, '')
  const absolute = path.resolve(root, name)
  assert.ok(absolute.startsWith(root + path.sep), 'Unsafe local asset path in ' + owner)
  const stat = statSync(absolute, { throwIfNoEntry: false })
  if (!stat?.isFile() || !stat.size) missing.add(`${owner} → ${name}`)
  else checked.add(name)
}

function inspect(name) {
  reference(name, '/')
  return readFileSync(path.join(root, name), 'utf8')
}

const index = inspect('index.html')
for (const match of index.matchAll(/<(?:script|link|img|source)\b[^>]*?\b(?:href|src)=["']([^"']+)["']/gi)) {
  reference(match[1], '/index.html')
}
assert.match(index, /<script\b[^>]+src=["'][^"']+\.js["']/i)
let cssUrls = 0
for (const file of readdirSync(path.join(root, 'assets'))) {
  if (!file.endsWith('.css')) continue
  const asset = 'assets/' + file
  for (const [, url] of inspect(asset).matchAll(/url\(\s*['"]?([^'"()\s]+)['"]?\s*\)/gi)) {
    if (/^(?:data:|https?:|#)/.test(url)) continue
    reference(url, asset)
    cssUrls++
  }
}
assert.ok(cssUrls > 0, 'No stylesheet resources found')
for (const name of ['manifest.webmanifest', 'manifest.json']) {
  const manifest = JSON.parse(inspect(name))
  assert.ok(manifest.icons.length, 'No install icons in ' + name)
  for (const icon of manifest.icons) reference(icon.src, name)
}
for (const [, icon] of inspect('service-worker.js').matchAll(/\b(?:badge|icon):\s*['"]([^'"]+)['"]/g)) {
  reference(icon, 'service-worker.js')
}
const packs = JSON.parse(readFileSync(new URL('../src/features/emoticons/sticker-packs.json', import.meta.url)))
for (const pack of packs) {
  for (const item of pack.documents) reference(item.url, 'sticker-packs.json')
}
for (const icon of ['nav-places', 'nav-profile']) reference('/images/icons/dott/' + icon + '.avif', 'navigation artwork')
for (const name of ['roommate', 'employers', 'job_seekers', 'tutors', 'animals']) reference('/images/classifieds/' + name + '.webp', 'listing idea')
assert.equal(missing.size, 0, 'Missing or empty assets\n' + [...missing].join('\n'))
console.log(`Verified ${checked.size} production files, including ${cssUrls} stylesheet references and ${packs.length} sticker packs`)
