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
const publicPaths = ['/', '/places', '/discover/groups', '/contact', '/team', '/imprint', '/brandkit', '/legal',
  ...Object.keys(JSON.parse(readFileSync(new URL('../src/locales/en/legal.json', import.meta.url))).pages)
    .map(slug => '/legal/' + slug)]
// A missing static file can still get HTTP 200 from the SPA fallback.
const product = JSON.parse(inspect('product.json'))
assert.equal(product.website, site)
assert.equal(product.documentation.summary, site + '/llms.txt')
assert.equal(product.documentation.complete_product_guide, site + '/llms-full.txt')
assert.deepEqual(product.public_pages.slice().sort(), publicPaths.map(route => site + route).sort())
const editions = product.regional_editions
const docs = site + '/docs'
assert.equal(product.documentation.project_guides, docs)
const gitbook = product.documentation.gitbook
assert.equal(product.documentation.gitbook_index, gitbook + '/llms.txt')
assert.equal(product.documentation.gitbook_full, gitbook + '/llms-full.txt')
const bookPage = item => item.code === 'en' ? docs : docs + '/' + item.hreflang.toLowerCase()
assert.deepEqual(editions.map(item => item.code).sort(), product.locale_codes.slice().sort())
const expected = new Set()
const paths = publicPaths.map(route => editions.map(item => route === '/' ? item.home : item.home.replace(/\/$/, '') + route))
for (const entry of [...product.cities, ...product.public_groups]) {
  assert.match(entry.url, /^https:\/\/coolvibes\.gay\/(?:group\/group_[a-z0-9_]+|places\/in\/[a-z-]+)$/)
  paths.push([...new Set([entry.url, entry.local_url])])
}
for (const urls of paths) {
  const versions = urls.map(url => {
    const prefix = url.match(/\/lang\/([a-z-]+)/)?.[1] ?? 'en'
    const item = editions.find(ed => ed.hreflang.toLowerCase() === prefix)
    assert.ok(item, 'Unknown regional URL ' + url)
    return [item.hreflang, url]
  })
  for (const [language, url] of versions) {
    assert.ok(!expected.has(url), 'Duplicate document ' + url)
    expected.add(url)
    const route = url.slice(site.length)
    const html = route === '/' ? index : inspect(route.slice(1) + '.html')
    assert.match(html, /id="cv-entry-progress" hidden[^>]*>[\s\S]*?<progress\b[\s\S]*?<main class="cv-public-document"><script>/, 'Missing first-paint guard on ' + url)
    assert.ok(html.includes('rel="canonical" href="' + url + '"'), url)
    const direction = /^(ar|fa|he)\b/.test(language) ? 'rtl' : 'ltr'
    assert.ok(html.includes('<html lang="' + language + '" dir="' + direction + '"'), url)
    const schema = JSON.parse(html.match(/<script id="cv-page-schema"[^>]*>([^<]+)<\/script>/)?.[1] || '{}')
    assert.equal(schema.inLanguage, language, url)
    assert.equal(schema.url, url)
    const edition = editions.find(item => item.hreflang === language)
    assert.ok(html.includes('href="' + bookPage(edition) + '"'), 'Missing documentation link on ' + url)
    const alternate = [...html.matchAll(/rel="alternate" hreflang="([^"]+)" href="([^"]+)"/gi)].map(match => match.slice(1))
    assert.deepEqual(alternate.sort(), [...versions, ['x-default', urls[0]]].sort(), 'Incorrect alternatives on ' + url)
    assert.doesNotMatch(html, /(?:invite_token|\/invite\/|member_ids|<h1><\/h1>|content="undefined")/i)
    if (url.includes('/places/in/')) assert.equal(schema.spatialCoverage?.['@type'], 'City', url)
  }
}
const documentation = [...inspect('docs/sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1])
assert.equal(new Set(documentation).size, 30)
const markdownIndex = inspect('docs/llms.txt')
const completeDocs = inspect('docs/llms-full.txt')
const searchable = JSON.parse(inspect('docs/search.json'))
assert.deepEqual(searchable.map(item => item.url), documentation)
for (const url of documentation) {
  const name = url.slice(site.length + 1)
  const html = inspect(name + '.html')
  const markdown = inspect(name + '.md')
  assert.ok(html.includes('rel="canonical" href="' + url + '"'), url)
  assert.match(html, /<article>[\s\S]*<h1>[^<]+<\/h1>/)
  assert.doesNotMatch(html, /<div id="root"|name="robots" content="noindex|\/docs\/interface-/)
  assert.ok(markdownIndex.includes('(' + url + '.md)') && completeDocs.includes(markdown.trim()), url)
  for (const [img] of html.matchAll(/<img\b[^>]*>/g)) {
    assert.match(img, / width="[1-9]\d*"/, url)
    assert.match(img, / height="[1-9]\d*"/, url)
  }
  for (const [, src] of html.matchAll(/<(?:img|script)[^>]* src="(\/[^"]+)"/g)) reference(src, '/' + name)
  for (const [, link] of html.matchAll(/href="(\/docs[^"#]*)"/g)) {
    if (!documentation.includes(site + link)) reference(link, '/' + name)
  }
  expected.add(url)
}
for (const item of editions) {
  const url = bookPage(item)
  assert.ok(documentation.includes(url), url)
  const html = inspect(url.slice(site.length + 1) + '.html')
  assert.ok(html.includes('<html lang="' + item.hreflang + '"'), url)
  assert.equal([...html.matchAll(/hreflang="/gi)].length, editions.length + 1)
}
assert.deepEqual(locations.sort(), [...expected].sort())
for (const item of editions) {
  const markdown = inspect(item.guide.slice(site.length + 1))
  assert.ok(markdown.startsWith('# CoolVibes · ' + item.hreflang))
  for (const url of [item.home, item.groups, item.places, bookPage(item)]) assert.ok(markdown.includes('(' + url + ')'), item.guide)
  assert.doesNotMatch(markdown, /\bundefined\b|<html\b/)
}
for (const { title, id, url } of product.guide_sections) {
  assert.equal(url, site + '/llms/' + id + '.md')
  assert.ok(inspect('llms/' + id + '.md').startsWith('# CoolVibes — ' + title + '\n'), id)
}
assert.deepEqual(product.locale_codes.slice().sort(), readdirSync(new URL('../src/locales/', import.meta.url), { withFileTypes: true })
  .filter(entry => entry.isDirectory()).map(entry => entry.name).sort())
const summary = inspect('llms.txt')
const guide = inspect('llms-full.txt')
const contactPage = inspect('contact.html')
const handles = product.in_app_contact.accounts.map(account => account.handle)
const linkedHandles = [...contactPage.matchAll(/href="\/contact#[^"]+">(@\w+)/g)].map(match => match[1])
assert.deepEqual(handles.sort(), [...new Set(linkedHandles)].sort())
for (const text of [summary, guide]) {
  assert.match(text, /^# CoolVibes\b/)
  assert.doesNotMatch(text, /<html\b|<script\b|mailto:|@coolvibes\.gay/i)
  for (const url of product.public_pages) assert.ok(text.includes('(' + url + ')'), 'Missing guide link to ' + url)
  for (const handle of handles) assert.ok(text.includes(handle), 'Missing contact ' + handle)
}
assert.ok(summary.includes('(' + product.documentation.complete_product_guide + ')'))
assert.ok(summary.includes('(' + site + '/product.json)'))
const landing = JSON.parse(readFileSync(new URL('../src/locales/en/landing.json', import.meta.url)))
for (const [key, value] of Object.entries(landing)) {
  if (/^faq_\d+_[qa]$/.test(key)) assert.ok(guide.includes(value), 'Update llms-full.txt for ' + key)
}
const titles = new Set()
const links = new Set()
for (const route of publicPaths) {
  const html = route === '/' ? index : inspect(route.slice(1) + '.html')
  const canonicals = [...html.matchAll(/<link rel="canonical" href="([^"]+)"/g)]
  assert.deepEqual(canonicals.map(match => match[1]), [site + route], route)
  for (const file of ['llms.txt', 'llms-full.txt', 'product.json']) {
    assert.ok(html.includes('href="/' + file + '"'), 'Missing ' + file + ' on ' + route)
  }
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
assert.match(contactPage, /@moderator/)
assert.match(contactPage, /@support/)
assert.doesNotMatch(inspect('_cv/shell.html'), /rel="canonical"|property="og:url"|cv-public-document/)
console.log('Checked', locations.length, 'public documents and the dynamic route fallback')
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
