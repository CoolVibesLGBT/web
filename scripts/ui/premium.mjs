import assert from 'node:assert/strict'
import fs from 'node:fs'
import { browser, root, setup } from './fixture.mjs'

const cases = [
  { width: 320, language: 'tr', theme: 'light' },
  { width: 390, language: 'en', theme: 'dark' },
  { width: 820, language: 'ar', theme: 'dark', large: true },
  { width: 1440, language: 'tr', theme: 'light' },
]

try {
  for (const item of cases) {
    const { page, context, errors } = await setup(item)
    const locale = JSON.parse(fs.readFileSync(root + '/src/locales/' + item.language + '/common.json'))
    const labels = locale.premium
    const plans = []
    const messages = []
    page.on('console', msg => {
      if (['warning', 'error'].includes(msg.type()) && !/Failed to load resource|WebSocket connection|React Router Future Flag/.test(msg.text())) messages.push(msg.text())
    })
    let available = false
    let active = false
    let reject = true
    await page.addInitScript(() => localStorage.setItem('ff.premium_membership', 'true'))
    await page.route('http://localhost:4001/**', async route => {
      const req = route.request()
      const body = req.postData() || ''
      const field = key => body.match(new RegExp('name="' + key + '"\\r\\n\\r\\n([^\\r]*)'))?.[1]
      if (field('action') === 'user.premium_status') {
        return route.fulfill({ json: { success: true, data: { available, active, manage: active } } })
      }
      if (field('action') !== 'user.premium_link') return route.fallback()
      assert.equal(req.method(), 'POST')
      assert.equal(field('customer'), undefined)
      assert.equal(field('price'), undefined)
      const plan = field('plan')
      plans.push(plan)
      if (reject) return route.fulfill({ status: 503, json: { success: false } })
      const url = plan === 'portal' ? 'https://billing.stripe.com/p/session/cvtest' : 'https://checkout.stripe.com/c/pay/cvtest'
      return route.fulfill({ json: { success: true, data: { url } } })
    })
    await page.route(/^https:\/\/(checkout|billing)\.stripe\.com\//, route => route.fulfill({ contentType: 'text/plain', body: 'local payment fixture' }))
    const main = page.locator('.cv-premium-page main')
    const button = name => main.getByRole('button', { name, exact: true })
    await page.goto('http://localhost:5173/settings')
    const settings = page.locator('.cv-settings-page')
    await settings.getByRole('button', { name: locale.settings.account.delete_button, exact: true }).click()
    const confirmation = page.locator('dialog').filter({ hasText: locale.settings.account.delete_confirm_message })
    await confirmation.waitFor()
    assert.ok(await confirmation.evaluate(el => el.scrollWidth <= el.clientWidth + 1))
    await page.keyboard.press('Escape')
    await confirmation.waitFor({ state: 'hidden' })
    await settings.getByRole('button', { name: labels.badge, exact: true }).click()
    await page.waitForURL('http://localhost:5173/premium')
    await main.getByText(labels.disabled_title, { exact: false }).waitFor()
    assert.ok(await page.title())
    assert.equal(await button(labels.checkout).count(), 0)
    available = true
    await page.locator('.cv-premium-page header').getByRole('button', { name: locale.nearby.refresh }).click()
    const month = main.getByRole('button', { name: labels.monthly })
    await month.waitFor()
    await month.press('Enter')
    assert.equal(await month.getAttribute('aria-pressed'), 'true')
    assert.ok(await main.evaluate(el => el.scrollWidth <= el.clientWidth + 1))
    assert.ok(await main.locator('.cv-list-title,.cv-list-value,.cv-btn').evaluateAll(nodes =>
      nodes.every(n => n.scrollWidth <= n.clientWidth + 1 && n.scrollHeight <= n.clientHeight + 1)), 'no clipped text')
    await button(labels.checkout).click()
    await main.getByRole('alert').waitFor()
    assert.deepEqual(plans, ['monthly'])
    reject = false
    await button(locale.nearby.try_again).click()
    await button(labels.checkout).click()
    await page.waitForURL('https://checkout.stripe.com/c/pay/cvtest')
    await page.goto('http://localhost:5173/premium?checkout=return')
    await main.getByText(labels.pending).waitFor()
    assert.equal(await button(labels.checkout).count(), 0)
    assert.equal(await main.getByText(labels.active_member).count(), 0)
    active = true
    await page.reload()
    await main.getByText(labels.active_member).waitFor()
    assert.equal(await button(labels.checkout).count(), 0)
    assert.equal(await page.locator('vite-error-overlay').count(), 0)
    await button(labels.manage).click()
    await page.waitForURL('https://billing.stripe.com/p/session/cvtest')
    assert.deepEqual(plans, ['monthly', 'monthly', 'portal'])
    assert.deepEqual(errors, [])
    console.log(item.width, item.language, 'Premium passed', [...new Set(messages)].map(m => m.slice(0, 110)))
    await context.close()
  }
} finally {
  await browser.close()
}
