import { publicId } from '../helpers/publicId'
import type { User } from '@/interfaces/user'

export type Credential = Readonly<{ token: string | null }>
const storageKey = 'authToken'
const listeners = new Set<() => void>()
const anonymous: Credential = Object.freeze({ token: null })
let memoryOnly = false

function readStoredToken() {
  try {
    return typeof window === 'undefined' ? null : window.localStorage.getItem(storageKey)?.trim() || null
  } catch {
    memoryOnly = true
    return null
  }
}

let credential: Credential = Object.freeze({ token: readStoredToken() })

export const currentCredential = () => credential
export const serverCredential = () => anonymous

function publish(token: string | null) {
  if (token === credential.token) return credential
  credential = Object.freeze({ token })
  for (const notify of listeners) notify()
  return credential
}

function synchronize(event?: StorageEvent) {
  if (memoryOnly || (event && event.key !== storageKey && event.key !== null)) return
  // A later storage update may already have happened while the event waited.
  publish(readStoredToken())
}

export function subscribeToCredential(notify: () => void) {
  listeners.add(notify)
  if (listeners.size === 1) {
    window.addEventListener('storage', synchronize)
    synchronize()
  }
  return () => {
    listeners.delete(notify)
    if (listeners.size === 0) window.removeEventListener('storage', synchronize)
  }
}

export function saveCredential(token: string) {
  const value = token.trim()
  if (!value || /[\r\n]/.test(value)) throw new Error('Invalid session')
  try {
    window.localStorage.setItem(storageKey, value)
    memoryOnly = false
  } catch {
    memoryOnly = true
  }
  return publish(value)
}

export function forgetCredential(expected: Credential) {
  if (expected !== credential || !expected.token) return
  if (!memoryOnly) {
    const stored = readStoredToken()
    // Another tab may have signed in before our old API request completed.
    if (stored !== expected.token) {
      publish(stored)
      return
    }
    try { window.localStorage.removeItem(storageKey) } catch { memoryOnly = true }
  }
  publish(null)
}

export function validSessionUser(value: unknown): value is User {
  if (typeof value !== 'object' || !value) return false
  const user = value as Partial<User>
  const id = publicId(user.public_id)
  return id !== null && publicId(user.id) === id &&
    typeof user.username === 'string' && !!user.username.trim()
}

export function isSessionRejection(error: unknown, checkingAccount: boolean) {
  const response = (error as { response?: { status?: number; data?: unknown } } | null)?.response
  return response?.status === 401 && (checkingAccount || response.data === 'Invalid session')
}

export function validNewPassword(value: string) {
  const count = Array.from(value).length
  return !!value.trim() && count >= 8 && count <= 128
}
