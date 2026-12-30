import { useEffect } from 'react'
import { useSocket } from '@/contexts/SocketContext'

// The socket only signals that something changed. The authenticated wallet
// endpoint remains the source of both the balance and the transaction list.
export default function useWalletRefresh(enabled: boolean, refresh: () => void, watchingDeposit = false) {
  const { socket, connected } = useSocket()
  useEffect(() => {
    if (!enabled) return
    let pending: number | undefined
    const check = () => {
      if (document.hidden || pending !== undefined) return
      pending = window.setTimeout(() => {
        pending = undefined
        if (!document.hidden) refresh()
      }, 100)
    }
    socket?.on('wallet.changed', check)
    window.addEventListener('focus', check)
    window.addEventListener('pageshow', check)
    document.addEventListener('visibilitychange', check)
    if (connected) check()
    const timer = window.setInterval(check, watchingDeposit ? 5000 : connected ? 60000 : 15000)
    return () => {
      window.clearTimeout(pending)
      window.clearInterval(timer)
      socket?.off('wallet.changed', check)
      window.removeEventListener('focus', check)
      window.removeEventListener('pageshow', check)
      document.removeEventListener('visibilitychange', check)
    }
  }, [enabled, refresh, watchingDeposit, connected, socket])
}
