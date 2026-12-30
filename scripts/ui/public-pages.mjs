import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { browser, root, setup } from './fixture.mjs'

const site = 'https://coolvibes.gay'
const local = 'http://localhost:5173'
const routes = {
  '/terms': '/legal/terms',
  '/privacy': '/legal/privacy',
  '/support': '/legal/help',
  '/impressum': '/imprint',
  '/imprint': '/imprint',
  '/team': '/team',
  '/about': '/legal/about',
  '/contact': '/contact',
  '/contact-us': '/contact',
  '/legal/contact': '/contact',
  '/privacy-policy': '/legal/privacy',
}
const cases = [
  { width: 390, language: 'en', theme: 'dark' },
  { width: 320, language: 'tr', theme: 'light' },
  { width: 820, language: 'ar', theme: 'dark', large: true },
  { width: 1440, language: 'de', theme: 'light', authenticated: true },
]

try {
  for (const item of cases) {
    const { context, page, errors, calls } = await setup(item, { authenticated: !!item.authenticated, external: !item.authenticated })
    calls.length = 0
    const dictionary = name => JSON.parse(readFileSync(root + '/src/locales/' + item.language + '/' + name + '.json', 'utf8'))
    const legal = dictionary('legal')
    const labels = { '/team': legal.organization.team, '/imprint': legal.organization.imprint, '/contact': dictionary('common').places.contact }
    const paths = item.language === 'en' ? Object.keys(routes) : ['/team', '/impressum', '/contact-us', '/privacy-policy']
    for (const path of paths) {
      const canonical = routes[path]
      const title = labels[canonical] || legal.pages[canonical.split('/').at(-1)].title
      await page.goto(local + path + '?source=fixture', { waitUntil: 'domcontentloaded' })
      await page.getByRole('heading', { name: title, exact: true, level: 1 }).waitFor()
      assert.equal(await page.locator('.cv-legal').getAttribute('dir'), item.language === 'ar' ? 'rtl' : 'ltr')
      assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'), site + canonical)
      assert.equal(await page.locator('meta[property="og:url"]').getAttribute('content'), site + canonical)
      assert.doesNotMatch(await page.locator('meta[name=robots]').getAttribute('content'), /noindex/i)
      assert((await page.title()).includes(title), path)
      if (labels[canonical]) {
        const rows = page.locator('.cv-legal-index-item')
        await rows.last().scrollIntoViewIfNeeded()
        await rows.locator('img').evaluateAll(images => Promise.all(images.map(img => img.decode())))
        assert(await rows.evaluateAll(items => items.every(row => row.scrollWidth <= row.clientWidth + 1 && row.clientHeight >= 44)), path)
        assert.equal(await page.locator('a[href^="mailto:"]').count(), 0)
        assert.equal(await page.locator('button.cv-legal-message').filter({ hasText: '@core' }).count(), 1)
      }
      assert(await page.locator('.cv-legal').evaluate(node => node.scrollWidth <= node.clientWidth + 1), path)
    }
    const team = page.locator('.cv-legal-footer a[href="/team"]')
    await team.focus()
    await page.keyboard.press('Enter')
    await page.waitForURL(local + '/team')
    await page.locator('.cv-legal-index-item[href="https://github.com/CoolVibesLGBT"]').waitFor()
    await page.goBack()
    await page.locator('.cv-legal-document').waitFor()
    assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'), site + routes[paths.at(-1)])
    assert(!calls.includes('user.fetch_profile'))
    assert.deepEqual(errors, [])
    console.log('Passed public routes', item.language, item.width, item.authenticated ? 'member' : 'guest')
    await context.close()
  }
} finally {
  await browser.close()
}
