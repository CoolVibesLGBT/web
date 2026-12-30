// Execute the actual client adapters with in-memory transports. No browser,
// account, production endpoints or third-party notification service required.
import assert from 'node:assert/strict'
import { webcrypto } from 'node:crypto'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import test from 'node:test'
import React from 'react'
import * as jsx from 'react/jsx-runtime'
import { renderToStaticMarkup } from 'react-dom/server'
import vm from 'node:vm'
import ts from 'typescript'

const source = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const compiled = new Map()
function compile(path, dependencies = {}, globals = {}) {
  if (!compiled.has(path)) {
    compiled.set(path, ts.transpileModule(source(path), {
      fileName: path,
      compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX }
    }).outputText)
  }
  const exports = {}
  vm.runInNewContext(compiled.get(path), {
    exports, URL, DOMException, Blob, FormData, crypto: webcrypto, ...globals,
    require(name) {
      if (!Object.hasOwn(dependencies, name)) throw new Error('Unmocked dependency ' + name)
      return dependencies[name]
    }
  }, { filename: path })
  return exports
}

const ids = compile('src/helpers/publicId.ts')
const wallet = compile('src/services/wallet.ts', { '../helpers/publicId': ids })
const matches = compile('src/features/matches/matchData.ts', { '@/helpers/publicId': ids })
const actions = compile('src/services/actions.tsx')
const maxId = '9223372036854775807'
function client(saved, blocked = false) {
  const events = new Map()
  const storage = new Map(saved ? [['authToken', saved]] : [])
  const failIfBlocked = () => { if (blocked) throw new Error('Blocked browser storage') }
  const window = {
    location: new URL('https://coolvibes.app'),
    dispatchEvent: event => events.get(event.type)?.(event),
    addEventListener: (key, cb) => events.set(key, cb),
    removeEventListener: key => events.delete(key),
    localStorage: {
      getItem(key) { failIfBlocked(); return storage.get(key) ?? null },
      setItem(key, value) { failIfBlocked(); storage.set(key, value) },
      removeItem(key) { failIfBlocked(); storage.delete(key) }
    }
  }
  const auth = compile('src/services/browserSession.ts', { '../helpers/publicId': ids }, { window })
  const requests = []
  function pending(body, config) {
    return new Promise((resolve, reject) => requests.push({
      body, token: config.headers?.Authorization, signal: config.signal,
      reply: data => resolve({ data: { success: true, data } }),
      raw: data => resolve({ data }),
      fail: (status, data = {}) => reject({ response: { status, data } })
    }))
  }
  const { api } = compile('src/services/api.tsx', {
    './actions': actions, './browserSession': auth, './wallet': wallet, '../helpers/publicId': ids,
    '../constants/constants': { DEFAULT_APP_URL: 'https://coolvibes.gay' },
    '../platform/runtime': { getRuntimeAppDomain: () => null },
    './httpClient': { httpClient: {
      post: (_, body, config) => pending(body, config),
      get: (_, config) => pending(config.params, config)
    } }
  }, { window, CustomEvent })
  return { auth, api, requests, events, storage }
}

test('session identity, valid credentials and Unicode password boundaries', () => {
  const { auth } = client()
  const user = { id: maxId, public_id: maxId, username: 'sample' }
  assert.ok(auth.validSessionUser(user))
  for (const id of [null, '', false, {}, [], 0, 1.5, Number(maxId), '9223372036854775808', '01', '1e3']) {
    assert.equal(auth.validSessionUser({ ...user, id, public_id: id }), false)
  }
  assert.equal(auth.validSessionUser({ ...user, id: '42' }), false)
  assert.equal(auth.validSessionUser({ ...user, username: ' ' }), false)
  for (const token of ['', '   ', 'abc\r\nabc']) assert.throws(() => auth.saveCredential(token))
  for (const length of [7, 8, 128, 129]) {
    assert.equal(auth.validNewPassword('🚀'.repeat(length)), length >= 8 && length <= 128)
  }
  assert.equal(auth.validNewPassword(' '.repeat(8)), false)
  assert.equal(auth.validNewPassword(' abcdef '), true)
})

