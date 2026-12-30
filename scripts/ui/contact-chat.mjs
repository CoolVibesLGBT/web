import assert from 'node:assert/strict'
import { browser, setup } from './fixture.mjs'

const local = 'http://localhost:5173'
const ids = {
  support: '2116917942024146944',
  moderator: '2116917941306920960',
  core: '2116917944880467968',
}
const chatId = '44444444-4444-4444-8444-444444444444'
const cases = [
  { path: '/contact-us?source=fixture#help', width: 390, language: 'tr', theme: 'dark', account: 'support', guest: 'login' },
  { path: '/privacy-policy', width: 390, language: 'en', theme: 'light', account: 'support', guest: 'register' },
  { path: '/team', width: 1440, language: 'en', theme: 'light', account: 'core' },
  { path: '/support', width: 820, language: 'ar', theme: 'dark', large: true, account: 'moderator' },
  { path: '/impressum', width: 320, language: 'de', theme: 'light', account: 'support' },
  { path: '/settings', width: 390, language: 'en', theme: 'light', account: 'support' },
]
try {
  for (const item of cases) {
    const { page, context, user, errors, sent } = await setup(item, { authenticated: !item.guest, external: !!item.guest })
    const lookedUp = []
    const created = []
    let mismatch = item.path === '/team'
    let denied = item.path === '/impressum'
    await page.route('http://localhost:4001/**', async route => {
      const request = route.request()
      const data = request.postData() || ''
      const field = name => data.split('name="' + name + '"\r\n\r\n')[1]?.split('\r\n')[0]
      const action = new URL(request.url()).searchParams.get('action') ?? field('action')
      const ok = data => route.fulfill({ json: { success: true, data } })
      if (action === 'system.initial_sync' && item.guest === 'register') {
        return ok({ status: 'online', registration_captcha: { enabled: false } })
      }
      if (item.guest && action === 'auth.' + item.guest) return ok({ token: 'contact-chat-fixture', user })
      if (action === 'user.fetch_profile') {
        const username = field('nickname')
        lookedUp.push(username)
        const id = mismatch ? '123' : ids[username]
        return ok({ user: { username, id, public_id: id } })
      }
      if (action === 'chat.create') {
        created.push([field('type'), field('participant_ids[]')])
        if (denied) return route.fulfill({ status: 403, json: { success: false } })
        return ok({ chat: { id: chatId, type: 'private' } })
      }
      if (action === 'chat.fetch_chats') return ok({ chats: [] })
      if (action === 'chat.fetch_messages') return ok({ messages: [] })
      return route.fallback()
    })
    await page.goto(local + item.path)
    const button = item.path === '/settings'
      ? page.getByRole('button', { name: /Data Request/ }).first()
      : page.locator('button.cv-legal-message').filter({ hasText: '@' + item.account }).first()
    await button.waitFor()
    assert.equal(lookedUp.length, 0)
    await button.click()
    if (item.guest) {
      const choices = page.locator('.cv-auth-choice')
      await choices.first().waitFor()
      assert.equal(await choices.count(), 2)
      await page.keyboard.press('Escape')
      await choices.first().waitFor({ state: 'hidden' })
      assert.equal(lookedUp.length, 0)
      await button.click()
      await (item.guest === 'register' ? choices.last() : choices.first()).click()
      await page.locator('.cv-auth-submit').click()
      await page.locator('input[autocomplete=username]').fill('testmember')
      if (item.guest === 'register') {
        for (const input of await page.locator('input[autocomplete=new-password]').all()) await input.fill('FixturePassword123!')
        await page.locator('.cv-auth-fields input[type=checkbox]').check()
      } else {
        await page.locator('input[autocomplete=current-password]').fill('FixturePassword123!')
      }
      await page.locator('.cv-auth-submit').click()
    }
    if (mismatch || denied) {
      await page.locator('.cv-legal [role=alert]').first().waitFor()
      assert.equal(new URL(page.url()).pathname, item.path)
      assert.equal(created.length, mismatch ? 0 : 1)
      mismatch = denied = false
      await button.click()
    }
    await page.waitForURL(local + '/messages', { timeout: 12000 })
    await page.locator('.cv-chat-composer').waitFor()
    assert.equal(await page.locator('.cv-chat-peer strong').innerText(), item.account)
    assert.deepEqual(lookedUp, Array(['/team', '/impressum'].includes(item.path) ? 2 : 1).fill(item.account))
    assert.equal(created.length, item.path === '/impressum' ? 2 : 1)
    for (const call of created) assert.deepEqual(call, ['private', ids[item.account]])
    assert.deepEqual(sent, [])
    assert.deepEqual(errors, [])
    console.log('Private conversation opened', item.path, item.account)
    await context.close()
  }
} finally {
  await browser.close()
}
