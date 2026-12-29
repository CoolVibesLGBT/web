/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 */

import { resolveEndpoints } from './platform/endpoints'
import { getRuntimeServiceURL, getRuntimeSocketURL } from './platform/runtime'

export const applicationName = "coolvibes"

// Legacy servers may omit registration_captcha. The public site key can
// still be provided at build time without exposing the server secret.
export const RECAPTCHA_SITE_KEY = import.meta.env.VITE_RECAPTCHA_SITE_KEY?.trim() || ''
export const YOUTUBE_API_KEY = import.meta.env.VITE_YOUTUBE_API_KEY?.trim() || ''

const hostname = typeof window !== 'undefined' ? window.location.hostname : ''
const isDev = import.meta.env.DEV && ['localhost', '127.0.0.1', '[::1]'].includes(hostname)
const endpoints = resolveEndpoints({
  hostname,
  production: import.meta.env.PROD,
  useLocalServer: import.meta.env.VITE_REMOTE_DEBUG === 'false',
  api: import.meta.env.VITE_API_URL,
  socket: import.meta.env.VITE_SOCKET_URL,
  runtimeApi: getRuntimeServiceURL(),
  runtimeSocket: getRuntimeSocketURL(),
})

export const defaultServiceServerId = 0
export const defaultSocketServerId = 0
export const serviceURL = endpoints.api
export const socketURL = endpoints.socket

export const DEFAULT_SETTINGS = {
  disableBeforeInput: false,
  emptyEditor: isDev,
  hasLinkAttributes: false,
  isAutocomplete: false,
  isCharLimit: false,
  isCharLimitUtf8: false,
  isCodeHighlighted: true,
  isCodeShiki: false,
  isCollab: false,
  isMaxLength: false,
  isRichText: true,
  listStrictIndent: false,
  measureTypingPerf: false,
  selectionAlwaysOnDisplay: false,
  shouldAllowHighlightingWithBrackets: false,
  shouldPreserveNewLinesInMarkdown: false,
  shouldUseLexicalContextMenu: false,
  showNestedEditorTreeView: false,
  showTableOfContents: false,
  showTreeView: true,
  tableCellBackgroundColor: true,
  tableCellMerge: true,
  tableHorizontalScroll: true,
  useCollabV2: false,
  blurPhotos: true,
  pushNotifications: true,
  emailNotifications: false,
  messageNotifications: true,
  matchNotifications: true,
  showOnlineStatus: true,
  showDockTips: true,
} as const;

// These are mutated in setupEnv
export const INITIAL_SETTINGS: Record<SettingName, boolean> = {
  ...DEFAULT_SETTINGS,
};

export type SettingName = keyof typeof DEFAULT_SETTINGS;

export type Settings = typeof INITIAL_SETTINGS; 
