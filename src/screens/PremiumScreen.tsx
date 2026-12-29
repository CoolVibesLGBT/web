import './premium.css'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, Compass, CreditCard, Crown, RefreshCw, Users, Video } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { GroupedSection, ListRow, NavigationBar, usePageBack } from '@/components/ui/Interface'
import { useAuth } from '@/contexts/AuthContext'
import { usePremiumAccess } from '@/hooks/usePremiumAccess'
import { api, type PremiumStatus } from '@/services/api'

const plans = { monthly: 'US$11.99', yearly: 'US$89.99' } as const
type BillingCycle = keyof typeof plans

export default function PremiumScreen() {
  const { user } = useAuth()
  return <AccountPremium key={user?.public_id ?? user?.id} />
}

function AccountPremium() {
  const { t } = useTranslation('common')
  const goBack = usePageBack()
  const { updateUser } = useAuth()
  const { premiumFeatureEnabled, isPremiumUser } = usePremiumAccess()
  const [billingCycle, setBillingCycle] = useState<BillingCycle>('yearly')
  const [status, setStatus] = useState<PremiumStatus | null>(null)
  const [busy, setBusy] = useState(premiumFeatureEnabled)
  const [failed, setFailed] = useState(false)
  const request = useRef<AbortController | null>(null)
  const returned = new URLSearchParams(window.location.search).get('checkout') === 'return'

  const refresh = useCallback(async () => {
    if (!premiumFeatureEnabled) return
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    setFailed(false)
    setStatus(null)
    try {
      const result = await api.premiumStatus(controller.signal)
      if (controller.signal.aborted) return
      setStatus(result)
      if (result.available) updateUser({ is_premium: result.active })
    } catch {
      if (!controller.signal.aborted) setFailed(true)
    } finally {
      if (!controller.signal.aborted) setBusy(false)
    }
  }, [premiumFeatureEnabled, updateUser])

  useEffect(() => {
    void refresh()
    const onRestore = (event: PageTransitionEvent) => {
      if (event.persisted) void refresh()
    }
    window.addEventListener('pageshow', onRestore)
    return () => {
      request.current?.abort()
      window.removeEventListener('pageshow', onRestore)
    }
  }, [refresh])

  const active = status?.available ? status.active : isPremiumUser
  const pending = returned && status?.available && !active && !status.manage
  const canSubscribe = status?.available && !status.manage && !active && !pending

  async function openBilling() {
    if (busy || failed || !status?.available || (!canSubscribe && !status.manage)) return
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    try {
      const url = await api.premiumLink(status.manage ? 'portal' : billingCycle, controller.signal)
      if (!controller.signal.aborted) window.location.assign(url)
    } catch {
      if (!controller.signal.aborted) {
        setFailed(true)
        setBusy(false)
      }
    }
  }

  return (
    <div className="skyline-page-scroll cv-premium-page">
      <NavigationBar title={t('premium.badge')} onBack={goBack} actions={premiumFeatureEnabled &&
        <button type="button" className="cv-icon-button" aria-label={t('nearby.refresh')} disabled={busy} onClick={() => void refresh()}>
          <RefreshCw aria-hidden="true" />
        </button>
      } />
      <main aria-busy={busy}>
        <section className="cv-premium-intro">
          <Crown aria-hidden="true" />
          <h2>{active ? t('premium.active_member') : t('premium.title')}</h2>
        </section>
        {failed ? (
          <div role="alert">
            <p>{t('chat_actions.action_failed')}</p>
            <button type="button" className="cv-btn cv-btn-secondary" onClick={() => void refresh()}>{t('nearby.try_again')}</button>
          </div>
        ) : !premiumFeatureEnabled || status?.available === false ? (
          <p role="status">{t('premium.disabled_title')} · {t('premium.disabled_description')}</p>
        ) : !status ? (
          <p role="status">{t('loading')}</p>
        ) : pending ? (
          <p role="status">{t('premium.pending')}</p>
        ) : (
          <>
            {canSubscribe && (
              <GroupedSection title={t('premium.badge')} footer={t('premium.note')}>
                {(['monthly', 'yearly'] as const).map(cycle => (
                  <ListRow key={cycle} title={t(`premium.${cycle}`)} value={<bdi dir="ltr">{plans[cycle]}</bdi>}
                    selected={billingCycle === cycle} onClick={() => { if (!busy) setBillingCycle(cycle) }}
                    accessory={<span className="cv-plan-check">{billingCycle === cycle && <Check aria-hidden="true" />}</span>} />
                ))}
              </GroupedSection>
            )}
            {(canSubscribe || status.manage) && (
              <button type="button" className="cv-btn cv-btn-primary" disabled={busy} onClick={() => void openBilling()}>
                <CreditCard aria-hidden="true" />
                {busy ? t('loading') : status.manage ? t('premium.manage') : t('premium.checkout')}
              </button>
            )}
          </>
        )}
        {premiumFeatureEnabled && (
          <GroupedSection title={t('premium.whats_included')}>
            <ListRow icon={<Video />} title={t('premium.live_create_highlight_1')} description={t('premium.live_create_highlight_2')} />
            <ListRow icon={<Compass />} title={t('premium.nearby_highlight_1')} />
            <ListRow icon={<Users />} title={t('premium.profile_engagements_highlight_1')} />
          </GroupedSection>
        )}
      </main>
    </div>
  )
}
