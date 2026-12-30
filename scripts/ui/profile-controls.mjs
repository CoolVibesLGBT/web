import assert from 'node:assert/strict'
import { expect } from '@playwright/test'
import { browser, setup } from './fixture.mjs'

const host = 'http://localhost:5173'
const cases = [
  { width: 320, height: 568, language: 'tr', theme: 'light' },
  { width: 390, height: 844, language: 'en', theme: 'dark' },
  { width: 820, height: 900, language: 'ar', theme: 'dark', large: true },
  { width: 1440, height: 900, language: 'tr', theme: 'light' },
]
const actionOf = request => new URL(request.url()).searchParams.get('action') ?? request.postData()?.match(/name="action"\r\n\r\n([^\r]+)/)?.[1]

async function closeControl(sheet) {
  const button = sheet.locator('button.cv-modal-close').first()
  await expect(button).toBeVisible()
  const dimensions = await button.evaluate(el => [el.offsetWidth, el.offsetHeight, getComputedStyle(el).borderRadius])
  assert.deepEqual(dimensions, [44, 44, '50%'])
  return button
}

async function checkNearbyPortrait(card, expectedSource) {
  const photo = card.locator('.cv-person-avatar img')
  await card.waitFor()
  await expect(photo).toHaveAttribute('src', expectedSource)
  await photo.evaluate(img => img.decode())
  const link = card.locator('.cv-person-profile')
  await link.hover()
  const overlay = () => card.evaluate(el => {
    const tile = el.getBoundingClientRect()
    const photo = el.querySelector('.cv-person-avatar img')
    const rect = photo.getBoundingClientRect()
    const tint = getComputedStyle(el.querySelector('.cv-person-layout'), '::after')
    return {
      fullPhoto: ['left', 'top', 'right', 'bottom'].every(edge => Math.abs(rect[edge] - tile[edge]) < 1),
      fit: getComputedStyle(photo).objectFit,
      fullTint: Math.abs(parseFloat(tint.width) - tile.width) < 1 && Math.abs(parseFloat(tint.height) - tile.height) < 1,
      color: tint.backgroundColor,
      events: tint.pointerEvents,
    }
  })
  const profile = await overlay()
  assert(profile.fullPhoto && profile.fullTint, 'The portrait and hover tint cover the whole card')
  assert.equal(profile.fit, 'cover')
  assert.equal(profile.events, 'none')
  assert.notEqual(profile.color, 'rgba(0, 0, 0, 0)')
  for (const action of await card.locator('.cv-person-actions button').all()) {
    await action.hover()
    assert.deepEqual(await overlay(), profile, 'Moving to a button preserves the full-card highlight')
  }

  // Reduced motion skips RippleEffects, including its positioning of the wave.
  const page = card.page()
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  const action = card.locator('.cv-person-actions button').last()
  for (const control of [action, link]) {
    await control.hover()
    await page.mouse.down()
    const wave = control.locator('.cv-ripple')
    try {
      await wave.waitFor({ state: 'attached' })
      const pressed = await overlay()
      assert(pressed.fullPhoto, 'Pressing must not resize or crop the portrait')
      const target = await (control === link ? card : action).boundingBox()
      const bounds = await wave.boundingBox()
      for (const key of ['x', 'y', 'width', 'height']) {
        assert(Math.abs(target[key] - bounds[key]) < 1, 'Ripple follows the pressed surface')
      }
      if (control === link) assert.notEqual(pressed.color, profile.color)
      else assert.equal(pressed.color, profile.color, 'A button press does not press the profile')
    } finally {
      await page.mouse.move(1, 1)
      await page.mouse.up()
    }
    await wave.waitFor({ state: 'detached' })
    assert((await overlay()).fullPhoto)
  }
  await page.emulateMedia({ reducedMotion: 'reduce' })
}

