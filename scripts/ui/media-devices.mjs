import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { browser, root, setup } from './fixture.mjs';

const origin = 'http://localhost:5173';
const cases = [
  { width: 320, height: 568, language: 'tr', theme: 'light' },
  { width: 390, height: 844, language: 'en', theme: 'dark' },
  { width: 820, height: 900, language: 'ar', theme: 'dark', large: true },
  { width: 1440, height: 900, language: 'en', theme: 'light' },
];
const button = (container, name) => container.getByRole('button', { name, exact: true }).first();
const allStopped = page => page.waitForFunction(() => window.mediaTracks.every(t => t.readyState === 'ended'));
const previewPlaying = page => page.waitForFunction(() =>
  [...document.querySelectorAll('[role=dialog] video')].some(v => v.videoWidth > 0 && !v.paused));

async function permissions(context, devices) {
  await context.clearPermissions();
  await context.grantPermissions(devices, { origin });
}

// Use Chromium's synthetic sources and the real recorder, player and local RTC tracks.
async function observeMedia(page) {
  await page.addInitScript(() => {
    window.mediaTracks = [];
    const capture = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async options => {
      if (options.video && window.delayCamera) {
        await new Promise(resolve => { window.releaseCamera = resolve; });
      }
      const stream = await capture(options);
      window.mediaTracks.push(...stream.getTracks());
      return stream;
    };
  });
}

async function voice({ page, context, sent }) {
  await permissions(context, ['microphone']);
  await page.goto(origin + '/messages');
  await page.locator('.cv-chat-row-main').filter({ hasText: 'Theme Friend' }).click();
  const mic = page.locator('.cv-chat-mic');
  await mic.click();
  await page.waitForFunction(() => window.mediaTracks.some(t => t.kind === 'audio' && t.readyState === 'live'));
  await page.waitForFunction(() => /[1-9]/.test(document.querySelector('.cv-chat-voice-status bdi')?.textContent ?? ''));
  await page.locator('.cv-chat-voice-stop').click();
  await page.locator('.cv-chat-voice-player[data-variant=composer] .cv-chat-voice-play').click();
  await page.waitForFunction(() => document.querySelector('.cv-chat-voice-player[data-variant=composer] audio')?.currentTime > 0);
  await page.locator('.cv-chat-voice-cancel').click();
  await allStopped(page);
  await permissions(context, []);
  await mic.click();
  await page.locator('.cv-chat-voice-controls [role=alert]').waitFor();
  await page.locator('.cv-chat-voice-cancel').click();
  await mic.waitFor();
  assert.equal(sent.length, 0);
}

async function preview({ page, context }, { create, viewer }, devices) {
  await permissions(context, devices);
  await page.goto(origin + '/?tab=live');
  await button(page, create.cta).click();
  const panel = page.getByRole('dialog', { name: create.title });
  const submit = button(panel, create.create);
  if (devices.length < 2) await panel.getByRole('alert').getByText(viewer.no_media).waitFor();
  if (devices.includes('camera')) await previewPlaying(page);
  const camera = button(panel, devices.includes('camera') ? viewer.camera_on : viewer.camera_off);
  const mic = button(panel, devices.includes('microphone') ? viewer.mic_on : viewer.mic_off);
  await camera.waitFor();
  await mic.waitFor();
  assert.equal(await submit.isEnabled(), devices.length > 0);
  assert.equal(await panel.getByText(viewer.preview).count(), 0);
  assert(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1 && el.offsetHeight <= innerHeight));
  if (devices.length === 2) {
    await camera.click();
    await button(panel, viewer.camera_off).click();
    await previewPlaying(page);
    await mic.click();
    await button(panel, viewer.mic_off).waitFor();
  } else if (!devices.length) {
    await permissions(context, ['microphone']);
    await mic.focus();
    await page.keyboard.press('Enter');
    await button(panel, viewer.mic_on).waitFor();
    assert.equal(await panel.getByRole('alert').count(), 0);
    assert(await submit.isEnabled());
  }
  await button(panel, create.cancel).click();
  await panel.waitFor({ state: 'hidden' });
  await allStopped(page);
}

