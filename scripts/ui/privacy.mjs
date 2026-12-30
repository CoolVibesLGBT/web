import assert from 'node:assert/strict'
import fs from 'node:fs'
import { expect } from '@playwright/test'
import { browser, root, setup } from './fixture.mjs'

const cases = [
  { width: 320, height: 568, language: 'tr', theme: 'light', privacy: 'public', choice: 'friends_only' },
  { width: 390, height: 844, language: 'en', theme: 'dark', privacy: 'friends_only', choice: 'private', touch: true },
  { width: 820, height: 900, language: 'ar', theme: 'dark', privacy: 'followers_only', large: true },
  { width: 1440, height: 900, language: 'tr', theme: 'light', privacy: 'mutuals_only' },
  { width: 390, height: 844, language: 'tr', theme: 'dark', privacy: 'private' },
]
const origin = 'http://localhost:5173'
const field = (data, key) => data.split('name="' + key + '"\r\n\r\n')[1]?.split('\r\n')[0]

try {
  for (const item of cases) {
    const { context, page, user, errors } = await setup(item, { privacy: item.privacy })
    await page.setViewportSize({ width: item.width, height: item.height })
    const { profile, create_post: composer } = JSON.parse(fs.readFileSync(root + '/src/locales/' + item.language + '/common.json'))
    const requests = []
    const uploads = []
    const image = 'http://localhost:4001/static/uploads/post/restricted.png'
    const detail = {
      id: '502', public_id: '502', author: user, author_id: user.id,
      created_at: new Date().toISOString(), content: { [item.language]: 'Restricted fixture content' },
      audience: 'public', post_kind: 'post', children: [], engagements: { counts: {}, engagement_details: [] },
      attachments: [{ id: '503', processing_status: 'ready', is_public: true, file: { url: image, mime_type: 'image/png' } }],
    }
    let saved
    await page.route('http://localhost:4001/**', route => {
      const req = route.request(), body = req.postData() ?? ''
      const action = new URL(req.url()).searchParams.get('action') ?? field(body, 'action')
      if (req.url() === image) {
        uploads.push(req.headers().authorization)
        return route.fulfill({ contentType: 'image/png', body: fs.readFileSync(root + '/public/images/brand/dott-v3/icon-128.png') })
      }
      if (action === 'post.fetch') return route.fulfill({ json: { success: true, data: detail } })
      if (action === 'user.update_profile') {
        saved = field(body, 'privacy_level')
        user.privacy_level = saved
        return route.fulfill({ json: { success: true, data: { user } } })
      }
      if (action !== 'post.create') return route.fallback()
      requests.push(body)
      const post = { id: '501', public_id: '501', author: user, author_id: user.id, created_at: new Date().toISOString(),
        content: { en: 'Privacy check' }, audience: field(body, 'audience'), attachments: [], children: [] }
      return route.fulfill({ json: { success: true, data: { post } } })
    })
    await page.goto(origin + '/?compose=post')
    const dialog = page.locator('.cv-composer-dialog')
    const audience = dialog.locator('.cv-article-header .cv-post-audience')
    const menu = page.getByRole('menu', { name: profile.privacy_level, exact: true })
    await dialog.locator('.cv-article-history').waitFor({ timeout: 30000 })
    await page.evaluate(() => document.fonts.ready)
    await expect(dialog.getByRole('heading', { name: composer.title, exact: true })).toBeVisible()
    await expect(audience).toHaveAttribute('value', item.privacy)
    const label = value => composer['audience_' + value + '_label'] ?? profile['privacy_' + value]
    await expect(audience).toHaveAccessibleName(`${composer.title}, ${profile.privacy_level}, ${label(item.privacy)}`)
    await expect(audience.locator('.cv-post-visibility')).toHaveText(label(item.privacy))
    assert(await audience.evaluate(el => {
      const box = el.getBoundingClientRect()
      return box.height >= 44 && box.width >= 44 && box.left >= 0 && box.right <= innerWidth &&
        [...el.querySelectorAll('span')].every(node => node.scrollWidth <= node.clientWidth + 1)
    }), 'Composer title and audience must fit')
    if (item.privacy === 'private') {
      await expect(audience).toBeDisabled()
      await expect(audience.locator('.cv-post-chevron')).toHaveCount(0)
    } else {
      if (item.touch) await audience.tap()
      else await audience.press('Enter')
      await expect(menu).toBeVisible()
      await expect(audience).toHaveAttribute('aria-expanded', 'true')
      const options = menu.getByRole('menuitemradio')
      const expected = item.privacy === 'public' ? ['public', 'community', 'friends_only', 'followers_only', 'mutuals_only', 'private'] : [item.privacy, 'private']
      assert.deepEqual(await options.evaluateAll(items => items.map(option => option.value)), expected)
      await expect(options.locator('span:first-of-type')).toHaveText(expected.map(label))
      const checked = menu.getByRole('menuitemradio', { checked: true })
      await expect(checked).toHaveAttribute('value', item.privacy)
      await expect(checked).toBeFocused()
      const header = await audience.boundingBox()
      assert(await menu.evaluate((node, bottom) => {
        const box = node.parentElement.getBoundingClientRect()
        return box.left >= 0 && box.right <= innerWidth && box.top >= bottom && box.bottom <= innerHeight &&
          [...node.querySelectorAll('button')].every(button => button.offsetHeight >= 44 && button.scrollWidth <= button.clientWidth + 1)
      }, header.y + header.height), 'Menu must open below the title and fit the viewport')
      if (item.touch) {
        await menu.getByRole('menuitemradio', { name: label(item.choice), exact: true }).tap()
      } else {
        await page.keyboard.press('End')
        await expect(options.last()).toBeFocused()
        await page.keyboard.press('Escape')
        await expect(menu).toHaveCount(0)
        await expect(audience).toBeFocused()
        await expect(audience).toHaveAttribute('value', item.privacy)
        if (item.choice) {
          await audience.press('Enter')
          await page.keyboard.press('ArrowDown')
          await page.keyboard.press('ArrowDown')
          await page.keyboard.press('Enter')
        }
      }
      await expect(audience).toHaveAttribute('aria-expanded', 'false')
      await expect(audience.locator('.cv-post-visibility')).toHaveText(label(item.choice ?? item.privacy))
    }
    await dialog.locator('.lexical-editor').fill('Privacy check')
    await dialog.getByRole('button', { name: composer.submit, exact: true }).click()
    await expect.poll(() => requests.length).toBe(1)
    assert.equal(field(requests[0], 'audience'), item.choice ?? item.privacy)
    assert(!requests[0].includes('name="location['))
    if (item.privacy === 'public') {
      await page.goto(origin + '/profile?edit=1')
      const choose = page.getByRole('button', { name: profile.privacy_friends_only, exact: true })
      await choose.click({ timeout: 30000 })
      await expect(choose).toHaveAttribute('aria-pressed', 'true')
      await page.getByRole('button', { name: profile.save, exact: true }).click()
      await expect.poll(() => saved).toBe('friends_only')
      await page.goto(origin + '/?compose=post')
      await dialog.locator('.cv-article-history').waitFor({ timeout: 30000 })
      await page.evaluate(() => document.fonts.ready)
      await expect(audience).toHaveAttribute('value', 'friends_only')
      assert(await audience.evaluate(el => el.offsetHeight === 44), 'Turkish friends label fits under the title at 320px')
      await page.addInitScript(() => {
        window.locationRequests = 0
        navigator.geolocation.getCurrentPosition = () => { window.locationRequests++ }
      })
      await page.goto(origin + '/checkin')
      await page.locator('button.cv-checkin-create').click({ timeout: 30000 })
      const sheet = page.locator('.cv-checkin-selector-sheet')
      const picker = sheet.locator('.cv-sheet-header .cv-post-audience')
      await expect(picker).toHaveAttribute('value', 'private')
      await picker.click()
      await expect(menu.getByRole('menuitemradio', { checked: true })).toHaveAttribute('value', 'private')
      await menu.getByRole('menuitemradio', { name: profile.privacy_friends_only, exact: true }).click()
      await expect(picker).toHaveAttribute('value', 'friends_only')
      await page.route('https://nominatim.openstreetmap.org/search**', route => route.fulfill({
        json: [{ place_id: 1, lat: '40.98', lon: '29.03', display_name: 'Kadıköy, İstanbul, Türkiye' }],
      }))
      await sheet.locator('.cv-checkin-location').click()
      const places = page.locator('.cv-checkin-location-sheet')
      await expect(places.getByRole('searchbox')).toBeVisible()
      assert.equal(await page.evaluate(() => window.locationRequests), 0)
      await places.getByRole('searchbox').fill('Kadıköy')
      await places.getByRole('button', { name: /Kadıköy/ }).click()
      await expect(picker).toHaveAttribute('value', 'private')
      await sheet.locator('.cv-checkin-submit').click()
      await expect.poll(() => requests.length).toBe(2)
      assert.equal(field(requests[1], 'audience'), 'private')
      assert.equal(field(requests[1], 'location[lat]'), '40.98')
    }
    if (item.privacy === 'private') {
      await page.goto(origin + '/' + user.username + '/status/502')
      const card = page.locator('.cv-post').first()
      await expect(card).toContainText('Restricted fixture content', { timeout: 30000 })
      await expect(card.locator('.cv-post-photo img').first()).toHaveAttribute('src', /^blob:/)
      assert(uploads.length > 0 && uploads.every(value => value === 'Bearer profile-redesign-fixture'))
      const strings = JSON.parse(fs.readFileSync(root + '/src/locales/' + item.language + '/common.json'))
      await expect(card.getByRole('button', { name: strings.referrals.share, exact: true })).toHaveCount(0)
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/)
      assert(!await page.locator('head').evaluate(node => node.innerHTML.includes('Restricted fixture content')))
      await expect(page.locator('script[type="application/ld+json"]', { hasText: 'SocialMediaPosting' })).toHaveCount(0)
    }
    assert.deepEqual(errors, [])
    assert.equal(await page.locator('vite-error-overlay').count(), 0)
    console.log(item.width, item.language, item.privacy, 'passed')
    await context.close()
  }
} finally {
  await browser.close()
}
