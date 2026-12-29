import assert from 'node:assert/strict';
import fs from 'node:fs';
import { expect } from '@playwright/test';
import { browser, root, setup } from './fixture.mjs';

const body = new FormData();
body.set('action', 'system.initial_sync');
body.set('app_domain', 'coolvibes.gay');
const response = await fetch('http://localhost:4001/api/', { method: 'POST', body });
const payload = await response.json();
const initial = payload.data ?? payload;
const tags = initial.checkin_tag_types;
assert.equal(tags.length, 84, 'The real initial-sync catalog must include all artwork');
assert(tags.every(tag => tag.thumb && tag.icon));
const results = [];
try {
  for (const item of [
    { width: 320, language: 'tr', theme: 'light' },
    { width: 390, language: 'en', theme: 'dark' },
    { width: 820, language: 'ar', theme: 'dark', large: true },
    { width: 1440, language: 'en', theme: 'light' },
  ]) {
    const { context, page, user, errors } = await setup(item);
    await page.setViewportSize({ width: item.width, height: item.width === 320 ? 568 : item.width === 390 ? 844 : 900 });
    let submission;
    await page.route('https://nominatim.openstreetmap.org/search**', route => route.fulfill({
      json: [{ place_id: 1, lat: '40.98', lon: '29.03', display_name: 'Kadıköy, İstanbul, Türkiye' }],
    }));
    const post = {
      id: '11111111-1111-4111-8111-111111111111', public_id: '2113015734824079360',
      author_id: user.id, author: user, post_kind: 'checkin', content: null,
      created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
      children: [], attachments: [], extras: { tags: ['has_place', 'available_now', 'seeking_chat'] },
      engagements: { counts: {}, engagement_details: [] },
    };
    await page.route('http://localhost:4001/**', async route => {
      const request = route.request();
      if (new URL(request.url()).pathname.startsWith('/static/checkin/')) return route.continue();
      const data = request.postData() ?? '';
      const action = new URL(request.url()).searchParams.get('action') ?? data.match(/name="action"\r\n\r\n([^\r]+)/)?.[1];
      if (action === 'system.initial_sync') return route.fulfill({ json: { success: true, data: initial } });
      if (['user.check_in_fetch', 'post.timeline'].includes(action)) return route.fulfill({ json: { success: true, data: { posts: [post], cursor: null } } });
      if (action === 'post.create') {
        submission = data;
        return route.fulfill({ json: { success: true, data: { post } } });
      }
      if (action === 'post.fetch') return route.fulfill({ json: { success: true, data: post } });
      return route.fallback();
    });
    await page.goto('http://localhost:5173/checkin');
    const postArt = page.locator('.cv-checkin-post-tag img');
    await postArt.first().waitFor();
    await page.waitForFunction(() => [...document.querySelectorAll('.cv-checkin-post-tag img')].every(img => img.complete && img.naturalWidth > 0));
    assert.equal(await postArt.count(), 3);
    assert(await postArt.first().evaluate(img => img.currentSrc.includes('/static/checkin/')));
    await page.locator('button.cv-checkin-create').click();
    const dialog = page.locator('.cv-checkin-selector-sheet');
    await dialog.waitFor();
    const options = dialog.locator('.cv-checkin-tag-option');
    await options.first().waitFor();
    assert((await options.count()) < 84, 'Tag choices must be virtualized');
    await page.waitForFunction(() => [...document.querySelectorAll('.cv-checkin-tag-option img')].every(img => img.complete && img.naturalWidth > 0));
    await page.evaluate(() => document.fonts.ready);
    const picker = dialog.locator('.cv-checkin-grid');
    const selected = dialog.locator('.cv-checkin-selected-tags');
    const submit = dialog.locator('.cv-checkin-submit');
    const editor = dialog.locator('.lexical-editor');
    const formatting = dialog.locator('.cv-checkin-formatting');
    const pageCount = Math.ceil(tags.length / await options.count());
    await expect(submit).toBeDisabled();
    await expect(formatting).toBeHidden();
    await expect(dialog.locator('.cv-sheet-header')).toHaveCount(1);
    const before = await picker.boundingBox();
    await dialog.evaluate(el => el.addEventListener('close', () => { el.dataset.closed = '1'; }));
    await options.first().click();
    await expect(options.first()).toHaveAttribute('aria-pressed', 'true');
    await expect(selected.locator('img')).toHaveCount(1);
    assert.deepEqual(await picker.boundingBox(), before, 'A selection must not shift the remaining artwork');
    assert(!await dialog.getAttribute('data-closed'), 'The native dialog stays open between selections');
    const seen = [];
    for (let i = 0; i < pageCount; i++) {
      const indices = await picker.evaluate(grid => {
        const bounds = grid.getBoundingClientRect();
        const all = [...grid.querySelectorAll('button')];
        const boxes = all.map(el => el.getBoundingClientRect());
        return all.map((el, index) => {
          const label = el.querySelector('.cv-checkin-tag-label');
          const portrait = el.querySelector('.cv-checkin-tag-portrait').getBoundingClientRect();
          const rect = boxes[index];
          if (Math.abs(portrait.width - portrait.height) > 1 || rect.width < 44 || rect.height < 44 ||
              rect.left < bounds.left - 1 || rect.right > bounds.right + 1 ||
              label.scrollWidth > label.clientWidth + 1 || label.scrollHeight > label.clientHeight + 1 ||
              boxes.some((other, j) => j !== index && rect.top < other.bottom && rect.bottom > other.top &&
                rect.left < other.right && rect.right > other.left)) throw new Error('Invalid tag geometry: ' + label.textContent);
          return Number(el.dataset.checkinIndex);
        });
      });
      seen.push(...indices);
      if (i + 1 < pageCount) await dialog.locator('.cv-checkin-pages button').last().click();
    }
    assert.deepEqual(seen, tags.map((_, index) => index));
    await options.last().press('Home');
    await expect(options.first()).toHaveAttribute('data-checkin-index', '0');
    await expect(options.first()).toBeFocused();
    await options.first().press('End');
    await expect(options.last()).toHaveAttribute('data-checkin-index', String(tags.length - 1));
    await expect(options.last()).toBeFocused();
    await options.last().press('Home');
    await options.nth(1).click();
    await expect(selected.locator('img')).toHaveCount(2);
    if (item.width <= 390) {
      await selected.locator('button').click();
      await expect(options).toHaveCount(2);
      await options.last().click();
      await selected.locator('button').click();
      await expect(options.nth(1)).toHaveAttribute('aria-pressed', 'false');
      await options.nth(1).click();
    }
    await dialog.locator('.cv-checkin-format').click();
    await expect(formatting).toBeVisible();
    await dialog.locator('.cv-checkin-format').click();
    await editor.fill('Test caption');
    await dialog.locator('.cv-checkin-location').click();
    await expect(page.locator('.cv-checkin-location-sheet')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.cv-checkin-location-sheet')).toHaveCount(0);
    await expect(dialog.locator('.cv-checkin-location')).toBeFocused();
    await expect(editor).toHaveText('Test caption');
    const choose = async () => {
      await dialog.locator('.cv-checkin-location').click();
      const places = page.locator('.cv-checkin-location-sheet');
      await places.getByRole('searchbox').fill('Kadıköy');
      await places.getByRole('button', { name: /Kadıköy/ }).click();
      await expect(places).toHaveCount(0);
      await expect(dialog.locator('.cv-checkin-place')).toContainText('Kadıköy');
      await expect(submit).toBeEnabled();
    };
    await choose();
    await expect(submit).toBeInViewport({ ratio: .99 });
    await expect(editor).toBeInViewport({ ratio: .99 });
    await expect(editor).toHaveText('Test caption');
    assert(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1 &&
      el.querySelector('.cv-checkin-minimap').clientHeight <= 90 &&
      el.querySelector('.cv-checkin-grid').getBoundingClientRect().bottom <= el.querySelector('.lexical-editor').getBoundingClientRect().top));
    await dialog.locator('.cv-checkin-place button').click();
    await expect(submit).toBeDisabled();
    await choose();
    await submit.click();
    await expect(dialog).toBeHidden();
    for (const value of [tags[0].tag, tags[1].tag, 'Test caption', 'Kadıköy', '40.98', '29.03', 'checkin']) {
      assert(submission?.includes(value), 'Missing check-in data: ' + value);
    }
    await page.goto('http://localhost:5173/?tab=flows');
    await page.locator('.cv-checkin-post-tag img').first().waitFor();
    assert.deepEqual(errors, []);
    results.push({ ...item, status: 'passed', checks: ['real AVIF decoding', 'shared feed/post renderer', '84 paged circular tags, no overlap, Home/End navigation', 'selection and selected thumbnail', 'last tag reachable', 'optional formatting, nested Escape preserves the draft, location removal, visible submit action and intercepted post payload'] });
    console.log(item.width, item.language, 'check-in artwork passed');
    await context.close();
  }
  fs.writeFileSync(`${root}/docs/checkin-artwork-checks.json`, JSON.stringify({ method: 'Chromium fixtures using the local check-in catalog and AVIF files. Intercepted location search and post creation. No live account changes.', results }, null, 2) + '\n');
} finally { await browser.close(); }
