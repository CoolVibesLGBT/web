// Run against the production bundle. No traffic leaves the browser fixture.
import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { chromium } from '@playwright/test'

const root = path.resolve(process.argv[2] || 'dist')
const origin = 'https://coolvibes.gay'
const index = readFileSync(path.join(root, 'index.html'), 'utf8')
const entry = new URL(index.match(/<script\b[^>]*type="module"[^>]*src="([^"]+)"/)[1], origin).href
const browser = await chromium.launch({
  channel: process.env.PLAYWRIGHT_CHANNEL || (process.platform === 'darwin' ? 'chrome' : undefined),
})
const cases = [
  { width: 320, lang: 'tr', optOut: 'doNotTrack' },
  { width: 390, lang: 'en' },
  { width: 820, lang: 'ar', optOut: 'globalPrivacyControl' },
  { width: 1440, lang: 'tr' },
]
try {
  const plain = await browser.newPage({ javaScriptEnabled: false, serviceWorkers: 'block' })
  await plain.route('**/*', route => {
    const url = new URL(route.request().url())
    if (url.origin !== origin) return route.abort()
    const file = url.pathname === '/lang/ar-sa' ? 'lang/ar-sa.html' : url.pathname.slice(1)
    return route.fulfill({ path: path.join(root, file) })
  })
  await plain.goto(origin + '/lang/ar-sa')
  assert.equal(await plain.locator('html').getAttribute('dir'), 'rtl')
  assert(await plain.locator('.cv-public-document h1').isVisible())
  assert(await plain.locator('.cv-public-document nav a').first().isVisible())
  assert(await plain.locator('.cv-route-loading').isHidden())
  await plain.close()

  for (const { width, lang, optOut } of cases) {
    const context = await browser.newContext({
      locale: lang, viewport: { width, height: 810 }, reducedMotion: 'reduce',
      colorScheme: width < 390 || width === 1440 ? 'light' : 'dark', serviceWorkers: 'block',
    })
    const events = []
    const errors = []
    let attempts = 0
    let entryRequests = 0
    let resume
    const held = new Promise(resolve => { resume = resolve })
    await context.addInitScript(({ lang, optOut }) => {
      localStorage.setItem('lang', lang)
      if (optOut) Object.defineProperty(navigator, optOut, { value: optOut === 'doNotTrack' ? '1' : true })
      if (lang === 'ar') document.addEventListener('DOMContentLoaded', () => {
        document.documentElement.style.fontSize = '25.5px'
      })
    }, { lang, optOut })
    await context.routeWebSocket('**/*', ws => ws.close())
    await context.route('**/*', async route => {
      const req = route.request()
      const url = new URL(req.url())
      if (url.href === entry) {
        if (++entryRequests === 1) return route.abort()
        await held
      }
      if (url.origin === origin) {
        const file = path.resolve(root, '.' + url.pathname)
        if (!file.startsWith(root + path.sep) && file !== root) return route.abort()
        if (statSync(file, { throwIfNoEntry: false })?.isFile()) return route.fulfill({ path: file })
        if (!req.isNavigationRequest()) return route.abort()
        const document = url.pathname === '/' ? 'index.html' : url.pathname === '/places' ? 'places.html' : '_cv/shell.html'
        return route.fulfill({ path: path.join(root, document) })
      }
      if (url.hostname === 'analytics.researchcave.com') {
        if (url.pathname !== '/api/track' || url.search || req.method() !== 'POST' || req.headers().referer || req.headers().cookie) {
          errors.push('Unexpected analytics request')
        }
        events.push(req.postDataJSON())
        return route.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': origin } })
      }
      if (url.hostname !== 'api.coolvibes.gay') return route.abort()
      const action = url.searchParams.get('action') ?? req.postData()?.match(/name="action"\r\n\r\n([^\r]+)/)?.[1]
      const user = { id: '1234', public_id: '1234', username: 'testfixture' }
      let data = {}
      if (action === 'system.initial_sync') data = {
        preferences: { attributes: [], interests: [], fantasies: [] }, status: 'online',
        languages: { [lang]: { code: lang } }, countries: {}, event_kinds: [], report_kinds: [],
        registration_captcha: { enabled: false },
      }
      if (action === 'auth.register') {
        attempts++
        if (attempts === 1) return route.fulfill({ json: { success: false, message: 'Fixture error' } })
        data = { token: 'fixture-account-token', user }
      }
      if (action === 'auth.user_info') data = { user }
      if (action === 'place.fetch') data = { places: [], cursor: null }
      return route.fulfill({ json: { success: true, data } })
    })
    const page = await context.newPage()
    page.setDefaultTimeout(8000)
    page.on('pageerror', error => errors.push(error.message))
    // Simulate a failed bundle, then a cache-disabled reload with a slow entry.
    await page.goto(origin + '/?example=private#fixture')
    await page.locator('.cv-public-document h1').waitFor()
    assert(await page.locator('.cv-route-loading').isHidden())
    try {
      await page.reload({ waitUntil: 'commit' })
      await page.locator('.cv-route-loading progress').waitFor()
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      assert.equal(await page.locator('.cv-public-document h1').count(), 1)
      assert(await page.locator('.cv-public-document').isHidden(), 'Static copy flashed before React')
      assert(await page.locator('html.' + (width === 390 || width === 820 ? 'dark' : 'light')).count())
    } finally {
      resume()
    }
    const join = page.locator('.cv-landing-hero-actions button')
    await join.waitFor()
    assert.equal(await page.locator('.cv-public-document').count(), 0)
    assert.equal(await page.locator('.cv-landing').getAttribute('dir'), lang === 'ar' ? 'rtl' : 'ltr')
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    assert.equal(await page.locator('.cv-landing-places').getAttribute('href'), '/places')
    await page.evaluate(async () => { await document.fonts.ready })
    await page.locator('.cv-landing-explore-bar button').nth(1).click()
    const offsets = await page.locator('.cv-landing').evaluate(landing => {
      const header = landing.querySelector('.cv-public-header').getBoundingClientRect()
      const bar = landing.querySelector('.cv-landing-explore-bar').getBoundingClientRect()
      const section = landing.querySelector('#dating').getBoundingClientRect()
      return [bar.top - header.bottom, section.top - bar.bottom]
    })
    assert(offsets.every(value => Math.abs(value) < 1), `Landing navigation gaps at ${width}px: ${offsets}`)
    await page.locator('.cv-landing').evaluate(landing => { landing.scrollTop = 0 })
    await page.locator('.cv-public-login').click()
    const choices = page.locator('.cv-auth-choice')
    await choices.first().waitFor()
    assert.equal(await choices.first().getAttribute('aria-pressed'), 'true')
    await page.keyboard.press('Escape')
    await choices.first().waitFor({ state: 'hidden' })
    await join.focus()
    await page.keyboard.press('Enter')
    await choices.last().waitFor()
    assert.equal(await choices.count(), 2)
    assert.equal(await choices.last().getAttribute('aria-pressed'), 'true')
    const submit = page.locator('.cv-auth-submit')
    await submit.click()
    await page.locator('input[autocomplete=username]').fill('testfixture')
    for (const input of await page.locator('input[autocomplete=new-password]').all()) await input.fill('FixturePassword123!')
    await page.locator('.cv-auth-fields input[type=checkbox]').check()
    await submit.click()
    await page.locator('.cv-auth-error').waitFor()
    await submit.click()
    await page.waitForFunction(() => localStorage.getItem('authToken') === 'fixture-account-token')
    assert.equal(attempts, 2)
    await page.goto(origin + '/settings')
    await page.goto(origin + '/places')
    assert.deepEqual(errors, [])
    const expected = ['pageview', 'signup_opened', 'signup_submitted', 'signup_failed', 'signup_submitted', 'signup_completed']
    assert.deepEqual(events, optOut ? [] : expected.map(name => ({
      site_id: '97869b2bbfde', hostname: 'coolvibes.gay', pathname: '/',
      ...(name === 'pageview' ? { type: name } : { type: 'custom_event', event_name: name }),
    })))
    await context.close()
    console.log('Passed public entry', width, lang, optOut || 'minimal events')
  }
} finally {
  await browser.close()
}
