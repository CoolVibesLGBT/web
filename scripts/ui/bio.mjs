import assert from 'node:assert/strict';
import fs from 'node:fs';
import { expect } from '@playwright/test';
import { browser, root, setup } from './fixture.mjs';

try {
  for (const item of [
    { width: 320, height: 568, language: 'tr', theme: 'light' },
    { width: 390, height: 844, language: 'en', theme: 'dark', touch: true },
    { width: 820, language: 'ar', theme: 'dark', large: true },
    { width: 1440, language: 'en', theme: 'light' },
  ]) {
    const { context, page, user, errors } = await setup(item);
    if (item.height) await page.setViewportSize({ width: item.width, height: item.height });
    const { editor: label, profile } = JSON.parse(fs.readFileSync(`${root}/src/locales/${item.language}/common.json`));
    let saved;
    await page.route('http://localhost:4001/**', route => {
      const request = route.request(), body = request.postData() ?? '';
      const action = new URL(request.url()).searchParams.get('action') ?? body.match(/name="action"\r\n\r\n([^\r]+)/)?.[1];
      if (action !== 'user.update_profile') return route.fallback();
      saved = body.match(/name="bio"\r\n\r\n([\s\S]*?)\r\n--/)?.[1];
      user.bio[item.language] = saved;
      return route.fulfill({ json: { success: true, data: { user } } });
    });
    await page.goto('http://localhost:5173/profile?edit=1');
    const bio = page.locator('.cv-bio-editor');
    const editor = bio.locator('.lexical-editor');
    const tool = id => bio.locator(`[data-tool="${id}"]`);
    const menu = page.locator('.cv-article-menu:popover-open');
    const choose = async (id, name) => {
      await tool(id).click();
      await menu.locator('button', { hasText: name }).or(menu.getByLabel(name, { exact: true })).first().click();
      await expect(menu).toHaveCount(0);
    };
    await editor.waitFor({ timeout: 20000 });
    await expect(editor).toContainText('Profile biography');
    if (item.touch) await expect(editor).not.toBeFocused();
    await editor.click();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.press('Backspace');
    await expect(bio.locator('.editor-placeholder')).toBeVisible();
    await page.keyboard.type('Bio');
    await choose('block', `${label.heading} 2`);
    await expect(editor.locator('h2')).toHaveText('Bio');
    await choose('block', label.code);
    await expect(editor.locator('code')).toHaveText('Bio');
    await choose('list', label.checklist);
    await expect(editor.getByRole('checkbox')).toHaveCount(1);
    await tool('bold').click();
    await page.keyboard.type(' bold');
    await expect(editor.locator('strong')).toHaveText(' bold');
    for (let i = 0; i < 4; i++) await page.keyboard.press('Shift+ArrowLeft');
    await choose('more', label.uppercase);
    await choose('more', label.larger);
    await tool('spoiler').click();
    await expect(tool('spoiler')).toHaveAttribute('aria-pressed', 'true');
    await expect(editor.getByRole('checkbox')).toHaveText('Bio bold');
    assert(await bio.evaluate(el => el.scrollWidth <= el.clientWidth + 1 &&
      [...el.querySelectorAll('.cv-bio-toolbar button')].every(button => button.offsetWidth >= 44 && button.offsetHeight >= 44) &&
      el.querySelector('.lexical-editor').getBoundingClientRect().bottom <= el.querySelector('.cv-bio-toolbar').getBoundingClientRect().top + 1));
    await page.getByRole('button', { name: profile.save, exact: true }).click();
    await expect(bio).toHaveCount(0);
    assert.match(saved, /background-color: currentcolor/);
    assert.match(saved, /font-size: 18px/);
    assert.match(saved, /text-transform: uppercase/);
    await page.reload();
    const preview = page.locator('.cv-profile-bio .lexical-editor');
    await preview.waitFor({ timeout: 20000 });
    await expect(preview.getByRole('checkbox')).toHaveText('Bio bold');
    await expect(page.locator('meta[property="og:description"]')).not.toHaveAttribute('content', /bold/i);
    const hidden = preview.getByRole('button', { name: label.spoiler });
    await expect(hidden).toHaveCSS('color', 'rgba(0, 0, 0, 0)');
    if (item.touch) await hidden.tap();
    else await hidden.press('Space');
    const revealed = preview.locator('strong[data-article-revealed]');
    await expect(revealed).toHaveCSS('text-transform', 'uppercase');
    await expect(revealed).toHaveCSS('font-size', '18px');
    await expect(revealed).not.toHaveCSS('color', 'rgba(0, 0, 0, 0)');
    await page.goto('http://localhost:5173/profile?edit=1');
    await editor.waitFor({ timeout: 20000 });
    await expect(editor.locator('strong.uppercase')).toHaveText('bold');
    await expect(editor.locator('[data-article-reveal]')).toHaveCount(0);
    assert.deepEqual(errors, []);
    console.log(item.width, item.language, 'biography editor passed');
    await context.close();
  }
} finally { await browser.close(); }
