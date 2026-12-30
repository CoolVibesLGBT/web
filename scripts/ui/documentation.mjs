import assert from 'node:assert/strict'
import { chromium } from '@playwright/test'

const origin = 'http://localhost:5173'
const browser = await chromium.launch({
  channel: process.env.PLAYWRIGHT_CHANNEL || (process.platform === 'darwin' ? 'chrome' : undefined),
})
try {
  for (const [width, path, direction, theme, zoom] of [
    [320, '/docs/tr', 'ltr', 'dark', 1],
    [390, '/docs', 'ltr', 'light', 1],
    [820, '/docs/ar-sa', 'rtl', 'dark', 1.5],
    [1440, '/docs/guides/product', 'ltr', 'light', 1],
  ]) {
    const page = await browser.newPage({ viewport: { width, height: 860 }, colorScheme: theme, reducedMotion: 'reduce' })
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort())
    await page.goto(origin + path)
    if (zoom !== 1) await page.locator('html').evaluate((el, ratio) => { el.style.fontSize = 17 * ratio + 'px' }, zoom)
    assert.equal(await page.locator('html').getAttribute('dir'), direction)
    assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'), 'https://coolvibes.gay' + path)
    assert.equal(await page.locator('h1').count(), 1)
    assert.equal(await page.locator('.lang a').count(), 23)
    assert.equal(await page.locator('#root').count(), 0)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), path)
    await page.locator('.lang summary').press('Enter')
    await page.locator('.lang a[href="/docs/tr"]').waitFor()
    await page.keyboard.press('Escape')
    assert.equal(await page.locator('.lang').getAttribute('open'), null)
    const menu = page.locator('.menu summary')
    if (await menu.isVisible()) await menu.press('Enter')
    const input = page.getByRole('searchbox')
    await input.fill('no-matching-page-23147')
    assert.equal(await page.locator('#results a').count(), 0)
    await input.fill('İstanbul')
    await page.locator('#results a[href="/docs/tr"]').waitFor()
    await page.locator('#results a[href="/docs/tr"]').click()
    await page.waitForURL(origin + '/docs/tr')
    await page.locator('article a[href="/lang/tr/group/group_tr"]').waitFor()
    await page.locator('article img[src="/docs/assets/heroes/tr.jpg"]').evaluate(img => img.decode())
    await page.locator('footer a[href="/docs/tr.md"]').scrollIntoViewIfNeeded()
    assert.ok(await page.evaluate(() => scrollY > 0))
    assert.deepEqual(errors, [])
    console.log('Documentation, language menu, search and reading', width, path)
    await page.close()
  }
} finally {
  await browser.close()
}
