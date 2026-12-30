import assert from 'node:assert/strict';
import fs from 'node:fs';
import { browser, root, setup } from './fixture.mjs';

const cases = [
  { width: 320, language: 'tr', theme: 'light', touch: true },
  { width: 390, language: 'en', theme: 'dark' },
  { width: 820, language: 'ar', theme: 'dark', large: true },
  { width: 1440, language: 'tr', theme: 'light' },
];
const destination = '0x' + '1'.repeat(40);
const withdrawals = { asset: 'USDT', units: 10, chain_id: 1, chain: 'ethereum', decimals: 6, token: '0x' + '2'.repeat(40), quote: 'fixture' };

try {
  for (const item of cases) {
    const { context, page, errors } = await setup(item);
    const { auth, wallet, nearby, tips } = JSON.parse(fs.readFileSync(root + '/src/locales/' + item.language + '/common.json'));
    let balance = '20';
    let registered = false;
    let checked = false;
    let locked = item.width === 1440;
    let intent;
    const first = item.width === 320;
    let transactions = [];
    const keys = [];
    await page.route('http://localhost:4001/**', async route => {
      const req = route.request();
      const body = req.postData() || '';
      const field = name => body.match(new RegExp('name="' + name + '"\\r\\n\\r\\n([^\\r]*)'))?.[1];
      const action = new URL(req.url()).searchParams.get('action') ?? field('action');
      const success = data => route.fulfill({ json: { success: true, data } });
      if (action === 'user.transactions') return success({ balance, transactions, withdrawals,
        withdrawable: balance === '20' ? '18' : '6.88889', promotional: '2' });
      if (action === 'user.wallet_security') {
        assert.equal(req.method(), 'POST');
        const respond = (state, fields) => success({ state, daily_limit: '100', remaining: '15', delay_hours: 24, ...fields });
        const until = new Date(Date.now() + 180000).toISOString();
        if (field('operation') === 'status') {
          if (locked) return respond('locked', { until });
          return respond(first ? 'setup' : 'ready');
        }
        if (field('operation') === 'enroll') {
          assert.equal(field('password'), 'fixture-pass');
          return respond('activate', { until, uri: 'otpauth://totp/Wallet:test?secret=TESTONLY' });
        }
        if (field('operation') === 'activate') {
          assert.equal(field('otp'), '123456');
          return respond('ready');
        }
        assert.equal(field('address'), destination);
        assert.equal(field('amount'), '1.111111');
        assert.equal(field('quote'), withdrawals.quote);
        if (!intent) intent = field('idempotency_key');
        assert(intent && intent === field('idempotency_key'));
        if (field('operation') === 'register') {
          assert.equal(field('otp'), '234567');
          registered = true;
          return respond('waiting', { until });
        }
        assert.equal(field('operation'), 'prepare');
        if (!registered) return respond('new_address');
        checked = true;
        return respond('challenge', { until, challenge: 'single-request' });
      }
      if (action !== 'user.withdraw') return route.fallback();
      assert.equal(req.method(), 'POST');
      assert.equal(field('address'), destination);
      assert.equal(field('amount'), '1.111111');
      assert.equal(field('quote'), withdrawals.quote);
      for (const name of ['user_id', 'chain', 'units', 'symbol']) assert.equal(field(name), undefined);
      assert(checked);
      assert.equal(field('idempotency_key'), intent);
      assert.equal(field('otp') || '', keys.length ? '' : '345678');
      assert.equal(field('challenge') || '', keys.length ? '' : 'single-request');
      keys.push(field('idempotency_key'));
      balance = '8.88889';
      transactions = [{ id: 'out', incoming: false, kind: 'withdrawal', status: 'pending', amount: '11.11111', created_at: new Date().toISOString() }];
      if (keys.length === 1) return route.fulfill({ status: 503, json: { success: false } });
      return success({ id: 'out', amount: '11.11111', status: 'pending' });
    });
    await page.goto('http://localhost:5173/wallet');
    const dialog = page.getByRole('dialog');
    const button = name => dialog.getByRole('button', { name, exact: true });
    await page.locator('.cv-wallet-main').getByRole('button', { name: wallet.withdraw, exact: true }).click();
    const otp = dialog.getByLabel(wallet.otp, { exact: true });
    if (first) {
      await dialog.getByLabel(auth.password, { exact: true }).fill('fixture-pass');
      await button(wallet.continue).click();
      await dialog.locator('svg.cv-wallet-qr').waitFor();
      await otp.fill('123456');
      await button(wallet.continue).click();
    }
    if (item.width === 1440) {
      await dialog.getByText(wallet.locked).waitFor();
      assert.equal(await dialog.locator('input').count(), 0);
      locked = false;
      await button(nearby.try_again).click();
    }
    await dialog.getByLabel(wallet.withdraw_address, { exact: true }).fill(destination);
    const amount = dialog.getByLabel(wallet.amount + ' (USDT)', { exact: true });
    await amount.fill('1.0000001');
    assert(await button(wallet.continue).isDisabled());
    await amount.fill('1.6');
    await dialog.getByText(wallet.limit, { exact: true }).waitFor();
    assert(await button(wallet.continue).isDisabled());
    await amount.fill('1.9');
    await dialog.getByText(tips.insufficient, { exact: true }).waitFor();
    assert(await button(wallet.continue).isDisabled());
    await amount.fill('1,111111');
    await button(wallet.continue).click();
    await dialog.getByText(destination, { exact: true }).waitFor();
    await dialog.getByText('11.11111 LGBT → 1.111111 USDT', { exact: true }).waitFor();
    assert.equal(keys.length, 0);
    assert(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    assert(await button(wallet.register).isDisabled());
    await otp.fill('234567');
    await button(wallet.register).click();
    await dialog.getByText(wallet.available_after, { exact: false }).waitFor();
    assert.equal(keys.length, 0);
    await button(nearby.try_again).click();
    await otp.fill('345');
    assert(await button(wallet.confirm_withdraw).isDisabled());
    await otp.fill('345678');
    await button(wallet.confirm_withdraw).click();
    await dialog.getByText(wallet.withdraw_unknown, { exact: true }).waitFor();
    await dialog.getByText('6.88889 LGBT', { exact: true }).waitFor();
    await button(nearby.try_again).click();
    await dialog.getByText(wallet.withdraw_pending, { exact: true }).waitFor();
    assert.equal(keys.length, 2);
    assert(keys[0] && keys[0] === keys[1]);
    const rejected = item.width === 320 || item.width === 820;
    transactions[0].status = rejected ? 'rejected' : 'finalized';
    if (rejected) {
      balance = '20';
      transactions.unshift({ id: 'back', incoming: true, kind: 'withdrawal_return', amount: '11.11111', created_at: new Date().toISOString() });
    }
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await dialog.getByText(rejected ? wallet.withdraw_refunded : wallet.withdraw_finalized, { exact: true }).waitFor({ timeout: 3000 });
    await page.keyboard.press('Escape');
    await page.getByRole('heading', { name: balance, exact: true }).waitFor();
    await page.getByRole('tab', { name: wallet.history, exact: true }).click();
    await page.getByText('−11.11111', { exact: true }).waitFor();
    if (rejected) await page.getByText('+11.11111', { exact: true }).waitFor();
    assert.deepEqual(errors, []);
    await context.close();
    console.log('Withdrawal fixture passed', item.width, item.language);
  }
} finally {
  await browser.close();
}
