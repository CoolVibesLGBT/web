import assert from 'node:assert/strict'
import fs from 'node:fs'
import { expect } from '@playwright/test'
import { browser, root, setup } from './fixture.mjs'

// Feed the real Socket.IO client an isolated, polling-only session.
async function notificationSocket(page) {
  const packets = []
  let waiting
  const send = packet => {
    if (waiting) {
      const resolve = waiting
      waiting = undefined
      resolve(packet)
    } else packets.push(packet)
  }
  await page.route('http://localhost:4002/socket.io/**', async route => {
    const request = route.request()
    const reply = body => route.fulfill({ body, contentType: 'text/plain', headers: { 'Access-Control-Allow-Origin': 'http://localhost:5173' } })
    if (request.method() === 'POST') {
      if (request.postData()?.startsWith('40')) send('40{"sid":"fixture"}\x1e42["auth:ack",{"success":true}]')
      return reply('ok')
    }
    if (!new URL(request.url()).searchParams.has('sid')) {
      return reply('0{"sid":"fixture","upgrades":[],"pingInterval":60000,"pingTimeout":60000,"maxPayload":1000000}')
    }
    const packet = packets.shift() ?? await new Promise(resolve => { waiting = resolve })
    return reply(packet)
  })
  return change => send('42' + JSON.stringify(['private_photo_changed', JSON.stringify(change)]))
}

try {
  const { page, context, user, errors, social } = await setup({ width: 390, language: 'tr', theme: 'dark' })
  const { notifications: labels, social: photos } = JSON.parse(fs.readFileSync(root + '/src/locales/tr/common.json'))
  const emitPhoto = await notificationSocket(page)
  const item = {
    id: 'a5300922-187c-465b-84d9-bb704932cfcd', user_id: user.public_id, is_read: false,
    type: 'private_photo_access_request', sender: social.requests[0].viewer, payload: { data: {} },
    created_at: new Date().toISOString()
  }
  let present = false
  let result = 'old'
  const marks = []
  await page.route('http://localhost:4001/**', async route => {
    const body = route.request().postData() || ''
    const field = key => body.split('name="' + key + '"\r\n\r\n')[1]?.split('\r\n')[0]
    if (field('action') === 'user.fetch.notifications') {
      return route.fulfill({ json: { success: true, data: { notifications: present ? [item] : [], cursor: {} } } })
    }
    if (field('action') !== 'user.notifications.mark.seen') return route.fallback()
    marks.push([field('notification_id'), field('all')])
    if (result === 'old') return route.fulfill({ status: 400, body: 'Unknown action' })
    if (result === 'missing') return route.fulfill({ json: { success: true, data: {} } })
    item.is_read = true
    return route.fulfill({ json: { success: true, data: { is_read: true, updated: 1 } } })
  })

  await page.goto('http://localhost:5173/notifications')
  const markAll = page.getByRole('button', { name: labels.mark_all_read })
  await expect(markAll).toBeDisabled()
  const change = { version: '1', type: 'private_photos.access.requested', data: {
    request_id: social.requests[0].request_id, owner_id: user.public_id, viewer_id: '12345', status: 'pending'
  } }
  const banner = page.locator('.cv-photo-request-notice')
  const row = page.locator('main').getByRole('button', { name: new RegExp(labels.photo_request) }).first()
  present = true
  emitPhoto(change)
  await expect(banner).toBeVisible({ timeout: 15000 })
  await expect(row).toBeVisible()
  await markAll.click()
  await expect(page.getByText(labels.read_unavailable)).toBeVisible()
  await expect(markAll).toBeEnabled()
  result = 'missing'
  await page.locator('[role=alert] button').click()
  await expect(page.getByText(labels.read_unavailable)).toHaveCount(0)
  await expect(page.locator('[role=alert]')).toBeVisible()
  await expect(markAll).toBeEnabled()
  result = 'ok'
  await page.locator('[role=alert] button').click()
  await expect(markAll).toBeDisabled()
  await expect(page.locator('[role=alert]')).toHaveCount(0)
  assert.deepEqual(marks, Array(3).fill([undefined, 'true']))
  await banner.getByText(labels.photo_request).click()
  const requests = page.locator('.cv-photo-album').getByRole('tab', { name: photos.access_requests, selected: true })
  await expect(requests).toBeVisible()
  await expect(page.getByText('Access Requester', {exact:true})).toBeVisible()
  await expect(banner).toHaveCount(0)
  await page.goBack()
  await expect(markAll).toBeVisible()
  await expect(row).toBeVisible()
  // A new request always has its own notification UUID. Read flags are monotonic per UUID.
  item.id = 'b5300922-187c-465b-84d9-bb704932cfcd'
  item.is_read = false
  emitPhoto(change)
  await expect(markAll).toBeEnabled()
  await expect(banner).toBeVisible()
  emitPhoto({ ...change, type: 'private_photos.access.updated', data: { ...change.data, status: 'approved' } })
  await expect(banner).toHaveCount(0)
  await row.click()
  await expect(requests).toBeVisible()
  assert.deepEqual(marks.at(-1), [item.id, undefined])
  assert.equal(marks.length, 4)
  assert.deepEqual(social.mutations, [])
  assert.deepEqual(errors, [])
  await context.close()
  console.log('Notification inbox, read acknowledgements, private album events and navigation passed')
} finally {
  await browser.close()
}
