import { useEffect, useRef } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { getVscodeExtensionConfig } from '@/platform/runtime'

// Never run a recording script in the SPA. Only public acquisition screens can
// emit these fixed counters. No event data comes from forms, users or URLs.
type Counter = 'signup_opened' | 'signup_submitted' | 'signup_completed' | 'signup_failed'

export function countPublicEvent(event?: Counter) {
  void sendCounter(event).catch(() => {})
}

async function sendCounter(event?: Counter) {
  if (!import.meta.env.PROD || typeof window === 'undefined' || window.location.origin !== 'https://coolvibes.gay') return
  if (getVscodeExtensionConfig() || navigator.doNotTrack === '1' ||
    (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl) return
  const path = window.location.pathname
  const pathname = path === '/landing' ? '/' : path
  if (pathname !== '/' && pathname !== '/places') return
  const payload = {
    site_id: '97869b2bbfde',
    hostname: 'coolvibes.gay',
    pathname,
    ...(event ? { type: 'custom_event', event_name: event } : { type: 'pageview' }),
  }
  // Measurement must never block registration or turn a real success into an error.
  await fetch('https://analytics.researchcave.com/api/track', {
    method: 'POST',
    body: JSON.stringify(payload),
    headers: { 'Content-Type': 'application/json' },
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    keepalive: true,
    redirect: 'error',
  })
}

export function usePublicMetrics() {
  const { isAuthenticated, isAuthReady } = useAuth()
  const sent = useRef(false)
  useEffect(() => {
    if (!isAuthReady || isAuthenticated || sent.current) return
    sent.current = true
    countPublicEvent()
  }, [isAuthReady, isAuthenticated])
}
