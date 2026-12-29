import assert from 'node:assert/strict';
import fs from 'node:fs';
import { expect } from '@playwright/test';
import { browser, root, setup } from './fixture.mjs';

const documentEnd = process.platform === 'darwin' ? 'Meta+ArrowDown' : 'Control+End';
const results = [];
try {
  await Promise.all([
    { width: 320, language: 'tr', theme: 'light' },
    { width: 390, language: 'en', theme: 'dark' },
    { width: 820, language: 'ar', theme: 'dark', large: true },
    { width: 1440, language: 'en', theme: 'light' },
  ].map(async item => {
    const { context, page, user, errors } = await setup(item);
    const strings = JSON.parse(fs.readFileSync(`${root}/src/locales/${item.language}/common.json`));
    const label = strings.editor;
    let submission;
    await page.route('http://localhost:4001/**', route => {
      const data = route.request().postData() ?? '';
      if (!/name="action"\r\n\r\npost\.create/.test(data) && !route.request().url().includes('post.create')) return route.fallback();
      submission = data;
      const now = new Date().toISOString();
      return route.fulfill({ json: { success: true, data: { post: { id: '11111111-1111-4111-8111-111111111111', public_id: '2113015734824079360',
        author_id: user.id, author: user, content: data.match(/name="content"\r\n\r\n([^\r]+)/)?.[1] ?? null, created_at: now, updated_at: now, children: [], attachments: [], engagements: { counts: {}, engagement_details: [] } } } } });
    });
    await page.goto('http://localhost:5173/?compose=post');
    const dialog = page.locator('.cv-composer-dialog');
    const editor = dialog.locator('.lexical-editor');
    const tool = id => dialog.locator(`[data-tool="${id}"]`);
    const menu = page.locator('.cv-article-menu:popover-open');
    const send = dialog.getByRole('button', { name: strings.create_post.submit, exact: true });
    const choose = async (id, name) => {
      await tool(id).click();
      await menu.waitFor();
      const box = await menu.boundingBox();
      assert(box.x >= 0 && box.x + box.width <= item.width + 1 && box.y >= 0, 'menu fits the viewport');
      await menu.locator('button', { hasText: name }).or(menu.getByLabel(name, { exact: true })).first().click();
      await expect(menu).toHaveCount(0);
    };
    await tool('block').waitFor();
    await page.waitForTimeout(400);
    await expect(send).toBeDisabled();
    const layout = async () => {
      const geometry = await dialog.evaluate(el => {
        const box = selector => el.querySelector(selector).getBoundingClientRect().toJSON();
        return { root: el.getBoundingClientRect().toJSON(), header: box('.cv-article-header'), body: box('.cv-composer-scroll'), bar: box('.cv-article-bar'),
          overflow: el.scrollWidth - el.clientWidth, viewport: innerHeight,
          small: [...el.querySelectorAll('.cv-article-header button, .cv-article-bar button')].filter(button => button.offsetWidth < 44 || button.offsetHeight < 44).length };
      });
      assert(geometry.header.bottom <= geometry.body.top + 1 && geometry.body.bottom <= geometry.bar.top + 1, 'header, document and bar never overlap');
      assert(geometry.root.top >= -1 && geometry.bar.bottom <= geometry.viewport + 1, 'the tool bar stays on screen');
      assert(geometry.overflow <= 1, 'no horizontal overflow');
      assert.equal(geometry.small, 0, 'touch targets are at least 44px');
      return geometry;
    };
    const geometry = await layout();
    await editor.click();
    await page.keyboard.type('Heading');
    await choose('block', `${label.heading} 1`);
    await expect(editor.locator('h1')).toHaveText('Heading');
    await expect(editor).toBeFocused();
    await page.keyboard.press('Enter');
    await page.keyboard.type('Bold words');
    for (let i = 0; i < 'Bold words'.length; i++) await page.keyboard.press('Shift+ArrowLeft');
    await tool('bold').waitFor();
    await expect(tool('attach')).toHaveCount(0);
    await tool('bold').click();
    await expect(tool('bold')).toHaveAttribute('aria-pressed', 'true');
    await expect(editor.locator('strong')).toHaveText('Bold words');
    await tool('spoiler').click();
    await expect(tool('spoiler')).toHaveAttribute('aria-pressed', 'true');
    await tool('spoiler').click();
    await expect(tool('spoiler')).toHaveAttribute('aria-pressed', 'false');
    await tool('link').click();
    const link = page.locator('.cv-article-link');
    await link.locator('input').fill('javascript:alert(1)');
    await link.locator('button[type="submit"]').click();
    await expect(link.getByRole('alert')).toHaveText(label.invalid_link);
    await link.locator('input').fill('https://example.invalid/');
    await link.locator('button[type="submit"]').click();
    await expect(link).toHaveCount(0);
    await expect(editor.locator('a')).toHaveAttribute('href', 'https://example.invalid/');
    await choose('more', label.align_center);
    await expect(editor.locator('p').first()).toHaveCSS('text-align', 'center');
    await expect(editor).toBeFocused();
    await page.keyboard.press('ArrowRight');
    // Lexical reads the caret from an asynchronous selectionchange event.
    await page.waitForTimeout(100);
    await page.keyboard.press('Enter');
    await tool('attach').waitFor();
    await page.keyboard.type(item.language === 'ar' ? 'مهمة' : 'Task');
    await choose('list', label.checklist);
    const task = editor.getByRole('checkbox');
    await expect(task).toHaveAttribute('aria-checked', 'false');
    const taskBox = await task.boundingBox();
    await task.click({ position: { x: item.language === 'ar' ? taskBox.width - 8 : 8, y: 12 } });
    await expect(task).toHaveAttribute('aria-checked', 'true');
    await editor.press(documentEnd);
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    const size = (rows, columns) => menu.locator(`[data-rows="${rows}"][data-columns="${columns}"]`);
    const picked = menu.locator('[data-picked]');
    await tool('table').click();
    await expect(picked).toHaveCount(9);
    await expect(size(3, 3)).toBeFocused();
    const picker = await menu.evaluate(el => {
      const box = el.getBoundingClientRect(), cells = [...el.querySelectorAll('.cv-article-table-size button')];
      return { inside: box.left >= 0 && box.right <= innerWidth + 1 && box.top >= 0, overflow: el.scrollHeight - el.clientHeight,
        small: cells.filter(cell => cell.getBoundingClientRect().width < 43.9 || cell.offsetHeight < 44).length };
    });
    assert(picker.inside && picker.overflow <= 1 && picker.small === 0, `table sizes fit with 44px targets: ${JSON.stringify(picker)}`);
    await page.keyboard.press('ArrowRight');
    await expect(picked).toHaveCount(12);
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    await expect(editor.locator('table')).toHaveCount(0);
    await tool('table').click();
    await size(2, 4).hover();
    await expect(picked).toHaveCount(8);
    await expect(menu.locator('p')).toHaveText('2 × 4');
    if (item.width === 390) {
      // A finger dragged from one cell to another selects where it is lifted.
      const [from, to] = [await size(1, 1).boundingBox(), await size(2, 2).boundingBox()];
      const touch = await context.newCDPSession(page);
      const at = box => [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }];
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(from) });
      await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(to) });
      await expect(picked).toHaveCount(4);
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else await size(2, 2).click();
    await expect(menu).toHaveCount(0);
    await expect(editor.locator('th')).toHaveCount(2);
    await expect(editor.locator('td')).toHaveCount(2);
    await page.keyboard.type('Cell');
    await expect(editor.locator('th').first()).toHaveText('Cell');
    await expect(tool('block')).toHaveCount(0);
    await tool('table').click();
    const edit = name => menu.getByRole('menuitem', { name, exact: true }).click();
    await edit(label.row_below);
    await edit(label.row_below);
    await expect(editor.locator('tr')).toHaveCount(4);
    await edit(label.column_after);
    await expect(editor.locator('tr').first().locator('th')).toHaveCount(3);
    // The caret follows the new column, so this one lands between the two.
    await edit(label.column_before);
    await expect(editor.locator('tr').first().locator('th')).toHaveText(['Cell', '', '', '']);
    await edit(label.header_row);
    await expect(editor.locator('th')).toHaveCount(0);
    await edit(label.header_row);
    await expect(editor.locator('th')).toHaveCount(4);
    await edit(label.row_above);
    await expect(editor.locator('tr')).toHaveCount(5);
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    const tableCells = await editor.locator('td, th').count();
    assert.equal(tableCells, 20);
    await choose('table', label.delete_table);
    await expect(editor.locator('table')).toHaveCount(0);
    await dialog.getByRole('button', { name: label.undo, exact: true }).click();
    await expect(editor.locator('td, th')).toHaveCount(tableCells);
    await dialog.getByRole('button', { name: label.redo, exact: true }).click();
    await expect(editor.locator('table')).toHaveCount(0);
    await tool('format').click();
    await expect(tool('underline')).toBeAttached();
    await tool('format').click();
    await tool('attach').click();
    await expect(menu.getByRole('menuitem')).not.toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    await expect(dialog).toBeVisible();
    await editor.press(documentEnd);
    for (let line = 0; line < 30; line++) await page.keyboard.press('Enter');
    await page.keyboard.type('End');
    await layout();
    await expect(editor.getByText('End', { exact: true })).toBeInViewport();
    await send.click();
    await expect(dialog).toHaveCount(0);
    for (const value of ['"type":"heading"', '"tag":"h1"', '"listType":"check"', '"checked":true', '"type":"link"']) {
      assert(submission?.includes(value), 'Missing document data: ' + value);
    }
    await page.locator('.cv-feed-post .lexical-editor li[role="checkbox"]').first().waitFor();
    assert.deepEqual(errors, []);
    results.push({ ...item, status: 'passed', geometry: { root: geometry.root, bar: geometry.bar }, checks: ['header, scrolling document and fixed bar', 'headings, text formats, spoiler, validated link, alignment', 'checklist toggle, table size picker, insert/edit/delete, undo and redo', 'menus fit, Escape keeps the draft', 'intercepted Lexical JSON and shared feed renderer'] });
    console.log(item.width, item.language, 'article editor passed');
    await context.close();
  }));
  results.sort((a, b) => a.width - b.width);
  fs.writeFileSync(`${root}/docs/article-editor-checks.json`, JSON.stringify({ method: 'Chromium DOM fixtures with an intercepted post API. No screenshots or live posts.', results }, null, 2) + '\n');
} finally { await browser.close(); }
