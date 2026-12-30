import assert from 'node:assert/strict'
import { expect } from '@playwright/test'
import { browser, setup } from './fixture.mjs'

const local = 'http://localhost:5173'
try {
  const { context, page, errors, calls } = await setup(
    { width: 1440, language: 'en', theme: 'light' },
    { authenticated: false, external: true },
  )
  const paths = new Set()
  page.on('request', request => paths.add(new URL(request.url()).pathname))
  await page.goto(local + '/lang/tr')
  const picker = page.locator('.cv-public-language')
  await expect(picker).toHaveText('TR')
  await expect(page.locator('main h1').first()).toBeVisible()
  await page.evaluate(() => new Promise(resolve => requestIdleCallback(() => resolve())))
  const languages = () => new Set([...paths]
    .map(path => path.match(/^\/src\/locales\/([^/]+)\//)?.[1])
    .filter(Boolean))
  assert.deepEqual(languages(), new Set(['en', 'tr']))
  assert.ok(![...paths].some(path => /\/(Messages|Notifications|Live|Profile)Screen\.tsx$/.test(path)))
  await picker.press('Enter')
  await page.locator('dialog[open] .cv-language-list').getByText('العربية', { exact: true }).click()
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
  await expect(picker).toHaveText('AR')
  await expect(page).toHaveURL(local + '/lang/ar-sa')
  assert.deepEqual(languages(), new Set(['en', 'tr', 'ar']))

  await page.setViewportSize({ width: 390, height: 844 })
  calls.length = 0
  await page.goto(local + '/places')
  await expect(page.locator('main input[type=search]')).toBeVisible()
  assert.ok(!calls.includes('search.trends'))
  assert.ok(![...paths].some(path => path.endsWith('/GameMap.tsx')))
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(page.locator('.cv-right-sidebar')).toBeVisible()
  await expect.poll(() => calls.includes('search.trends')).toBe(true)

  // The entry preloader must never grant access to a protected route.
  await page.goto(local + '/messages')
  await expect(page).toHaveURL(local + '/')
  await expect(picker).toBeVisible()
  assert.ok(![...paths].some(path => path.endsWith('/MessagesScreen.tsx')))
  assert.ok(!calls.includes('chat.fetch_chats'))
  await page.locator('.cv-public-login').click()
  await expect(page.locator('.cv-auth-choice')).toHaveCount(2)
  assert.deepEqual(errors, [])
  await context.close()
  console.log('Landing languages, idle requests, responsive sidebar and guest redirect passed')
} finally {
  await browser.close()
}
