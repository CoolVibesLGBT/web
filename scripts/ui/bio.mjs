import assert from 'node:assert/strict';
import fs from 'node:fs';
import { expect } from '@playwright/test';
import { browser, root, setup } from './fixture.mjs';

try {
  await Promise.all([
    { width: 320, language: 'tr', theme: 'light' },
    { width: 820, language: 'ar', theme: 'dark', large: true },
    { width: 1440, language: 'en', theme: 'light' },
  ].map(async item => {
    const { context, page, errors } = await setup(item);
    const label = JSON.parse(fs.readFileSync(`${root}/src/locales/${item.language}/common.json`)).editor;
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
    // The form receives HTML after every change; the draft must survive that round trip.
    await page.waitForTimeout(1200);
    await expect(editor.getByRole('checkbox')).toHaveText('Bio bold');
    assert(await bio.evaluate(el => el.scrollWidth <= el.clientWidth + 1 &&
      [...el.querySelectorAll('.cv-bio-toolbar button')].every(button => button.offsetWidth >= 44 && button.offsetHeight >= 44) &&
      el.querySelector('.lexical-editor').getBoundingClientRect().bottom <= el.querySelector('.cv-bio-toolbar').getBoundingClientRect().top + 1));
    assert.deepEqual(errors, []);
    console.log(item.width, item.language, 'biography editor passed');
    await context.close();
  }));
} finally { await browser.close(); }