test('late rejection and stale success cannot overwrite a new account', async () => {
  const { auth, api, requests, storage } = client('first')
  const pending = api.getUserInfo()
  const stale = api.fetchTimeline({})
  const logout = api.logout()
  const snapshot = auth.currentCredential()
  auth.forgetCredential(snapshot)
  auth.saveCredential('second')
  assert.ok(requests.every(request => request.token === 'first'))
  assert.equal(requests[2].body.get('action'), 'auth.logout')
  requests[0].fail(401)
  await assert.rejects(pending)
  requests[1].reply({ posts: [] })
  await assert.rejects(stale, { name: 'AbortError' })
  requests[2].reply({ logged_out: true })
  assert.ok((await logout).logged_out)
  assert.equal(auth.currentCredential().token, 'second')
  assert.equal(storage.get('authToken'), 'second')
})

test('a concurrent tab login wins before the storage event arrives', () => {
  const { auth, events, storage } = client('first')
  let changes = 0
  const unsubscribe = auth.subscribeToCredential(() => { changes++ })
  storage.set('authToken', 'second')
  auth.forgetCredential(auth.currentCredential())
  assert.equal(auth.currentCredential().token, 'second')
  assert.equal(changes, 1)
  storage.clear()
  events.get('storage')({ key: null })
  assert.equal(auth.currentCredential().token, null)
  assert.equal(changes, 2)
  unsubscribe()
  assert.equal(events.size, 0)
})

test('storage denial retains a memory-only login until explicit logout', () => {
  const { auth, storage } = client(null, true)
  const token = auth.saveCredential('memory')
  const stop = auth.subscribeToCredential(() => {})
  assert.equal(auth.currentCredential().token, 'memory')
  auth.forgetCredential(token)
  assert.equal(auth.currentCredential().token, null)
  assert.equal(storage.size, 0)
  stop()
})

test('auth failures are distinct from outages and wrong password validation', async () => {
  const { auth, api, requests } = client('existing')
  const login = api.handleLogin({ nickname: 'sample', password: ' test ' })
  const register = api.call(actions.Actions.AUTH_REGISTER, { method: 'POST', body: { adult_consent: true } })
  const info = api.getUserInfo()
  const profile = api.call(actions.Actions.CMD_UPDATE_USER_PROFILE, { method: 'POST' })
  assert.equal(requests[3].body.get('action'), 'user.update_profile')
  assert.equal(requests[0].token, undefined)
  assert.equal(requests[0].body.get('password'), ' test ')
  assert.equal(requests[1].token, undefined)
  assert.equal(requests[1].body.get('adult_consent'), 'true')
  for (const [index, request] of [login, register, info, profile].entries()) {
    requests[index].fail(index === 2 ? 503 : 401)
    await assert.rejects(request)
    assert.equal(auth.currentCredential().token, 'existing')
  }
  const rejected = api.getUserInfo()
  requests[4].fail(401)
  await assert.rejects(rejected)
  assert.equal(auth.currentCredential().token, null)
  auth.saveCredential('expired')
  const timeline = api.fetchTimeline({})
  requests[5].fail(401, 'Invalid session')
  await assert.rejects(timeline)
  assert.equal(auth.currentCredential().token, null)
})

test('action is authoritative, form lists repeat and large IDs remain exact', async () => {
  const { api, requests } = client('sample')
  const chat = api.createChat([maxId, '123'])
  assert.deepEqual(requests[0].body.getAll('participant_ids[]'), [maxId, '123'])
  assert.equal(requests[0].body.get('domain'), 'coolvibes.app')
  requests[0].reply({ chat: { id: 'chat-1' } })
  assert.equal((await chat).chat.id, 'chat-1')
  const get = api.call('auth.user_info', { params: { action: 'auth.logout' } })
  assert.equal(requests[1].body.action, 'auth.user_info')
  requests[1].reply({})
  await get
  const body = new FormData()
  body.append('action', 'auth.logout')
  const post = api.call('auth.user_info', { method: 'POST', body })
  assert.deepEqual(requests[2].body.getAll('action'), ['auth.user_info'])
  requests[2].raw({ success: false, message: 'rejected' })
  await assert.rejects(post)
})