async function nearby(page) {
  const users = Array.from({ length: 50 }, (_, i) => ({
    public_id: String(2400 + i), username: 'member' + i, displayname: 'Deniz ' + i, location: { display: 'İstanbul' },
  }))
  const broken = host + '/unavailable.webp'
  const wide = host + '/wide.svg'
  users[0].avatar = { file: { url: wide, variants: { image: { large: { url: broken }, small: { url: broken } } } } }
  users[1].profile_image_url = host + '/images/classifieds/animals.webp'
  users[2].avatar = { file: { url: broken } }
  await page.route(wide, route => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="100"><rect width="300" height="100" fill="teal"/></svg>' }))
  await page.route(broken, route => route.fulfill({ status: 404, body: '' }))
  users[0].viewer_reaction = 'like'
  users[1].viewer_reaction = 'dislike'
  let failNext = false
  await page.route('http://localhost:4001/**', route => {
    const action = actionOf(route.request())
    if (action === 'user.fetch.nearby.users' || action === 'search.global') {
      return route.fulfill({ json: { success: true, data: { users, cursor: null } } })
    }
    if (['user.like.toggle', 'user.dislike.toggle'].includes(action)) {
      if (failNext) {
        failNext = false
        return route.fulfill({ status: 503, body: '' })
      }
      const target = route.request().postData().match(/name="likee_id"\r\n\r\n([^\r]+)/)?.[1]
      const user = users.find(item => item.public_id === target)
      assert(user)
      const reaction = action === 'user.like.toggle' ? 'like' : 'dislike'
      user.viewer_reaction = user.viewer_reaction === reaction ? '' : reaction
      return route.fulfill({ json: { success: true, data: { status: !!user.viewer_reaction } } })
    }
    return route.fallback()
  })
  const changeView = viewMode => page.evaluate(mode => window.dispatchEvent(
    new CustomEvent('cv:nearby-set-view-mode', { detail: { viewMode: mode } })
  ), viewMode)
  await page.goto(host + '/nearby')
  const cards = page.locator('.cv-person-card')
  const photos = cards.locator('.cv-person-avatar img')
  await checkNearbyPortrait(cards.first(), wide)
  await expect(photos.nth(1)).toHaveAttribute('src', users[1].profile_image_url)
  await expect(photos.nth(2)).toHaveAttribute('src', /^data:image\/svg/)
  assert.notEqual(await photos.nth(2).getAttribute('src'), await photos.nth(3).getAttribute('src'))
  const actions = cards.first().locator('.cv-person-actions button')
  await expect(actions.locator('svg')).toHaveCount(3)
  assert(await actions.evaluateAll(nodes => nodes.every(n => n.title && n.offsetWidth >= 44 && n.offsetHeight >= 44 && n.querySelector('svg').getBoundingClientRect().width >= 22)))
  await expect(actions.nth(1)).toHaveAttribute('aria-pressed', 'true')
  const heart = actions.nth(1).locator('svg')
  const likedColor = await heart.evaluate(svg => getComputedStyle(svg).color)
  await expect(heart).toHaveAttribute('fill', 'currentColor')
  await expect(cards.nth(1).locator('[data-disliked]')).toBeVisible()
  await actions.nth(1).click()
  await expect(actions.nth(1)).toHaveAttribute('aria-pressed', 'false')
  await expect(heart).toHaveAttribute('fill', 'none')
  const inactiveColor = await cards.nth(1).locator('button[aria-pressed="false"] svg').evaluate(svg => getComputedStyle(svg).color)
  assert.notEqual(inactiveColor, likedColor)
  await expect(heart).toHaveCSS('color', inactiveColor)
  await actions.last().click()
  await closeControl(page.locator('dialog[open]').last())
  await page.locator('dialog[open] .cv-person-menu button[aria-pressed]').click()
  await expect(actions.last()).toHaveAttribute('data-disliked', 'true')
  await changeView('list')
  const list = page.locator('.cv-person-card[data-view="list"]').first().locator('.cv-person-actions button[aria-pressed]')
  await expect(list.last()).toHaveAttribute('aria-pressed', 'true')
  await list.first().click()
  await expect(list.first()).toHaveAttribute('aria-pressed', 'true')
  await expect(list.last()).toHaveAttribute('aria-pressed', 'false')
  failNext = true
  await list.last().click()
  await expect(cards.first().getByRole('alert')).toBeVisible()
  await expect(list.first()).toHaveAttribute('aria-pressed', 'true')
  await changeView('card')
  await expect(page.locator('.cv-person-card[data-view="card"]').first().locator('[aria-pressed]')).toHaveAttribute('aria-pressed', 'true')
  await checkNearbyPortrait(cards.first(), wide)
  // Retired preferences must not strand returning members in an empty view.
  await page.evaluate(() => {
    localStorage.setItem('nearbyViewMode', 'bubble')
    localStorage.setItem('viewMode', 'bubble')
  })
  await page.reload()
  await expect(page.locator('.cv-people-results')).toHaveAttribute('data-layout', 'grid')
  await expect.poll(() => page.evaluate(() => [localStorage.getItem('nearbyViewMode'), localStorage.getItem('viewMode')])).toEqual(['grid', null])
  await changeView('bubble')
  await expect(page.locator('.cv-people-results')).toHaveAttribute('data-layout', 'grid')
  await expect(page.locator('.cv-tab-bar--top .cv-adaptive-measure .cv-adaptive-tab')).toHaveCount(4)
  await expect(actions.nth(1)).toHaveAttribute('aria-pressed', 'true')
  await page.goto(host + '/search?q=member')
  await expect(actions.nth(1)).toHaveAttribute('aria-pressed', 'true')
  await expect(cards.nth(1).locator('[data-disliked]')).toBeVisible()
}

async function listings(page) {
  await page.goto(host + '/classifieds')
  const ideas = page.locator('.cv-classified-template')
  await expect(ideas).toHaveCount(5)
  const files = new Set()
  for (const idea of await ideas.all()) {
    const img = idea.locator('img')
    files.add(await img.getAttribute('src'))
    await img.evaluate(el => el.decode())
    await idea.press('Enter')
    const sheet = page.locator('.cv-classified-sheet')
    await expect(sheet.locator('#classified-title')).toHaveValue(await idea.getAttribute('aria-label'))
    const close = await closeControl(sheet)
    await close.click()
    await expect(sheet).toHaveCount(0)
  }
  assert.equal(files.size, 5)
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
}

async function checkIn(page) {
  await page.route('https://nominatim.openstreetmap.org/search**', route => route.fulfill({
    json: [{ place_id: 1, lat: '40.98', lon: '29.03', display_name: 'Kadıköy, İstanbul' }],
  }))
  await page.goto(host + '/checkin')
  const nav = page.locator('.cv-checkin-nav')
  await expect(nav).toBeVisible()
  await expect(page.locator('.skyline-page-scroll').filter({ has: nav }).locator('select, input[type="search"]')).toHaveCount(0)
  assert(await nav.evaluate(el => el.scrollWidth <= el.clientWidth + 1 &&
    [...el.querySelectorAll(':scope > button')].every(button => button.offsetWidth === 44 && button.offsetHeight === 44)))
  await page.locator('button.cv-checkin-create').click()
  const sheet = page.locator('.cv-checkin-selector-sheet')
  await expect(sheet.locator('.lexical-editor')).toBeVisible()
  const close = await closeControl(sheet)
  const location = sheet.locator('button.cv-checkin-location')
  await expect(sheet.locator('button:has(svg.lucide-map-pin)')).toHaveCount(1)
  const submit = sheet.locator('button.cv-checkin-submit')
  await expect(submit).toBeDisabled()
  await location.click()
  await expect(location).toHaveAttribute('aria-expanded', 'true')
  const search = sheet.locator('input[placeholder]').last()
  await expect(search).toBeInViewport({ ratio: .95 })
  await search.fill('Kadıköy')
  await sheet.getByRole('button', { name: /Kadıköy/ }).first().click()
  await expect(location).toHaveAttribute('aria-expanded', 'false')
  await expect(submit).toBeEnabled()
  await close.click()
  await expect(sheet).toBeHidden()
}

try {
  for (const item of cases) {
    const { context, page, errors } = await setup(item, { premium: true })
    try {
      await page.setViewportSize({ width: item.width, height: item.height })
      await nearby(page)
      await listings(page)
      await checkIn(page)
      assert.deepEqual(errors, [])
      console.log(item.width, item.language, 'avatars, saved views, card actions, listing ideas, dismissals and check-in passed')
    } finally {
      await context.close()
    }
  }
} finally {
  await browser.close()
}
