import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { expect } from '@playwright/test'
import { browser, root, setup } from './fixture.mjs'

const cases = [
  { width: 320, height: 568, language: 'tr', theme: 'light' },
  { width: 390, height: 844, language: 'en', theme: 'dark' },
  { width: 820, height: 850, language: 'ar', theme: 'dark', large: true },
  { width: 1440, height: 900, language: 'tr', theme: 'light' },
]

try {
  for (const item of cases) {
    const { page, context, user, errors } = await setup(item)
    const { width, height } = item
    await page.setViewportSize({ width, height })
    const labels = JSON.parse(readFileSync(root + '/src/locales/' + item.language + '/common.json'))
    const profiles = Array.from({ length: 48 }, (_, i) => ({
      ...user, public_id: String(1200 + i), username: 'peer' + i, age: 29, is_online: true,
      displayname: i === 0 ? 'VeryLongProfileNameWithoutAnySpaces' : 'Peer ' + i,
      location: i % 2 ? null : { display: 'İstanbul, Türkiye — location with a long name' },
      compatibility: 94, avatar: i === 1 ? null : user.avatar,
      bio: { [item.language]: 'Bio '.repeat(80) },
    }))
    const decisions = []
    let minimum
    let nextPage = false
    await page.route('http://localhost:4001/**', async route => {
      const body = route.request().postData() || ''
      const field = key => body.match(new RegExp('name="' + key + '"\\r\\n\\r\\n([^\\r]*)'))?.[1]
      const action = field('action')
      const reply = data => route.fulfill({ json: { success: true, data } })
      if (action === 'user.fetch.notifications') {
        return reply({ notifications: [{
          id: '04a04059-05f3-432a-8956-76cde301e6e3', type: 'new_match', is_read: true,
          message: 'Match inbox fixture', sender: profiles[1], created_at: new Date().toISOString(),
        }] })
      }
      if (action === 'match.fetch.unseen') {
        minimum = field('min_age')
        return reply({ users: profiles.slice(0, 3) })
      }
      if (action === 'match.fetch.matched') {
        if (field('cursor') === 'more') {
          nextPage = true
          return reply({ users: profiles.slice(24), cursor: null })
        }
        return reply({ users: profiles.slice(0, 24), cursor: 'more' })
      }
      if (action === 'match.create' || action === 'match.delete') {
        const reaction = field('reaction') || 'remove'
        const id = field('public_id')
        decisions.push([id, reaction])
        return reply({ target_user: id, matched: reaction === 'like' })
      }
      return route.fallback()
    })

    await page.goto('http://localhost:5173/match')
    const screen = page.locator('main .cv-match-page')
    const deck = screen.locator('.cv-match-current')
    await expect(deck).toHaveCount(1)
    assert.equal(new URL(page.url()).pathname, '/match')
    assert(await page.title())
    const actions = screen.locator('.cv-match-actions > button')
    await expect(actions).toHaveCount(3)
    for (const action of await actions.all()) {
      const r = await action.boundingBox()
      assert(r.width >= 44 && r.height >= 44 && r.y + r.height <= height + 1, 'Deck controls fit before scrolling')
    }
    await screen.getByRole('button', { name: labels.matching.filters }).click()
    const dialog = page.locator('dialog[open]').last()
    await dialog.locator('[name=min_age]').fill('25')
    await dialog.getByRole('button', { name: labels.classifieds.apply }).click()
    await expect(deck).toBeVisible()
    assert.equal(minimum, '25')
    await screen.getByRole('button', { name: labels.discovery.dislike, exact: true }).click()
    await expect(deck.locator('.cv-person-initial')).toBeVisible()
    await screen.getByRole('button', { name: labels.discovery.like, exact: true }).click()
    await expect(dialog).toContainText(labels.match.its_a_match)
    await page.keyboard.press('Escape')
    await screen.getByRole('tab', { selected: true }).press(item.language === 'ar' ? 'ArrowLeft' : 'ArrowRight')
    const grid = screen.locator('.cv-match-grid')
    await expect(grid.locator('article').first()).toBeVisible()
    assert.equal(new URL(page.url()).searchParams.get('tab'), 'matches')
    const first = grid.locator('article').first()
    const buttons = first.locator('.cv-person-actions button')
    const bounds = await buttons.evaluateAll(items => items.map(el => el.getBoundingClientRect().toJSON()))
    assert.equal(bounds.length, 2)
    assert.equal(bounds[0].top, bounds[1].top, 'Chat and unmatch stay side by side')
    assert(bounds.every(r => r.width >= 44 && r.height >= 44))
    const unmatch = buttons.last()
    await unmatch.click()
    await dialog.getByRole('button', { name: labels.app.cancel, exact: true }).click()
    assert.deepEqual(decisions, [['1200', 'dislike'], ['1201', 'like']])
    await unmatch.click()
    await dialog.getByRole('button', { name: labels.matching.unmatch, exact: true }).click()
    await expect(first.locator('.cv-person-name')).toContainText('Peer 1')
    assert.deepEqual(decisions.at(-1), ['1200', 'remove'])
    const top = await screen.locator('.cv-match-nav').boundingBox()
    await screen.evaluate(el => { el.scrollTop = el.scrollHeight })
    await expect.poll(() => nextPage).toBe(true)
    assert.equal((await screen.locator('.cv-match-nav').boundingBox()).y, top.y)
    assert(await screen.evaluate(el => el.scrollWidth <= el.clientWidth + 1 && el.scrollTop > 0))
    assert(await grid.locator('article').count() < 47, 'History is virtualized')
    if (width === 390) {
      await page.goto('http://localhost:5173/notifications')
      await page.getByText('Match inbox fixture', { exact: true }).click()
      await expect(page).toHaveURL('http://localhost:5173/match?tab=matches')
      await expect(grid.locator('article').first()).toBeVisible()
      await page.reload()
      await expect(screen.getByRole('tab', { selected: true })).toHaveText(labels.match.my_matches)
      await expect(grid.locator('article').first()).toBeVisible()
    }
    assert.equal(await page.locator('vite-error-overlay').count(), 0)
    assert.deepEqual(errors, [])
    console.log(width, item.language, await page.title(), 'match controls, filters, decisions, keyboard, grid and pagination passed')
    await context.close()
  }
} finally {
  await browser.close()
}
