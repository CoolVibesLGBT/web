import assert from 'node:assert/strict';
import fs from 'node:fs';
import { browser, root, setup } from './fixture.mjs';

const cases = [
  { width: 320, language: 'tr', theme: 'light', touch: true },
  { width: 390, language: 'en', theme: 'dark' },
  { width: 820, language: 'ar', theme: 'dark', large: true },
  { width: 1440, language: 'tr', theme: 'light' },
];
const origin = 'https://gateway.example';
const address = '0x1234567890123456789012345678901234567890';
const deposits = { origin, currency: 'USD', units: 10, asset: 'USDT', asset_units: 10, chain_id: 1, token: '0xabcdefabcdefabcdefabcdefabcdefabcdefabcd' };

try {
  for (const item of cases) {
    const { context, page, errors } = await setup(item);
    const { wallet } = JSON.parse(fs.readFileSync(root + '/src/locales/' + item.language + '/common.json'));
    let balance = '2.5';
    let transactions = [];
    const keys = [];
    let reads = 0;
    let signal;
    // Socket.IO polling transport. The event deliberately includes an invalid
    // balance. Only the authenticated HTTP response may be rendered.
    if (item.width === 390) {
      let joined = false;
      await page.route('http://localhost:4002/socket.io/**', async route => {
        const req = route.request();
        let body = 'ok';
        if (req.method() === 'GET') {
          if (!new URL(req.url()).searchParams.has('sid')) {
            body = '0' + JSON.stringify({ sid: 'fixture', upgrades: [], pingInterval: 60000, pingTimeout: 60000, maxPayload: 100000 });
          } else if (!joined) {
            joined = true;
            body = '40{"sid":"test"}\x1e42["auth:ack",{"success":true}]';
          } else {
            body = await new Promise(resolve => { signal = resolve; });
          }
        }
        await route.fulfill({ body, contentType: 'text/plain', headers: { 'Access-Control-Allow-Origin': 'http://localhost:5173', 'Access-Control-Allow-Credentials': 'true' } });
      });
    }
    await page.route('http://localhost:4001/**', async route => {
      const req = route.request();
      const body = req.postData() || '';
      const field = name => body.match(new RegExp('name="' + name + '"\\r\\n\\r\\n([^\\r]*)'))?.[1];
      const action = new URL(req.url()).searchParams.get('action') ?? field('action');
      const success = data => route.fulfill({ json: { success: true, data } });
      if (action === 'user.transactions') {
        reads++;
        return success({ balance, withdrawable: balance === '2.5' ? '0' : '25.1', promotional: '2.5', transactions, deposits });
      }
      if (action !== 'user.deposit') return route.fallback();
      assert.equal(req.method(), 'POST');
      assert.equal(field('user_id'), undefined);
      assert.equal(field('chain_id'), undefined);
      if (field('method') === 'address') return success({ chain: 'ethereum', address });
      assert.equal(field('amount'), '2.51');
      keys.push(field('idempotency_key'));
      return success({ url: (keys.length === 1 ? 'https://unexpected.example' : origin) + '/checkout/token', expires_at: new Date(Date.now() + 60000).toISOString() });
    });

    await page.goto('http://localhost:5173/wallet');
    const open = () => page.locator('.cv-wallet-main').getByRole('button', { name: wallet.deposit, exact: true }).click();
    const dialog = page.getByRole('dialog');
    await open();
    await dialog.getByText(wallet.deposit_address, { exact: true }).click();
    await dialog.locator('input[readonly]').waitFor();
    assert.equal(await dialog.locator('input[readonly]').inputValue(), address);
    assert((await dialog.innerText()).includes('USDT (ethereum)'));
    assert(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    await page.keyboard.press('Escape');
    await open();
    await dialog.getByText(wallet.payment_link, { exact: true }).click();
    const input = dialog.locator('input');
    const submit = dialog.getByRole('button', { name: wallet.create_link });
    await input.fill('0.001');
    assert(await submit.isDisabled());
    await input.fill('2,51');
    await submit.click();
    await dialog.getByRole('alert').waitFor();
    assert.equal(await dialog.locator('a').count(), 0);
    await submit.click();
    await dialog.locator('a').waitFor();
    assert.equal(await dialog.locator('a').getAttribute('href'), origin + '/checkout/token');
    assert.equal(keys.length, 2);
    assert(keys[0] && keys[0] === keys[1]);
    assert(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    await page.waitForTimeout(300);
    const before = reads;
    balance = '27.6';
    transactions = [{ id: 'deposit-1', incoming: true, kind: 'deposit', amount: '25.1', created_at: new Date().toISOString() }];
    if (item.width === 390) {
      assert(signal, 'Socket not connected');
      signal('42["wallet.changed",{"balance":"9999"}]');
    } else if (item.width !== 320) {
      await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    }
    await dialog.getByText('27.6 LGBT', { exact: true }).waitFor({ timeout: item.width === 320 ? 8000 : 3000 });
    assert(reads > before);
    await page.keyboard.press('Escape');
    await page.getByRole('heading', { name: '27.6', exact: true }).waitFor();
    await page.getByRole('tab', { name: wallet.history, exact: true }).click();
    const history = page.locator('[data-index] .cv-wallet-amount');
    await history.filter({ hasText: /^\+25\.1$/ }).waitFor();
    assert.deepEqual(await history.allTextContents(), ['+25.1']);
    assert.deepEqual(errors, []);
    signal?.('1');
    await context.close();
    console.log('Wallet deposit passed', item.width, item.language);
  }
} finally {
  await browser.close();
}
