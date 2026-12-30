import { useCallback, useEffect, useRef, useState } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { useLocation, useNavigate } from '@/router'
import { api } from '@/services/api'
import { currentCredential } from '@/services/browserSession'
import { publicId } from '@/helpers/publicId'
import { contactIds, contactTopics, isContactTopic, type ContactTopic } from './contacts'

export function useContactChat() {
  const { user } = useAuth()
  const viewer = user?.public_id ?? user?.id
  const navigate = useNavigate()
  const { pathname, search, state } = useLocation()
  const request = useRef<symbol | null>(null)
  const [pending, setPending] = useState<ContactTopic | null>(null)
  const [failed, setFailed] = useState<ContactTopic | null>(null)

  useEffect(() => {
    setPending(null)
    setFailed(null)
    return () => { request.current = null }
  }, [pathname])

  const open = useCallback(async (topic: ContactTopic) => {
    if (request.current) return
    const attempt = Symbol()
    const credential = currentCredential()
    const active = () => request.current === attempt && currentCredential() === credential
    request.current = attempt
    setFailed(null)
    setPending(topic)
    try {
      const account = contactTopics[topic]
      const id = contactIds[account]
      const from = publicId(viewer)
      if (!credential.token || !from || from === id) throw new Error('Invalid contact')
      const response = await api.fetchProfileByNickname(account)
      if (!active()) return
      const peer = response?.user
      if (peer?.username !== account || publicId(peer.public_id) !== id || publicId(peer.id) !== id) {
        throw new Error('Contact unavailable')
      }
      const state = await api.openPrivateChat({ public_id: id, username: account })
      if (!active()) return
      if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(state.openChat)) {
        throw new Error('Invalid conversation')
      }
      navigate('/messages', { state })
    } catch {
      if (active()) setFailed(topic)
    } finally {
      if (request.current === attempt) {
        request.current = null
        setPending(null)
      }
    }
  }, [viewer, navigate])

  // Signing in remounts the account-scoped app. Only carry a successful
  // sign-in's explicit button choice across that boundary, never URL data.
  const resumeAfterLogin = (topic: ContactTopic, sender: string) => {
    navigate(pathname + search, { replace: true, state: { contact: { topic, sender } } })
  }
  useEffect(() => {
    const intent = (state as { contact?: { topic: ContactTopic; sender: string } } | null)?.contact
    if (!intent || !viewer) return
    let active = true
    queueMicrotask(() => {
      if (!active) return
      navigate(pathname + search, { replace: true, state: {} })
      if (intent.sender === viewer && isContactTopic(intent.topic)) void open(intent.topic)
    })
    return () => { active = false }
  }, [state, viewer, pathname, search, navigate, open])

  return { open, pending, failed, resumeAfterLogin }
}