async function publishing({ page, context, calls }, { create, viewer, refresh }) {
  await permissions(context, ['camera', 'microphone']);
  const sdkResponse = page.waitForResponse(r => new URL(r.url()).pathname.endsWith('/agora-rtc-sdk-ng.js'));
  await page.goto(origin + '/?tab=live');
  await page.evaluate(() => { window.delayCamera = true; });
  const open = button(page, create.cta);
  const panel = page.getByRole('dialog', { name: create.title });
  const cancel = button(panel, create.cancel);
  const submit = button(panel, create.create);
  await open.click();
  await page.waitForFunction(() => window.releaseCamera && window.mediaTracks.some(t => t.kind === 'audio'));
  assert(await submit.isDisabled());
  await cancel.click();
  await allStopped(page);
  await page.evaluate(() => { window.delayCamera = false; window.releaseCamera(); });
  await page.waitForFunction(() => window.mediaTracks.some(t => t.kind === 'video'));
  await allStopped(page);

  // Replace transport only. No channel is created on an RTC provider.
  await page.evaluate(async url => {
    const { default: rtc } = await import(url);
    window.joins = [];
    window.published = [];
    rtc.createClient = () => ({
      connectionState: 'DISCONNECTED', remoteUsers: [], on() {}, async setClientRole() {},
      async join(app, channel, token) {
        window.joins.push([app, channel, token]);
        this.connectionState = 'CONNECTED';
        return 42;
      },
      async publish(tracks) { window.published.push(tracks.map(t => t.trackMediaType)); },
      async leave() { this.connectionState = 'DISCONNECTED'; },
    });
  }, (await sdkResponse).url());

  let releaseCreate;
  const gate = new Promise(resolve => { releaseCreate = resolve; });
  const broadcast = { objectId: 'test-room', agoraAppId: 'fixture', broadcasterToken: 'test-host', viewerToken: 'test-viewer' };
  await page.route('http://localhost:4001/**', async route => {
    const request = route.request();
    const action = new URL(request.url()).searchParams.get('action') ??
      request.postData()?.match(/name="action"\r\n\r\n([^\r]+)/)?.[1];
    if (action === 'broadcast.fetch') {
      const room = { objectId: 'guest-room', viewerToken: 'test-viewer', userDetails: { displayName: 'Guest fixture' } };
      return route.fulfill({ json: { success: true, data: { items: [room] } } });
    }
    if (action !== 'broadcast.create') return route.fallback();
    await gate;
    await route.fulfill({ json: { success: true, data: { broadcast } } });
  });

  await open.click();
  await previewPlaying(page);
  await submit.click();
  await button(panel, create.creating).waitFor();
  await cancel.click();
  await allStopped(page);
  await panel.waitFor({ state: 'hidden' });
  const response = page.waitForResponse(r => r.url().includes('broadcast.create') || r.request().postData()?.includes('broadcast.create'));
  releaseCreate();
  await (await response).finished();
  await open.click();
  await previewPlaying(page);
  assert(!calls.includes('broadcast.view'));
  await button(panel, viewer.mic_on).click();
  await button(panel, viewer.mic_off).waitFor();
  const trackCount = await page.evaluate(() => window.mediaTracks.length);
  await submit.click();
  await page.getByText(viewer.you_are_live, { exact: true }).first().waitFor();
  assert.deepEqual(await page.evaluate(() => window.joins), [['fixture', 'test-room', 'test-host']]);
  assert.deepEqual(await page.evaluate(() => window.published), [['video']]);
  assert.equal(await page.evaluate(() => window.mediaTracks.length), trackCount);
  await button(page, viewer.exit).click();
  await allStopped(page);

  await button(page, refresh).click();
  await page.getByText('Guest fixture', { exact: true }).click();
  await permissions(context, []);
  await button(page, viewer.join_request_cta).click();
  const guest = page.getByRole('dialog', { name: viewer.join_request_title });
  const send = button(guest, viewer.join_request_send);
  await guest.getByRole('alert').getByText(viewer.no_media).waitFor();
  assert(await send.isDisabled());
  await permissions(context, ['microphone']);
  await button(guest, viewer.mic_off).click();
  await button(guest, viewer.mic_on).waitFor();
  await send.click();
  await guest.getByText(viewer.join_request_waiting, { exact: true }).waitFor();
  await button(guest, viewer.join_request_check).click();
  await page.getByText(viewer.you_are_live, { exact: true }).first().waitFor();
  assert.deepEqual(await page.evaluate(() => window.published), [['video'], ['audio']]);
  assert.equal(calls.filter(action => action === 'broadcast.join').length, 1);
  await button(page, viewer.exit).click();
  await allStopped(page);
}

try {
  for (const item of cases) {
    const session = await setup(item, { premium: true });
    const { page, context, errors } = session;
    const { live } = JSON.parse(readFileSync(root + '/src/locales/' + item.language + '/common.json', 'utf8'));
    try {
      await page.setViewportSize({ width: item.width, height: item.height });
      await observeMedia(page);
      await voice(session);
      await preview(session, live, ['camera', 'microphone']);
      if (item.width === 390) {
        for (const allowed of [['microphone'], ['camera'], []]) await preview(session, live, allowed);
        await publishing(session, live);
      }
      assert.deepEqual(errors, []);
      assert.equal(await page.locator('vite-error-overlay').count(), 0);
      console.log('Media checks passed', item.width, item.language, item.theme);
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}
