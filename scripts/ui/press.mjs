// Press feedback must stay inside the visible round shape. Also checks the product version.
import assert from 'node:assert/strict';
import { expect } from '@playwright/test';
import { browser, setup } from './fixture.mjs';

const tag = (name, index) => ({ tag: name, name: { en: name, tr: name }, icon: null, thumb: null, is_visible: true, id: index });
try {
  await Promise.all([{ width: 390, language: 'tr', theme: 'light' }, { width: 1440, language: 'en', theme: 'dark' }].map(async item => {
    const { context, page, errors } = await setup(item);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.route('http://localhost:4001/**', route => {
      const request = route.request();
      if (!`${request.url()}${request.postData() ?? ''}`.includes('system.initial_sync')) return route.fallback();
      return route.fulfill({ json: { success: true, data: { checkin_tag_types: ['coffee_date', 'walking', 'gaming'].map(tag), languages: {}, countries: {}, event_kinds: [], report_kinds: [], status: 'online' } } });
    });
    await page.goto('http://localhost:5173/checkin');
    await page.locator('.cv-checkin-prompt').waitFor();
    await page.waitForTimeout(500);
    const version = page.locator(item.width < 1280 ? 'dialog[open] .cv-app-version' : '.cv-right-sidebar .cv-app-version');
    if (item.width < 1280) await page.locator('.cv-app-tab').last().click();
    await expect(version).toBeVisible();
    await version.scrollIntoViewIfNeeded();
    await expect(version).toBeInViewport();
    await expect(version).toHaveText(/v\d+\.\d+\.\d+/);
    if (item.width < 1280) await page.keyboard.press('Escape');
    await page.locator('.cv-checkin-prompt').click();
    const press = async (control, surface) => {
      await control.waitFor();
      await page.waitForTimeout(500);
      await control.hover();
      await page.mouse.down();
      const layer = control.locator('.cv-ripple').first();
      await layer.waitFor({ state: 'attached' });
      await page.waitForTimeout(220);
      const state = await control.evaluate((el, selector) => {
        const visible = selector ? el.querySelector(selector) : el, ripple = el.querySelector('.cv-ripple');
        const radius = parseFloat(getComputedStyle(ripple).borderRadius);
        return { inside: ripple.parentElement === visible, round: getComputedStyle(ripple).borderRadius.endsWith('%') || radius >= Math.min(visible.offsetWidth, visible.offsetHeight) / 2 - 1,
          background: getComputedStyle(el).backgroundColor, artwork: getComputedStyle(el.querySelector('.cv-checkin-artwork') ?? el).transform };
      }, surface);
      await page.mouse.up();
      assert(state.inside && state.round, `Press feedback leaves the round shape: ${JSON.stringify(state)}`);
      return state;
    };
    const option = page.locator('.cv-checkin-tag-option').first();
    const pressed = await press(option, '.cv-checkin-tag-portrait');
    assert.equal(pressed.background, 'rgba(0, 0, 0, 0)', 'The square touch target stays transparent');
    assert.notEqual(pressed.artwork, 'none', 'The artwork responds to a press');
    await expect(option).toHaveAttribute('aria-pressed', 'true');
    await press(page.locator('.cv-checkin-selection button').first(), '[data-ripple-surface]');
    await page.goto('http://localhost:5173/?compose=post');
    await press(page.locator('[data-tool="format"]'), '.cv-article-tool-surface');
    assert.deepEqual(errors, []);
    console.log(item.width, item.language, 'press feedback and version passed');
    await context.close();
  }));
} finally { await browser.close(); }