test('match candidates, cursors and positive acknowledgements stay bound to the target', async () => {
  const { api, requests } = client('active')
  const criteria = { min_age: 24, max_age: 44, max_distance_km: 4.5 }
  const discover = api.fetchMatchUnseen(20, criteria)
  for (const [key, value] of Object.entries(criteria)) assert.equal(requests[0].body.get(key), String(value))
  const user = { public_id: maxId, username: 'peer', compatibility: 75 }
  requests[0].reply({ users: [user] })
  const first = matches.matchPage(await discover)
  assert.equal(first.users[0].public_id, maxId)
  assert.equal(matches.compatibilityLabel(user.compatibility, 'tr'), '%75')
  for (const score of [0, 101, -1, NaN, '75', undefined]) assert.equal(matches.compatibilityLabel(score, 'en'), null)
  const page = matches.matchPage({ users: [user], cursor: 'opaque' })
  const next = api.fetchMatchedProfiles(24, page.cursor)
  assert.equal(requests[1].body.get('cursor'), 'opaque')
  requests[1].reply({ users: [user, { public_id: '2', username: 'other' }], cursor: null })
  const last = matches.matchPage(await next, page)
  assert.equal(last.users.length, 2)
  assert.equal(last.cursor, null)
  assert.throws(() => matches.matchPage({ users: [], cursor: 'opaque' }, page))
  assert.throws(() => matches.matchPage({ users: [{ ...user, public_id: Number(maxId) }] }))
  assert.throws(() => matches.matchPage({ error: 'invalid request' }))
  const like = api.createMatch(maxId, 'like')
  assert.equal(requests[2].body.get('public_id'), maxId)
  requests[2].reply({ target_user: maxId, matched: true })
  assert.equal(matches.confirmedMatch(await like, maxId, 'like'), true)
  const remove = api.deleteMatch(maxId)
  assert.equal(requests[3].body.get('action'), 'match.delete')
  assert.equal(requests[3].body.has('reaction'), false)
  requests[3].reply({ target_user: maxId, matched: false })
  assert.equal(matches.confirmedMatch(await remove, maxId, 'remove'), false)
  assert.throws(() => matches.confirmedMatch({ target_user: maxId, matched: true }, maxId, 'remove'))
  assert.throws(() => matches.confirmedMatch({ target_user: '9', matched: false }, maxId, 'like'))
  assert.throws(() => matches.confirmedMatch({ target_user: maxId, matched: 'true' }, maxId, 'like'))
})

test('exact wallet amounts cannot be silently rounded or use exponents', () => {
  assert.equal(wallet.hundredths('99999999999999999999.999999999999999999'), 9999999999999999999999n)
  assert.equal(wallet.tipHundredths('.5'), 50n)
  assert.equal(wallet.amountText(wallet.tipHundredths('0002.50')), '2.5')
  assert.equal(wallet.amountText(wallet.hundredths('5.999')), '5.99')
  for (const value of ['-1', '1.234', '1e3', 'Infinity', '100000000000000000000', '']) {
    assert.equal(wallet.tipHundredths(value), 0n)
  }
})

test('tip retries preserve the original key and require a complete receipt', async () => {
  const { api, requests } = client('current')
  const send = () => api.handleSendTip(maxId, '1.5')
  const first = send()
  const key = requests[0].body.get('idempotency_key')
  assert.match(key, /^[a-f0-9]{32}$/)
  assert.equal(requests[0].body.get('action'), 'post.tip')
  await assert.rejects(send())
  assert.equal(requests.length, 1)
  requests[0].fail(504)
  await assert.rejects(first)
  const valid = { amount: '1.5', post_id: maxId, balance: '12345678901234567890.123456789012345678', idempotency_key: key }
  for (const bad of [{ post_id: '42' }, { idempotency_key: 'other' }, { amount: '1.6' }, { balance: NaN }]) {
    const retry = send()
    assert.equal(requests.at(-1).body.get('idempotency_key'), key)
    requests.at(-1).reply({ ...valid, ...bad })
    await assert.rejects(retry)
  }
  const retry = send()
  requests.at(-1).reply(valid)
  assert.equal(await retry, valid.balance)
  const another = send()
  const nextKey = requests.at(-1).body.get('idempotency_key')
  assert.notEqual(nextKey, key)
  requests.at(-1).reply({ ...valid, idempotency_key: nextKey })
  await another
})

