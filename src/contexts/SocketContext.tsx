import React, { createContext, useContext, useEffect, useState } from 'react'
import { io, type Socket } from 'socket.io-client'
import { defaultSocketServerId, socketURL } from '@/appSettings'
import { api } from '@/services/api'
import { currentCredential } from '@/services/browserSession'
import { useAuth } from './AuthContext'

interface SocketContextValue {
  socket: Socket | null
  connected: boolean
}

const SocketContext = createContext<SocketContextValue | undefined>(undefined)
const offline: SocketContextValue = { socket: null, connected: false }

export const useSocket = () => {
  const context = useContext(SocketContext)
  if (!context) throw new Error('useSocket must be used within a SocketProvider')
  return context
}

export const SocketProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { token, user } = useAuth()
  const [connection, setConnection] = useState<SocketContextValue & { owner: string } | null>(null)

  useEffect(() => {
    if (!token) {
      setConnection(null)
      return
    }
    const socket = io(socketURL[defaultSocketServerId], { autoConnect: false, auth: { token } })
    let stopped = false
    let retry: number | undefined
    const active = () => !stopped && currentCredential().token === token
    const status = (connected: boolean) => {
      if (active()) setConnection({ socket, connected, owner: token })
    }
    const acknowledge = (result?: { success?: boolean }) => {
      if (!active()) return
      status(result?.success === true)
      if (retry !== undefined) window.clearTimeout(retry)
      if (result?.success === true) return
      // A temporary socket outage must not discard an otherwise valid login.
      // Only an authenticated API rejection invalidates the credential.
      void api.getUserInfo().catch(() => {})
      retry = window.setTimeout(() => {
        if (active() && socket.connected) socket.emit('auth', token)
      }, 15_000)
    }
    const disconnected = () => {
      if (retry !== undefined) window.clearTimeout(retry)
      status(false)
    }
    socket.on('auth:ack', acknowledge)
    socket.on('disconnect', disconnected)
    status(false)
    socket.connect()
    return () => {
      stopped = true
      if (retry !== undefined) window.clearTimeout(retry)
      socket.off('auth:ack', acknowledge)
      socket.off('disconnect', disconnected)
      socket.disconnect()
    }
  }, [token])

  const value = React.useMemo(() => connection?.owner === token
    ? { socket: connection.socket, connected: connection.connected }
    : offline, [connection, token])

  return (
    <SocketContext.Provider value={value} key={user?.public_id ?? 'guest'}>
      {children}
    </SocketContext.Provider>
  )
}
