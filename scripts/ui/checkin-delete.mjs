import assert from 'node:assert/strict'
import { expect } from '@playwright/test'
import { browser, setup } from './fixture.mjs'

try {
  for (const item of [
    { width: 390, language: 'tr', theme: 'dark' },
    { width: 1440, language: 'en', theme: 'light' },
  ]) {
    const { context, page, user, errors } = await setup(item)
    const posts = ['2113015734824079360', '2113015734824079361'].map((public_id, i) => ({
      id: '11111111-1111-4111-8111-11111111111' + i, public_id, author_id: user.id, author: user,
      post_kind: 'checkin', content: { [item.language]: 'Check-in ' + i }, created_at: new Date().toISOString(),
      children: [], attachments: [], engagements: { counts: {}, engagement_details: [] },
    }))
    const deletes = []
    let fetches = 0
    await page.addInitScript(() => {
      window.addEventListener('cv:checkin-controls-state', event => {
        window.lastCheckInCount = event.detail?.resultCount
      })
    })
    await page.route('http://localhost:4001/**', route => {
      const request = route.request()
      const data = request.postData() ?? ''
      const action = new URL(request.url()).searchParams.get('action') ?? data.match(/name="action"\r\n\r\n([^\r]+)/)?.[1]
      if (action === 'user.check_in_fetch') {
        fetches++
        // A stale response must not restore a successfully deleted card.
        return route.fulfill({ json: { success: true, data: { posts, cursor: null } } })
      }
      if (action !== 'post.delete') return route.fallback()
      deletes.push(data.match(/name="post_id"\r\n\r\n([^\r]+)/)?.[1])
      return route.fulfill({ json: { success: deletes.length > 1, data: {} } })
    })
    await page.goto('http://localhost:5173/checkin')
    const card = index => page.locator('[data-post-id="' + posts[index].public_id + '"]')
    const confirm = page.getByRole('button', { name: 'Delete', exact: true })
    const remove = async index => {
      await card(index).getByLabel('More options').click()
      await card(index).getByRole('button', { name: 'Delete Post' }).click()
      await confirm.click()
    }
    const count = () => page.evaluate(() => window.lastCheckInCount)
    await expect.poll(count, { timeout: 15000 }).toBe(2)
    const originalFetches = fetches
    await remove(0)
    await expect(page.getByText(/Failed to delete post/)).toBeVisible()
    await expect(card(0)).toBeAttached()
    await confirm.click()
    await expect(card(0)).toHaveCount(0)
    await expect(card(1)).toBeVisible()
    await expect.poll(count).toBe(1)
    assert.equal(fetches, originalFetches)
    await page.locator('.cv-checkin-nav > button:not(.cv-checkin-create)').click()
    await expect.poll(() => fetches).toBe(originalFetches + 1)
    await expect(card(1)).toBeVisible()
    await expect(card(0)).toHaveCount(0)
    await remove(1)
    await expect(page.locator('[data-screen="/checkin"] .cv-animated-empty')).toBeVisible()
    await expect.poll(count).toBe(0)
    assert.deepEqual(deletes, [posts[0].public_id, posts[0].public_id, posts[1].public_id])
    assert.deepEqual(errors, [])
    await context.close()
    console.log(item.width, item.language, 'check-in deletion passed')
  }
} finally {
  await browser.close()
}