test('only the private album owner receives a pending request notice', () => {
  const { incomingPhotoChange } = compile('src/features/notifications/photoRequests.ts', { '@/helpers/publicId': ids })
  const owner = '9007199254740993'
  const data = { owner_id: owner, viewer_id: '123', request_id: '9007199254740995', status: 'pending' }
  const event = { version: '1', type: 'private_photos.access.requested', data }
  const pending = incomingPhotoChange(JSON.stringify(event), owner)
  assert.equal(pending.request, data.request_id)
  assert.equal(pending.pending, true)
  for (const account of [null, '123', '456', Number(owner)]) assert.equal(incomingPhotoChange(event, account), null)
  for (const invalid of ['{', null, { ...event, version: '2' }, { ...event, type: 'unrelated' },
    { ...event, data: { ...data, status: 'approved' } }, { ...event, data: { ...data, viewer_id: owner } }]) {
    assert.equal(incomingPhotoChange(invalid, owner), null)
  }
  const answered = incomingPhotoChange({ ...event, type: 'private_photos.access.updated', data: { ...data, status: 'approved' } }, owner)
  assert.equal(answered.request, data.request_id)
  assert.equal(answered.pending, false)
})

test('inbox and wallet reject incomplete responses', async () => {
  const { api, requests } = client('current')
  const single = api.markNotificationsRead({ notification_id: 'abc' })
  assert.equal(requests[0].body.get('notification_id'), 'abc')
  assert.equal(requests[0].body.has('all'), false)
  requests[0].reply({ updated: 1 })
  await assert.rejects(single)
  const all = api.markNotificationsRead({ all: true })
  assert.equal(requests[1].body.get('all'), 'true')
  requests[1].reply({ is_read: true, updated: 0 })
  await all
  for (const page of [{ balance: 9, transactions: [] }, { balance: '0' }, { balance: '2', transactions: [{}] }]) {
    const result = api.walletTransactions(null)
    requests.at(-1).reply(page)
    await assert.rejects(result)
  }
})

test('notification worker never uses a payload URL or caches authenticated requests', async () => {
  const handlers = new Map()
  const notices = []
  const removed = []
  const opened = []
  const tabs = []
  const self = {
    location: new URL('https://coolvibes.app/service-worker.js'),
    addEventListener: (name, cb) => handlers.set(name, cb),
    registration: { showNotification: (title, options) => notices.push({ title, options }) },
    clients: {
      claim() {}, matchAll: async () => tabs,
      openWindow: url => opened.push(url)
    }
  }
  const caches = {
    keys: async () => ['coolvibes-cache-v1', 'other-app'],
    delete: key => removed.push(key)
  }
  vm.runInNewContext(source('public/service-worker.js'), { self, caches, URL })
  function event(name, input = {}) {
    let result
    handlers.get(name)({ ...input, waitUntil: value => { result = value } })
    return result
  }
  assert.equal(handlers.has('fetch'), false)
  await event('activate')
  assert.deepEqual(removed, ['coolvibes-cache-v1'])
  await event('push', { data: { json: () => ({ title: 'Hello', url: 'https://invalid.example/', body: 'New activity' }) } })
  await event('push', { data: { json: () => { throw new SyntaxError() } } })
  assert.equal(notices[1].title, 'CoolVibes')
  assert.equal(notices[0].options.body, 'New activity')
  assert.ok(existsSync(new URL('../public' + notices[0].options.icon, import.meta.url)))
  let focused = false
  const click = { notification: { data: { url: 'https://invalid.example/' }, close() {} } }
  await event('notificationclick', click)
  assert.deepEqual(opened, ['https://coolvibes.app/notifications'])
  tabs.push({ url: opened[0], focus: () => { focused = true } })
  await event('notificationclick', click)
  assert.ok(focused)
  assert.equal(opened.length, 1)
})

test('new account and match controls have complete translations in each supported locale', () => {
  const languages = readdirSync(new URL('../src/locales/', import.meta.url), { withFileTypes: true }).filter(file => file.isDirectory())
  const locales = language => JSON.parse(source('src/locales/' + language + '/common.json'))
  const reference = locales('en')
  for (const { name } of languages) {
    const locale = locales(name)
    for (const section of ['matching', 'account_controls', 'checkins', 'tips', 'safety']) {
      for (const key of Object.keys(reference[section])) {
        assert.ok(locale[section]?.[key]?.trim(), name + '.' + section + '.' + key)
      }
    }
    const auth = JSON.parse(source('src/locales/' + name + '/auth.json'))
    assert.ok(auth.adult_consent?.trim() && auth.password_length?.trim(), name)
  }
})

