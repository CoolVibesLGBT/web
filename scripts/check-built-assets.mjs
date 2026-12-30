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
  const content = readFileSync(path.join(root, name), 'utf8')
  if (name.endsWith('.html')) {
    assert.doesNotMatch(content, /analytics\.researchcave\.com|\/api\/script\.js/i, 'Do not load session recording scripts in ' + name)
  }
  return content
}

const index = inspect('index.html')
// Every advertised public page must work before the JS bundle runs.
const site = 'https://coolvibes.gay'
const sitemap = inspect('sitemap.xml')
const locations = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1])
const publicPaths = ['/', '/places', '/contact', '/team', '/imprint', '/brandkit', '/legal',
  ...Object.keys(JSON.parse(readFileSync(new URL('../src/locales/en/legal.json', import.meta.url))).pages)
    .map(slug => '/legal/' + slug)]
assert.deepEqual(locations.sort(), publicPaths.map(route => site + route).sort())
const titles = new Set()
const links = new Set()
for (const route of publicPaths) {
  const html = route === '/' ? index : inspect(route.slice(1) + '.html')
  const canonicals = [...html.matchAll(/<link rel="canonical" href="([^"]+)"/g)]
  assert.deepEqual(canonicals.map(match => match[1]), [site + route], route)
  assert.ok(html.includes('property="og:url" content="' + site + route + '"'), route)
  assert.doesNotMatch(html, /<meta name="robots"[^>]*noindex/i)
  assert.doesNotMatch(html, /mailto:|[a-z0-9._+-]+@coolvibes\.gay/i, route)
  assert.match(html, /<main\b[^>]*>[\s\S]*<h1>[^<]+<\/h1>/)
  assert.match(html, /<script\b[^>]*src="\/assets\/[^"]+\.js"/)
  const title = html.match(/<title>([^<]+)<\/title>/)?.[1]
  assert.ok(title && !titles.has(title), 'Missing or duplicate title on ' + route)
  titles.add(title)
  for (const match of html.matchAll(/<a href="(\/[^"]*)"/g)) links.add(match[1])
}
for (const route of publicPaths) assert.ok(links.has(route), 'Missing public link to ' + route)
const publicAliases = {
  terms: 'legal/terms', privacy: 'legal/privacy', 'privacy-policy': 'legal/privacy',
  support: 'legal/help', about: 'legal/about', 'contact-us': 'contact',
  impressum: 'imprint', 'legal/contact': 'contact',
}
for (const [alias, canonical] of Object.entries(publicAliases)) {
  assert.equal(inspect(alias + '.html'), inspect(canonical + '.html'), 'Wrong document for /' + alias)
}
assert.match(inspect('team.html'), /href="https:\/\/github.com\/CoolVibesLGBT"/)
for (const file of ['contact', 'imprint', 'team']) {
  assert.match(inspect(file + '.html'), /@core/)
}
assert.match(inspect('contact.html'), /@moderator/)
assert.match(inspect('contact.html'), /@support/)
assert.doesNotMatch(inspect('_cv/shell.html'), /rel="canonical"|property="og:url"|cv-public-document/)
console.log('Checked', publicPaths.length, 'public documents and the dynamic route fallback')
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
