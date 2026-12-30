import assert from 'node:assert/strict'
import { browser, setup } from './fixture.mjs'

const local = 'http://localhost:5173'
const image = { file: { url: local + '/icons/icon_512x512@2x.png' } }
const group = {
  id: '55555555-5555-4555-8555-555555555555', public_username: 'group_tr', visibility: 'public',
  title: { en: 'Türkiye', tr: 'Türkiye' }, description: { en: 'Public preview', tr: 'Herkese açık sohbet' },
  avatar: image, cover: image, hero: image, member_count: 4,
}
const privateGroup = { ...group, id: '66666666-6666-4666-8666-666666666666', public_username: 'group_hidden', visibility: 'private', title: { en: 'Private fixture' } }
const cases = [
  { width: 390, theme: 'dark', prefix: '/lang/tr' },
  { width: 320, theme: 'light', prefix: '', legacy: true },
  { width: 820, theme: 'dark', prefix: '/lang/ar-sa', large: true },
  { width: 1440, theme: 'light', prefix: '', member: true },
]
async function checkImages(page, selector, count, guest) {
  const images = page.locator(selector)
  await images.first().waitFor()
  await page.waitForFunction(({ selector, count }) => {
    const images = [...document.querySelectorAll(selector)]
    return images.length === count && images.every(image => image.naturalWidth > 0)
  }, { selector, count })
  for (const filter of await images.evaluateAll(items => items.map(item => getComputedStyle(item).filter))) {
    if (guest) assert.match(filter, /^blur\([1-9]/)
    else assert.equal(filter, 'none')
  }
}
try {
  for (const item of cases) {
    const guest = !item.member
    const { page, context, errors, sent } = await setup({ language: 'en', ...item }, { authenticated: !guest, external: guest })
    const calls = []
    const locations = []
    await page.addInitScript(() => {
      navigator.geolocation.getCurrentPosition = () => { window.locationRequested = true }
    })
    await page.route('https://tiles.openfreemap.org/styles/liberty', route => route.fulfill({
      json: { version: 8, sources: {}, layers: [] },
    }))
    await page.route('http://localhost:4001/**', async route => {
      const request = route.request()
      const data = request.postData() || ''
      const field = name => data.split('name="' + name + '"\r\n\r\n')[1]?.split('\r\n')[0]
      const action = new URL(request.url()).searchParams.get('action') ?? field('action')
      const ok = data => route.fulfill({ json: { success: true, data } })
      if (action === 'chat.group.list') return ok({ groups: [group, privateGroup], cursor: null })
      if (action === 'chat.group.preview') return ok({ group: field('public_username') === 'group_hidden' ? privateGroup : group })
      if (action === 'place.fetch') {
        locations.push([Number(field('latitude')), Number(field('longitude'))])
        return ok({ places: [], cursor: null })
      }
      if (action?.startsWith('chat.')) calls.push(action)
      if (action === 'chat.fetch_chats') return ok({ chats: [] })
      return route.fallback()
    })
    const canonical = path => page.locator('link[rel=canonical][href="https://coolvibes.gay' + path + '"]').waitFor({ state: 'attached' })
    const directory = item.prefix + '/discover/groups'
    if (item.prefix === '/lang/tr') {
      await page.goto(local + item.prefix)
      await page.locator('a[href="' + directory + '"]').first().waitFor({ state: 'attached' })
      await canonical(item.prefix)
      assert.match(await page.locator('html').getAttribute('lang'), /^tr\b/)
      assert.equal(await page.locator('link[hreflang]').count(), 24)
      const city = item.prefix + '/places/in/istanbul'
      await page.goto(local + city)
      await page.getByText(/Beyoğlu ve Şişli/).first().waitFor()
      await canonical(city)
      await page.waitForLoadState('networkidle')
      assert.deepEqual(locations.at(-1), [41.034, 28.98])
      assert.equal(await page.evaluate(() => !!window.locationRequested), false)
      assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
    }
    await page.goto(local + (item.legacy ? '/messages/groups' : directory))
    await canonical(directory)
    const rows = page.locator('.cv-groups-browse-row')
    await rows.first().waitFor()
    assert.equal(await rows.count(), 1)
    assert.ok((await rows.innerText()).includes('Türkiye'))
    if (item.large) assert.equal(await page.locator('html').getAttribute('dir'), 'rtl')
    assert.equal(await page.locator('.cv-groups-browse-scope').count(), guest ? 0 : 1)
    await checkImages(page, '.cv-group-member-avatar img', 1, guest)
    const choices = page.locator('.cv-auth-choice')
    if (guest) {
      await rows.locator('.cv-groups-browse-action').click()
      await choices.first().waitFor()
      assert.equal(await choices.count(), 2)
      await page.keyboard.press('Escape')
      await choices.first().waitFor({ state: 'hidden' })
    }
    await rows.locator('button').first().click()
    const detail = (item.prefix === '/lang/tr' ? item.prefix : '') + '/group/group_tr'
    await page.waitForURL(local + detail)
    await page.locator('.cv-group-invitation-card h1').waitFor()
    await canonical(detail)
    if (item.prefix === '/lang/tr') await page.getByText('Herkese açık sohbet').waitFor()
    const media = '.cv-group-invitation-wallpaper img, .cv-group-invitation-cover img, .cv-group-info-avatar img'
    await checkImages(page, media, 3, guest)
    if (guest) {
      await page.locator('.cv-group-info-avatar').click()
      await checkImages(page, media, 3, true)
      await page.locator('button.cv-group-save').focus()
      await page.keyboard.press('Enter')
      await choices.first().waitFor()
      assert.equal(await choices.count(), 2)
      await page.keyboard.press('Escape')
      await page.goto(local + '/group/group_hidden')
      await page.locator('.cv-group-invitation [role=alert]').waitFor()
      assert.equal(await page.locator('.cv-group-invitation-card h1').count(), 0)
      assert.match(await page.locator('meta[name=robots]').getAttribute('content'), /noindex/)
      assert.deepEqual(calls, [])
    }
    assert.deepEqual(sent, [])
    assert.deepEqual(errors, [])
    console.log('Group directory and preview', item.width, directory, guest ? 'guest' : 'member')
    await context.close()
  }
} finally {
  await browser.close()
}