test('password changes use the authenticated profile action and preserve whitespace', async () => {
  const { api, requests } = client('verified')
  const form = { current_password: ' current ', new_password: ' password ', new_password_confirmation: ' password ' }
  const change = api.updatePassword(maxId, form)
  assert.equal(requests[0].body.get('action'), 'user.update_profile')
  for (const [field, value] of Object.entries(form)) assert.equal(requests[0].body.get(field), value)
  requests[0].reply({ success: true, user: { id: maxId, public_id: maxId, username: 'sample' } })
  await change
  const wrong = api.updatePassword(maxId, form)
  requests[1].reply({ success: true, user: { id: '5', public_id: '5', username: 'other' } })
  await assert.rejects(wrong)
})

test('preferences use the catalog and never infer success from a partial update', async () => {
  const { api, requests } = client('verified')
  const user = { id: maxId, public_id: maxId, username: 'sample' }
  const save = () => api.updatePreferences(maxId, 'item', 18, true)
  const change = save()
  assert.equal(requests[0].body.get('enabled'), 'true')
  assert.equal(requests[0].body.get('action'), 'user.update_preferences')
  requests[0].reply({ user })
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(requests[1].body.get('action'), 'auth.user_info')
  requests[1].reply({ user: { ...user, selected_preference_bits: [18, 510] } })
  assert.deepEqual(await change, [18, 510])
  for (const invalid of [
    { ...user, selected_preference_bits: [17] },
    { ...user, selected_preference_bits: [18, -1] },
    { ...user, id: '5', public_id: '5', selected_preference_bits: [18] }
  ]) {
    const retry = save()
    requests.at(-1).reply({ user: invalid })
    await assert.rejects(retry)
  }
})

test('release origins enforce TLS and preserve per-domain and extension routing', () => {
  const { resolveEndpoints } = compile('src/platform/endpoints.ts')
  const release = { hostname: 'www.coolvibes.app', production: true }
  const defaults = resolveEndpoints(release)
  assert.equal(defaults.api[0], 'https://api.coolvibes.app')
  assert.equal(defaults.socket[1], 'wss://socket2.coolvibes.app')
  assert.equal(resolveEndpoints({ ...release, hostname: 'coolvibes.app.invalid' }).api[0], 'https://api.coolvibes.gay')
  const configured = resolveEndpoints({ ...release, api: 'https://server.example:444/', socket: 'https://stream.example/' })
  assert.equal(configured.api[1], 'https://server.example:444')
  assert.equal(configured.socket[0], 'wss://stream.example')
  const runtime = resolveEndpoints({ ...release, api: 'https://server.example', runtimeApi: ['https://first.example', 'https://second.example'] })
  assert.equal(runtime.api[1], 'https://second.example')
  for (const api of ['http://localhost:4001', 'http://prod.example', 'https://name:pass@prod.example',
    'https://user@prod.example', 'https://prod.example/v1', 'https://prod.example/?debug=1',
    'https://prod.example/#fragment', 'wss://prod.example', 'data:,content']) {
    assert.throws(() => resolveEndpoints({ ...release, api }))
  }
  assert.throws(() => resolveEndpoints({ ...release, socket: 'ws://localhost:4002' }))
  const dev = { hostname: '192.168.1.15', production: false, useLocalServer: true }
  assert.equal(resolveEndpoints(dev).socket[1], 'ws://192.168.1.15:4003')
  assert.throws(() => resolveEndpoints({ ...dev, api: 'http://outside.example' }))
})

test('GIF searches coalesce per session, validate document IDs and retry malformed pages', async () => {
  let session = { token: 'first' }
  const requests = []
  const types = compile('src/features/emoticons/types.ts')
  const { appGifsManager: manager } = compile('src/features/emoticons/AppGifsManager.ts', {
    '@/services/actions': actions,
    '@/services/browserSession': { currentCredential: () => session },
    './types': types,
    '@/services/api': { api: { call: (action, options) => new Promise((resolve, reject) => requests.push({ action, options, resolve, reject })) } }
  })
  const id = 'a'.repeat(64)
  const item = { kind: 'gif', id, url: '/static/telegram/gifs/' + id + '.mp4' }
  assert.equal(types.normalizeEmoticon({ ...item, id: 'other' }), undefined)
  for (const url of ['https://media.tenor.com.example/clip', 'http://media.tenor.com/clip',
    'https://user@media.tenor.com/clip', 'https://media.tenor.com:8443/clip', item.url + '?token=x']) {
    assert.equal(types.normalizeEmoticon({ ...item, url }), undefined)
  }
  assert.equal(types.normalizeEmoticon({ ...item, url: 'https://media.tenor.com/old.gif' }).id, id)
  const first = manager.searchGifs(' happy ')
  assert.equal(first, manager.searchGifs('happy'))
  assert.equal(requests.length, 1)
  assert.equal(requests[0].action, 'chat.media.gifs')
  assert.equal(requests[0].options.body.query, 'happy')
  requests[0].resolve({ documents: [item], nextOffset: '18' })
  assert.equal((await first).documents[0].id, id)
  for (const malformed of [null, {}, { documents: 'error' }, { documents: [{}] },
    { documents: [], success: false }, { documents: [item], nextOffset: '18' }]) {
    const page = manager.searchGifs('happy', '18')
    requests.at(-1).resolve(malformed)
    await assert.rejects(page, /Invalid reaction/)
  }
  const stale = manager.searchGifs('happy', '18')
  const old = requests.at(-1)
  const fresh = manager.searchGifs('happy', '18', true)
  old.reject(new Error('offline'))
  await assert.rejects(stale, /offline/)
  assert.equal(manager.searchGifs('happy', '18'), fresh)
  requests.at(-1).resolve({ documents: [], nextOffset: '' })
  assert.equal((await fresh).documents.length, 0)
  session = { token: 'second' }
  const next = manager.searchGifs('happy')
  assert.notEqual(next, first)
  requests.at(-1).resolve({ documents: [] })
  await next
})

