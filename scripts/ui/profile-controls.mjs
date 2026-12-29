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
  await expect(photos.first()).toHaveAttribute('src', wide)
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
  await changeView('bubble')
  const bubbles = page.locator('.cv-bubble-sphere > button')
  await expect(bubbles).toHaveCount(users.length)
  await page.waitForFunction(() => [...document.querySelectorAll('.cv-bubble-sphere img')].every(img => img.naturalWidth > 0))
  assert(await bubbles.evaluateAll(buttons => buttons.every(button => {
    const img = button.querySelector('img')
    const css = getComputedStyle(button)
    return button.offsetWidth === button.offsetHeight && button.offsetWidth >= 44 &&
      css.borderRadius === '50%' && css.clipPath.startsWith('circle') &&
      getComputedStyle(img).objectFit === 'cover' && img.offsetWidth === img.offsetHeight
  })))
  const first = await bubbles.first().boundingBox()
  const x = first.x + first.width / 2
  const y = first.y + first.height / 2
  const selected = page.locator('.cv-bubble-selection bdi')
  await expect(selected).toHaveText('member0')
  assert(first.width > 150 && first.width >= 2 * (await bubbles.nth(25).boundingBox()).width)
  const reactions = page.locator('.cv-bubble-selection button[aria-pressed]')
  await expect(reactions.first()).toHaveAttribute('aria-pressed', 'true')
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 112, y + 42, { steps: 8 })
  await expect.poll(async () => (await bubbles.first().boundingBox()).width).toBeLessThan(first.width * .8)
  await page.mouse.up()
  await expect(selected).toHaveText(/member[1-9]/)
  await expect(page.locator('dialog[open]')).toHaveCount(0)
  await bubbles.last().focus()
  await expect(selected).toHaveText('member49')
  await reactions.last().click()
  await expect(reactions.last()).toHaveAttribute('aria-pressed', 'true')
  await expect(selected).toHaveText('member49')
  await bubbles.last().focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('dialog[open]').first()).toBeVisible()
  await page.reload()
  await expect(bubbles).toHaveCount(users.length)
  await bubbles.last().focus()
  await expect(reactions.last()).toHaveAttribute('aria-pressed', 'true')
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
  const location = sheet.locator('button:has(svg.lucide-map-pin)[aria-expanded]')
  await expect(sheet.locator('button:has(svg.lucide-map-pin)')).toHaveCount(1)
  const submit = sheet.getByRole('button', { name: await page.locator('button.cv-checkin-create').getAttribute('aria-label'), exact: true })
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
      console.log(item.width, item.language, 'avatars, bubble, card actions, listing ideas, dismissals and check-in passed')
    } finally {
      await context.close()
    }
  }
} finally {
  await browser.close()
}
