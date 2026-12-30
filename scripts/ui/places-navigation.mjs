import assert from 'node:assert/strict'
import fs from 'node:fs'
import { expect } from '@playwright/test'
import { browser, root, setup } from './fixture.mjs'

const place = { public_id: 'fixture-cafe', extras: { place: { name: 'Fixture Cafe', latitude: 41, longitude: 29 } } }
const localized = {
  public_id: 'local-only', title: { el: 'Καφές' },
  metadata: { name: 'Old title', description: 'Accessible entrance' },
  location: { town: 'Kadıköy', country: 'Türkiye', latitude: 41.01, longitude: 29.01 },
}
try {
  for (const item of [
    { width: 1440, language: 'tr', theme: 'light' },
    { width: 1280, language: 'en', theme: 'dark', authenticated: true },
    { width: 1440, language: 'ar', theme: 'dark', large: true },
    { width: 820, language: 'ar', theme: 'dark', large: true },
    { width: 390, language: 'en', theme: 'dark' },
    { width: 320, language: 'tr', theme: 'light' },
  ]) {
    const authenticated = Boolean(item.authenticated)
    const { context, page, errors } = await setup(item, { authenticated, external: !authenticated })
    const copy = JSON.parse(fs.readFileSync(root + '/src/locales/' + item.language + '/common.json', 'utf8'))
    await page.addInitScript(() => {
      window.locationRequests = 0
      navigator.geolocation.getCurrentPosition = (success, failure) => {
        window.locationRequests++
        failure({ code: 1 })
      }
    })
    await page.route('https://tiles.openfreemap.org/styles/liberty', route => route.fulfill({
      json: { version: 8, sources: {}, layers: [] },
    }))
    await page.route('http://localhost:4001/**', route => {
      const request = route.request()
      const action = new URL(request.url()).searchParams.get('action') ?? request.postData()?.match(/name="action"\r\n\r\n([^\r]+)/)?.[1]
      if (action !== 'place.fetch') return route.fallback()
      return route.fulfill({ json: { success: true, data: { places: [place, localized], cursor: null } } })
    })
    const left = page.locator('.cv-desktop-navigation nav')
    const right = page.locator('.cv-right-sidebar')
    const main = page.locator('main.cv-center-col')
    const menu = page.locator('.cv-app-header').getByRole('button', { name: copy.app.sidebar.primary, exact: true })
    const checkNavigation = async () => {
      if (item.width < 1280) {
        await expect(left).toBeHidden()
        await expect(right).toBeHidden()
        await expect(menu).toHaveCount(1)
        await menu.press('Enter')
        await expect(page.getByRole('dialog').getByText(copy.auth.sign_in, { exact: true })).toBeVisible()
        await page.keyboard.press('Escape')
        return
      }
      await expect(left.locator('[aria-current=page]')).toHaveText(copy.app.nav.places)
      await expect(right.locator('.cv-app-version')).toBeVisible()
      const [a, b, c] = (await Promise.all([left, main, right].map(el => el.boundingBox()))).sort((x, y) => x.x - y.x)
      assert(a.x + a.width <= b.x + 1 && b.x + b.width <= c.x + 1)
      assert(a.x >= -1 && c.x + c.width <= item.width + 1)
    }
    await page.goto('http://localhost:5173/places')
    const card = page.getByText('Fixture Cafe', { exact: true }).first()
    await card.waitFor()
    await expect(main.locator('.gm-map-root')).toHaveCount(0)
    await expect(main.locator('a[href="/places/local-only"] h3')).toHaveText('Καφές')
    assert.equal(await page.evaluate(() => window.locationRequests), 0)
    const search = main.getByRole('searchbox')
    await search.fill('Kadıköy')
    await expect(main.locator('article')).toHaveCount(1)
    await expect(main.locator('article')).toContainText('Καφές')
    await search.fill('')
    await main.getByRole('button', { name: copy.auth.allow_location, exact: true }).click()
    await expect(main.getByText(copy.places.location_permission_error)).toBeVisible()
    await expect(main.locator('article')).toHaveCount(2)
    assert.equal(await page.evaluate(() => window.locationRequests), 1)
    await checkNavigation()
    const tabs = main.getByRole('tablist', { name: copy.app.nav.places })
    await tabs.getByRole('tab', { name: copy.nearby.view_map, exact: true }).click()
    await expect(main.locator('article')).toHaveCount(0)
    await expect(main.locator('.gm-map-root')).toBeVisible()
    await checkNavigation()
    if (item.width >= 1280) {
      const map = await main.locator('.gm-map-root').boundingBox()
      const column = await main.boundingBox()
      assert(map.width > 0 && map.x >= column.x && map.x + map.width <= column.x + column.width)
      if (!authenticated) {
        await left.getByRole('button', { name: copy.app.nav.messages, exact: true }).click()
        await expect(page.locator('dialog[open] .cv-auth-choice')).toHaveCount(2)
        await page.keyboard.press('Escape')
        await expect(page).toHaveURL(/\/places$/)
      }
    }
    await tabs.getByRole('tab', { name: copy.nearby.view_grid, exact: true }).click()
    await expect(main.locator('.gm-map-root')).toBeHidden()
    await main.locator('article').first().click()
    await page.getByRole('heading', { name: 'Fixture Cafe', exact: true }).waitFor()
    await checkNavigation()
    assert.deepEqual(errors, [])
    await context.close()
    console.log(item.width, item.language, 'places navigation passed')
  }
} finally {
  await browser.close()
}