const nearby = compile('src/features/discovery/nearbyData.ts', { '@/helpers/publicId': ids })

test('nearby pagination preserves distinct public profiles, opaque cursors, blocks and zero coordinates', () => {
  const first = nearby.nearbyPage({
    users: [{ public_id: maxId, username: 'north', is_online: true }, { public_id: '2', username: 'second' }],
    cursor: { next: 'next/opaque==', distance: 0 },
  })
  assert.equal(first.users[0].id, maxId)
  assert.equal(first.users[0].isOnline, true)
  assert.equal(first.cursor.distance, 0)
  const next = nearby.nearbyPage({
    users: [{ public_id: maxId, username: 'updated' }, { public_id: '3', username: 'third' }, { public_id: '4', username: 'fourth' }],
    cursor: null,
  }, first.users, first.cursor)
  assert.equal(next.users.length, 4)
  assert.equal(next.users[0].username, 'updated')
  assert.equal(next.users[2].id, '3')
  const filtered = nearby.nearbyPage({ users: [{ public_id: '3', username: 'third' }] }, next.users, null, new Set(['3']))
  assert.equal(filtered.users.length, 3)
  assert.equal(nearby.nearbyRows(next.users, 3, false).length, 2)
  const many = Array.from({ length: 21 }, (_, i) => ({ public_id: String(i + 1), username: 'test' + i }))
  const rows = nearby.nearbyRows(many, 3, true)
  assert.equal(rows.filter(row => !row.people.length).length, 2)
  assert.equal(rows.flatMap(row => row.people).length, 21)
  assert.equal(new Set(rows.map(row => row.key)).size, rows.length)
  for (const bad of [null, {}, { users: [{}] }, { users: [{ public_id: Number(maxId), username: 'broken' }] },
    { users: [], cursor: first.cursor }, { users: [], cursor: { next: 'other', distance: -1 } }]) {
    assert.throws(() => nearby.nearbyPage(bad, [], first.cursor))
  }
  assert.deepEqual([...nearby.coordinates({ latitude: 0, longitude: 0 })], [0, 0])
  for (const missing of [null, {}, { latitude: 0 }, { longitude: 2, latitude: 90.1 },
    { latitude: null, longitude: null }, { latitude: 45, longitude: Infinity }]) {
    assert.equal(nearby.coordinates(missing), null)
  }
})

test('profile actions require confirmed private rooms and server reaction state', async () => {
  const { api, requests } = client('signed-in')
  const start = api.openPrivateChat({ public_id: maxId, id: '123', username: 'member' })
  assert.deepEqual(requests[0].body.getAll('participant_ids[]'), [maxId])
  requests[0].reply({ chat: { id: 'chat-room-1' } })
  assert.equal((await start).openChat, 'chat-room-1')
  const denied = api.openPrivateChat({ public_id: maxId })
  requests[1].reply({})
  await assert.rejects(denied, /Missing private chat/)
  await assert.rejects(api.openPrivateChat({ id: 'unusable' }))
  const like = api.reactToUser(maxId, 'like')
  assert.equal(requests[2].body.get('likee_id'), maxId)
  requests[2].reply({ status: false })
  assert.equal(await like, false)
  const dislike = api.reactToUser(maxId, 'dislike')
  requests[3].reply({})
  await assert.rejects(dislike, /Missing reaction/)
})

