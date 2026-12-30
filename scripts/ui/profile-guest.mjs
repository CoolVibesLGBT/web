import assert from 'node:assert/strict'
import fs from 'node:fs'
import { expect } from '@playwright/test'
import { browser, root, setup, selectProfileTab } from './fixture.mjs'

const cases = [
  { width: 320, language: 'tr', theme: 'light' },
  { width: 390, language: 'en', theme: 'dark', cover: true },
  { width: 820, language: 'ar', theme: 'dark', large: true, long: true, cover: true },
  { width: 1440, language: 'tr', theme: 'light' },
]

try {
  for (const item of cases) {
    const { context, page, user, errors, calls } = await setup(item, { external: true, authenticated: false })
    const tr = JSON.parse(fs.readFileSync(root + '/src/locales/' + item.language + '/common.json', 'utf8'))
    const profile = page.locator('.cv-profile-view')
    const desktop = page.locator('.cv-desktop-navigation')
    const trends = page.locator('.cv-right-sidebar')
    const menu = page.locator('.cv-app-header-actions').getByRole('button', { name: tr.app.sidebar.primary })
    const wizard = page.locator('dialog.cv-auth-dialog[open]')
    const button = (scope, name) => scope.getByRole('button', { name, exact: true })
    const expectAuth = async (open) => {
      await open()
      await expect(wizard.locator('.cv-auth-choice')).toHaveCount(2)
      await page.keyboard.press('Escape')
      await expect(wizard).toHaveCount(0)
      assert.equal(new URL(page.url()).pathname, '/' + user.username)
    }

    await expect(page).toHaveTitle(new RegExp('@' + user.username))
    await expect(profile.locator('h1')).toHaveText(user.displayname)
    await expect(profile.locator('.cv-profile-bio')).toContainText(user.bio[item.language])
    await expect(page.locator('meta[property="og:description"]')).toHaveAttribute('content', /Profile biography/)
    await expect(profile.locator('.cv-profile-metadata')).toContainText(user.location.display)
    await expect(profile.locator('.cv-profile-metadata a')).toHaveAttribute('href', user.website)
    await expect(profile).not.toContainText(tr.profile.privacy_limited_badge)
    await expect(profile).not.toContainText('Private Profile')
    await expect(profile.locator('.cv-profile-details')).toContainText(tr.profile.login_to_view_details)
    await expect(profile.locator('.cv-profile-avatar img')).toHaveClass(/blur-xl/)
    await expect(profile.locator('.cv-profile-statistics-action, [role=switch]')).toHaveCount(0)
    assert.equal(await page.locator('html').getAttribute('dir'), item.language === 'ar' ? 'rtl' : 'ltr')
    const overflow = await page.locator('html, .cv-app-header, .cv-shell-columns, .cv-profile-view, .cv-profile-tabs, .cv-profile-details').evaluateAll(
      nodes => nodes.filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.className)
    )
    assert.deepEqual(overflow, [])

    if (item.width === 1440) {
      await expect(desktop).toBeVisible()
      await expect(trends).toBeVisible()
      await expect(menu).toBeHidden()
      const [left, center, right] = await Promise.all([desktop, profile, trends].map(el => el.boundingBox()))
      assert(left.x + left.width <= center.x && center.x + center.width <= right.x)
      await expect(desktop.locator('[aria-haspopup=menu]')).toHaveCount(0)
      await expect(button(desktop, tr.create_post.title)).toHaveCount(0)
      await expectAuth(() => button(desktop, tr.auth.sign_in).press('Enter'))
      await expectAuth(() => button(desktop, tr.app.nav.messages).click())
      await expectAuth(() => trends.getByText('GuestTrend').click())
    } else {
      await expect(desktop).toBeHidden()
      await expect(trends).toBeHidden()
      await menu.press('Enter')
      const sheet = page.getByRole('dialog', { name: tr.app.sidebar.primary, exact: true })
      await expect(button(sheet, tr.auth.sign_in)).toBeVisible()
      await expect(button(sheet, tr.app.logout)).toHaveCount(0)
      await expectAuth(() => button(sheet, tr.app.nav.messages).click())
      await expect(sheet).toBeHidden()
    }

    await expectAuth(() => button(profile, tr.profile.follow).click())
    await expectAuth(() => button(profile, tr.profile.send_message).click())
    await expectAuth(() => profile.locator('.cv-profile-connection').first().click())
    await expectAuth(() => button(profile, tr.social.request_friend).click())
    await expectAuth(() => selectProfileTab(page, tr.social.photos))
    await expectAuth(() => selectProfileTab(page, tr.profile.likes_tab))
    await expect(profile.getByRole('tab', { selected: true })).toHaveText(tr.profile.profile_tab)
    const signIn = profile.locator('.cv-profile-details button')
    await expectAuth(() => signIn.click())
    await expect(signIn).toBeFocused()

    if (item.width === 1440) {
      user.privacy_level = 'followers_only'
      await page.reload()
      await expect(profile).toContainText(tr.profile.privacy_limited_badge)
      await expect(profile).not.toContainText(user.location.display)
      await expect(profile.locator('.cv-profile-bio, .cv-profile-metadata a, .cv-profile-tabs')).toHaveCount(0)
      await expect(page.locator('meta[property="og:description"]')).not.toHaveAttribute('content', /Profile biography/)
      await expect(profile.locator('.cv-profile-connection').first()).toBeDisabled()
    }
    assert(calls.includes('user.fetch_profile'))
    assert.deepEqual(calls.filter(action => !['system.initial_sync', 'search.trends', 'user.fetch_profile'].includes(action)), [])
    await expect(page.locator('vite-error-overlay')).toHaveCount(0)
    assert.deepEqual(errors, [])
    await context.close()
    console.log('Guest profile passed', item.width, item.language, item.theme)
  }
} finally {
  await browser.close()
}
