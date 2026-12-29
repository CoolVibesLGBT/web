import React, { createContext, useContext, useState, useEffect, useSyncExternalStore, ReactNode } from 'react'
import type { User } from '@/interfaces/user'
import { api } from '@/services/api'
import { retireBrowserNotifications } from '@/services/browserNotifications'
import {
  currentCredential, forgetCredential, saveCredential, serverCredential, subscribeToCredential,
  validSessionUser, type Credential
} from '@/services/browserSession'

interface AuthContextType {
  user: User | null
  isAuthenticated: boolean
  isAuthReady: boolean
  restoreFailed: boolean
  retryAuthentication: () => void
  token: string | null
  login: (token: string, user: User) => void
  logout: () => void
  updateUser: (userData: Partial<User>) => void
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const credential = useSyncExternalStore(subscribeToCredential, currentCredential, serverCredential)
  const [verified, setVerified] = useState<{ credential: Credential; user: User } | null>(null)
  const [failed, setFailed] = useState<Credential | null>(null)
  const retryAuthentication = React.useCallback(() => setFailed(null), [])
  const user = verified?.credential === credential ? verified.user : null
  const restoreFailed = failed === credential && !!credential.token && !user
  const token = user ? credential.token : null

  useEffect(() => {
    if (!credential.token) {
      setVerified(null)
      setFailed(null)
      return
    }
    if (user) return
    if (restoreFailed) {
      window.addEventListener('online', retryAuthentication)
      return () => window.removeEventListener('online', retryAuthentication)
    }
    const controller = new AbortController()
    const active = () => !controller.signal.aborted && currentCredential() === credential
    void api.getUserInfo(controller.signal).then(response => {
      if (!active()) return
      const account = response?.user ?? response
      if (validSessionUser(account)) setVerified({ credential, user: account })
      else setFailed(credential)
    }).catch(() => {
      // The API client clears the exact rejected credential on a 401.
      // Preserve it for retry after a timeout, offline launch or outage.
      if (active()) setFailed(credential)
    })
    return () => controller.abort()
  }, [credential, user, restoreFailed, retryAuthentication])

  const login = React.useCallback((token: string, user: User) => {
    if (typeof token !== 'string' || !validSessionUser(user)) throw new Error('Invalid login response')
    setVerified({ credential: saveCredential(token), user })
    setFailed(null)
  }, [])

  const logout = React.useCallback(() => {
    if (credential !== currentCredential()) return
    // Capture the outgoing token before detaching the UI and socket. Local
    // sign-out still works offline and never resends a new account's token.
    if (credential.token) void api.logout().catch(() => {})
    forgetCredential(credential)
    void retireBrowserNotifications().catch(() => {})
    setVerified(null)
    setFailed(null)
  }, [credential])

  const updateUser = React.useCallback((data: Partial<User>) => {
    setVerified(prev => {
      if (!prev || prev.credential !== credential || currentCredential() !== credential) return prev
      if (data.public_id != null && String(data.public_id) !== String(prev.user.public_id)) return prev
      if (data.id != null && String(data.id) !== String(prev.user.id)) return prev
      return { credential, user: { ...prev.user, ...data } }
    })
  }, [credential])

  const contextValue = React.useMemo(() => ({
    user, token, isAuthenticated: !!user && !!token, isAuthReady: !credential.token || !!user,
    restoreFailed, retryAuthentication, login, logout, updateUser,
  }), [user, token, credential, restoreFailed, retryAuthentication, login, logout, updateUser])

  return <AuthContext.Provider value={contextValue}>{children}</AuthContext.Provider>
}

export const useAuth = () => {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used within AuthProvider')
  return context
}