test('blocking is idempotent and never broadcasts an unconfirmed update', async () => {
  const { api, requests, events } = client('signed-in')
  const confirmed = []
  for (const action of ['userBlocked', 'userUnblocked']) events.set(action, event => confirmed.push([action, event.detail.userId]))
  for (const value of [true, true, false]) {
    const result = api.setBlocked(maxId, value)
    const request = requests.at(-1)
    assert.equal(request.body.get('action'), value ? 'user.block' : 'user.unblock')
    assert.equal(request.body.get('blocked_id'), maxId)
    request.reply({ status: value })
    assert.equal(await result, value)
  }
  const stale = api.setBlocked(maxId, true)
  requests.at(-1).reply({ status: false })
  await assert.rejects(stale)
  assert.equal(confirmed.length, 3)
  assert.deepEqual(confirmed.at(-1), ['userUnblocked', maxId])
})

test('user and post reports use canonical IDs, catalog keys and optional Unicode descriptions', async () => {
  const { api, requests } = client('signed-in')
  for (const type of ['user', 'post']) {
    const send = type === 'user' ? api.handleUserReport.bind(api) : api.handlePostReport.bind(api)
    const result = send(maxId, 'spam')
    const request = requests.at(-1)
    assert.equal(request.body.get('action'), type + '.report')
    assert.equal(request.body.get(type + '_id'), maxId)
    assert.equal(request.body.get('report_kind_key'), 'spam')
    request.raw({ success: true, data: null, message: 'Received' })
    await result
    const extra = send(maxId, 'other', '😀'.repeat(4000))
    requests.at(-1).raw({ data: null })
    await assert.rejects(extra, /acknowledgement/)
    await assert.rejects(send(maxId, 'other', '😀'.repeat(4001)))
    await assert.rejects(send('0', 'other', ''))
  }
  assert.equal(requests.length, 4)
})

const imageHelpers = compile('src/helpers/helpers.tsx', {
  '../appSettings': { defaultServiceServerId: 0, serviceURL: ['https://api.example.invalid'] },
  '../platform/runtime': { resolvePublicAssetUrl: path => path },
})

test('articles keep localized text and Lexical documents distinct', () => {
  const { articleContent } = compile('src/features/post/articleContent.ts')
  const document = { root: { type: 'root', children: [{ type: 'paragraph', children: [{ type: 'text', text: 'Hello' }] }] } }
  const encoded = JSON.stringify(document)
  for (const value of [document, document.root, encoded, { en: document }, { tr: ' ', en: encoded }]) {
    assert.equal(JSON.stringify(articleContent(value, 'tr-TR')), encoded)
  }
  const translations = { en: encoded, tr: 'Merhaba', 'tr-TR': 'Selam' }
  assert.equal(articleContent(translations, 'tr-TR'), 'Selam')
  assert.equal(articleContent(translations, 'tr-CY'), 'Merhaba')
  for (const literal of ['First\nSecond', '<i>Text</i>', '{unfinished', '{"example":123}']) {
    assert.equal(articleContent(literal, 'en'), literal)
  }
  for (const empty of [null, undefined, {}, { tr: '', en: null }]) assert.equal(articleContent(empty, 'tr'), '')
})

test('article previews omit spoilers and format data, including inside links', () => {
  const { articleExcerpt } = compile('src/features/post/articleContent.ts')
  const document = { root: { type: 'root', children: [
    { type: 'heading', children: [{ type: 'text', text: 'Title' }] },
    { type: 'paragraph', children: [
      { type: 'link', url: 'https://example.invalid', children: [
        { type: 'text', text: 'Hidden', style: 'font-size: 20px; background-color:currentColor;' },
      ] },
      { type: 'text', text: 'An' }, { type: 'text', text: 'swer', format: 1 },
    ] },
  ] } }
  assert.equal(articleExcerpt({ en: JSON.stringify(document), tr: 'Başlık' }, 'en'), 'Title Answer')
  assert.equal(articleExcerpt({ en: document, tr: 'Başlık' }, 'tr'), 'Başlık')
})

