import './wallet.css'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowDownLeft, ArrowUpRight, RefreshCw, Wallet } from 'lucide-react'
import { Virtuoso } from 'react-virtuoso'
import { GroupedSection, ListRow, NavigationBar, usePageBack } from '@/components/ui/Interface'
import AnimatedEmptyState from '@/components/ui/AnimatedEmptyState'
import ViewTabs from '@/components/ui/ViewTabs'
import { api, type WalletEntry } from '@/services/api'
import { getLanguageTag } from '@/i18n/language'
import { useAuth } from '@/contexts/AuthContext'

export default function WalletScreen() {
  const { user } = useAuth()
  return <AccountWallet key={user?.public_id ?? user?.id} />
}

function AccountWallet() {
  const { t, i18n } = useTranslation('common')
  const goBack = usePageBack()
  const [tab, setTab] = useState('overview')
  const [balance, setBalance] = useState<string | null>(null)
  const [entries, setEntries] = useState<WalletEntry[]>([])
  const [next, setNext] = useState<string | null>(null)
  const [busy, setBusy] = useState(true)
  const [failure, setFailure] = useState<{ cursor: string | null } | null>(null)
  const generation = useRef(0)
  const inFlight = useRef(false)
  const [scrollParent, setScrollParent] = useState<HTMLDivElement | null>(null)
  const load = useCallback(async (cursor: string | null = null) => {
    if (cursor && inFlight.current) return
    const request = ++generation.current
    inFlight.current = true
    setBusy(true)
    setFailure(null)
    try {
      const page = await api.walletTransactions(cursor)
      if (request !== generation.current) return
      setBalance(page.balance)
      setEntries(previous => {
        const byId = new Map((cursor ? previous : []).map(item => [item.id, item]))
        for (const entry of page.transactions) byId.set(entry.id, entry)
        return [...byId.values()]
      })
      setNext(page.cursor?.next && page.cursor.next !== cursor ? page.cursor.next : null)
    } catch {
      if (request === generation.current) setFailure({ cursor })
    } finally {
      if (request === generation.current) {
        setBusy(false)
        inFlight.current = false
      }
    }
  }, [])

  useEffect(() => {
    void load()
    return () => { generation.current++ }
  }, [load])

  const row = (entry: WalletEntry) => (
    <ListRow
      icon={entry.incoming ? <ArrowDownLeft /> : <ArrowUpRight />}
      title={t(`wallet.${entry.kind}`)}
      description={new Date(entry.created_at).toLocaleString(getLanguageTag(i18n.language))}
      value={<bdi dir="ltr" className="cv-wallet-amount">{entry.incoming ? '+' : '−'}{entry.amount}</bdi>}
    />
  )

  return (
    <div ref={setScrollParent} className="skyline-page-scroll cv-wallet-page">
      <NavigationBar title={t('wallet.title')} onBack={goBack} actions={
        <button type="button" className="cv-icon-button" aria-label={t('nearby.refresh')} disabled={busy} onClick={() => void load()}>
          <RefreshCw aria-hidden="true" />
        </button>
      } />
      <main className="cv-wallet-main" aria-busy={busy}>
        <ViewTabs items={[
          { id: 'overview', label: t('wallet.overview') },
          { id: 'history', label: t('wallet.history') },
        ]} activeId={tab} onSelect={setTab} label={t('wallet.title')} />
        {failure && <div className="cv-wallet-error" role="alert">
          {t('chat_actions.action_failed')}
          <button className="cv-btn cv-btn-secondary" type="button" onClick={() => void load(failure.cursor)}>
            {t('nearby.try_again')}
          </button>
        </div>}
        {balance !== null && tab === 'overview' && <>
          <section className="cv-wallet-balance-card">
            <Wallet aria-hidden="true" />
            <div>
              <p>{t('wallet.available_balance')}</p>
              <h2 dir="ltr">{balance}</h2>
            </div>
          </section>
          <p className="cv-wallet-unavailable">{t('wallet.transfers_unavailable')}</p>
        </>}
        {entries.length > 0 && tab === 'overview' && (
          <GroupedSection title={t('wallet.history')}>
            {entries.slice(0, 3).map(entry => <div key={entry.id}>{row(entry)}</div>)}
            {(entries.length > 3 || next) && <ListRow title={t('wallet.history')} onClick={() => setTab('history')} />}
          </GroupedSection>
        )}
        {entries.length > 0 && tab === 'history' && scrollParent && (
          <Virtuoso customScrollParent={scrollParent} data={entries}
            computeItemKey={(_, entry) => entry.id}
            className="cv-grouped-list"
            itemContent={(_, entry) => row(entry)}
            endReached={() => { if (next && !busy && !failure) void load(next) }}
          />
        )}
        {tab === 'history' && next && !failure && !busy && (
          <button className="cv-btn cv-btn-secondary" type="button" onClick={() => void load(next)}>{t('nearby.load_more')}</button>
        )}
        {busy && <p role="status">{t('loading')}</p>}
        {!busy && !failure && entries.length === 0 && <AnimatedEmptyState title={t('wallet.no_transactions')} compact />}
      </main>
    </div>
  )
}