test('avatar sources prefer usable thumbnails, then originals and local initials', () => {
  const { avatarSources, avatarURL } = imageHelpers
  const photo = { avatar: { file: { variants: { image: {
    small: { url: 'javascript:alert(1)' }, icon: '/icon.jpg', medium: { url: '/medium.jpg' },
  } }, url: '/original.jpg' } }, profile_image_url: '/original.jpg' }
  assert.deepEqual([...avatarSources(photo)], ['medium', 'icon', 'original'].map(name => 'https://api.example.invalid/' + name + '.jpg'))
  assert.equal(avatarURL({ profile_image_url: '/legacy.jpg' }), 'https://api.example.invalid/legacy.jpg')
  const fallback = avatarURL({ public_id: maxId, displayname: 'Çağla Öztürk' })
  assert.match(decodeURIComponent(fallback), />ÇÖ<\/text>/)
  assert(!fallback.includes(maxId))
  assert.notEqual(fallback, avatarURL({ username: 'member' }))
  assert(!decodeURIComponent(avatarURL({ username: '<script>alert(1)</script>' })).includes('<script>'))
})

test('server-rendered discovery cards expose localized controls and never offer self-interaction', () => {
  for (const lang of ['tr', 'ar', 'en']) {
    const locale = JSON.parse(source('src/locales/' + lang + '/common.json'))
    const t = key => key.split('.').reduce((obj, part) => obj?.[part], locale)
    const translate = { useTranslation: () => ({ t }) }
    const icons = { Heart: 'svg', MessageCircle: 'svg', HeartOff: 'svg', MoreHorizontal: 'svg', MapPin: 'svg' }
    const avatar = compile('src/components/ui/AvatarImage.tsx', { react: React, 'react/jsx-runtime': jsx, '@/helpers/helpers': imageHelpers })
    const dependencies = { react: React, 'react/jsx-runtime': jsx, 'react-i18next': translate,
      '@/components/ui/illustratedIcons': { ShieldBan: 'svg' }, 'lucide-react': icons,
      '@/components/ui/AvatarImage': avatar, './user-card.css': {} }
    const bar = compile('src/features/profile/UserCard/ActionBar.tsx', {
      ...dependencies, '@/components/ui/Interface': {},
      '@/components/ui/ReportButton': {}, '@/contexts/AuthContext': { useAuth: () => ({ user: { public_id: '22' } }) },
      '@/helpers/publicId': ids, '@/router': { useNavigate: () => () => {} }, '@/services/api': {},
    })
    const view = compile('src/features/profile/UserCard/UserCardView.tsx', { ...dependencies, './ActionBar': bar })
    const render = (id, mode) => renderToStaticMarkup(React.createElement(view.default, {
      user: { public_id: id, username: 'person', displayname: '<member>', is_online: true },
      viewMode: mode, userAge: '26', location: 'Istanbul',
    }))
    const markup = render(maxId, 'compact')
    assert.equal((markup.match(/<button/g) ?? []).length, 3)
    for (const key of ['profile.send_message', 'discovery.like', 'app.nav.more', 'discovery.online']) {
      assert.ok(t(key) && markup.includes(t(key)), lang + ' ' + key)
    }
    assert.ok(markup.includes('&lt;member&gt;'))
    assert.equal((render(maxId, 'list').match(/<button/g) ?? []).length, 4)
    assert.equal(render('22', 'card').includes('<button'), false)
  }
})

test('Premium accepts only verified flags and the matching Stripe hosted destination', async () => {
  const { api, requests } = client('owner')
  const status = api.premiumStatus()
  assert.equal(requests.at(-1).body.get('action'), 'user.premium_status')
  requests.at(-1).reply({ available: true, active: 'true', manage: false })
  await assert.rejects(status)
  for (const [plan, url, valid] of [
    ['yearly', 'https://checkout.stripe.com/c/pay/trusted#state', true],
    ['portal', 'https://billing.stripe.com/p/session/dashboard', true],
    ['portal', 'https://checkout.stripe.com/c/pay/other', false],
    ['monthly', 'https://checkout.stripe.com.invalid/pay', false],
    ['monthly', 'https://user@checkout.stripe.com/pay', false],
    ['monthly', 'http://checkout.stripe.com/pay', false],
  ]) {
    const open = api.premiumLink(plan)
    const req = requests.at(-1)
    assert.equal(req.body.get('action'), 'user.premium_link')
    assert.equal(req.body.get('plan'), plan)
    assert.equal(req.token, 'owner')
    req.reply({ url })
    if (valid) assert.equal(await open, url)
    else await assert.rejects(open)
  }
})
