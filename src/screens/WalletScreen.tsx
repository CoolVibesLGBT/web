import './wallet.css'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowDownLeft, ArrowUpRight, RefreshCw, Wallet } from 'lucide-react'
import { Virtuoso } from 'react-virtuoso'
import { GroupedSection, ListRow, NavigationBar, usePageBack } from '@/components/ui/Interface'
import AnimatedEmptyState from '@/components/ui/AnimatedEmptyState'
import ViewTabs from '@/components/ui/ViewTabs'
import WalletDeposit from './WalletDeposit'
import WalletWithdrawal from './WalletWithdrawal'
import { withdrawalLabel } from '@/services/wallet'
import useWalletRefresh from '@/hooks/useWalletRefresh'
import { api, type DepositOptions, type WithdrawalOptions, type WalletEntry } from '@/services/api'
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
  const [split, setSplit] = useState<{ cash: string; promo: string } | null>(null)
  const [entries, setEntries] = useState<WalletEntry[]>([])
  const [next, setNext] = useState<string | null>(null)
  const [busy, setBusy] = useState(true)
  const [failure, setFailure] = useState<{ cursor: string | null } | null>(null)
  const [options, setOptions] = useState<DepositOptions | null>(null)
  const [withdrawals, setWithdrawals] = useState<WithdrawalOptions | null>(null)
  const [withdrawOpen, setWithdrawOpen] = useState(false)
  const [depositOpen, setDepositOpen] = useState(false)
  const generation = useRef(0)
  const queued = useRef(false)
  const firstId = useRef<string | undefined>(undefined)
  const inFlight = useRef(false)
  const [scrollParent, setScrollParent] = useState<HTMLDivElement | null>(null)
  const load = useCallback(async function fetchPage(cursor: string | null = null, silent = false): Promise<void> {
    if (inFlight.current) {
      if (silent) queued.current = true
      return
    }
    const request = ++generation.current
    inFlight.current = true
    if (!silent) {
      setBusy(true)
      setFailure(null)
    }
    try {
      const page = await api.walletTransactions(cursor)
      if (request !== generation.current) return
      setBalance(page.balance)
      setSplit(page.withdrawable && page.promotional ? { cash: page.withdrawable, promo: page.promotional } : null)
      if (!cursor) {
        setOptions(page.deposits ?? null)
        setWithdrawals(page.withdrawals ?? null)
        if (!page.withdrawals) setWithdrawOpen(false)
        if (!page.deposits) setDepositOpen(false)
      }
      const anchor = firstId.current
      const overlap = silent && anchor && page.transactions.some(item => item.id === anchor)
      if (!cursor) firstId.current = page.transactions[0]?.id
      setEntries(previous => {
        const recent = new Map(page.transactions.map(item => [item.id, item]))
        if (cursor) return [...previous, ...page.transactions.filter(item => !previous.some(existing => existing.id === item.id))]
        if (!overlap) return page.transactions
        return [...page.transactions, ...previous.filter(item => !recent.has(item.id))]
      })
      if (!overlap) setNext(page.cursor?.next && page.cursor.next !== cursor ? page.cursor.next : null)
      setFailure(previous => silent && previous?.cursor ? previous : null)
    } catch {
      if (!silent && request === generation.current) setFailure({ cursor })
    } finally {
      if (request === generation.current) {
        setBusy(false)
        inFlight.current = false
        if (queued.current) {
          queued.current = false
          void fetchPage(null, true)
        }
      }
    }
  }, [])

  useEffect(() => {
    void load()
    return () => {
      generation.current++
      inFlight.current = false
      queued.current = false
    }
  }, [load])

  const refresh = useCallback(() => { void load(null, true) }, [load])
  useWalletRefresh(balance !== null, refresh, depositOpen || withdrawOpen)

  const row = (entry: WalletEntry) => (
    <ListRow
      icon={entry.incoming ? <ArrowDownLeft /> : <ArrowUpRight />}
      title={t(`wallet.${entry.kind}`)}
      description={<>{entry.kind === 'withdrawal' && entry.status && <>{t(withdrawalLabel(entry.status))} · </>}{new Date(entry.created_at).toLocaleString(getLanguageTag(i18n.language))}</>}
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
              <p>{t(split ? 'wallet.balance' : 'wallet.available_balance')}</p>
              <h2 dir="ltr" aria-live="polite">{balance}</h2>
              {split && <>
                <p>{t('wallet.cash')} <bdi dir="ltr">{split.cash}</bdi></p>
                <p>{t('wallet.promo')} <bdi dir="ltr">{split.promo}</bdi></p>
              </>}
            </div>
          </section>
          {options || withdrawals
            ? <GroupedSection>
              {options && <ListRow icon={<ArrowDownLeft />} title={t('wallet.deposit')} onClick={() => setDepositOpen(true)} />}
              {withdrawals && <ListRow icon={<ArrowUpRight />} title={t('wallet.withdraw')} onClick={() => setWithdrawOpen(true)} />}
            </GroupedSection>
            : <p className="cv-wallet-unavailable">{t('wallet.transfers_unavailable')}</p>}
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
      {withdrawOpen && withdrawals && split && (
        <WalletWithdrawal key={withdrawals.quote} options={withdrawals} balance={split.cash} entries={entries}
          refresh={refresh} onClose={() => { setWithdrawOpen(false); refresh() }} />
      )}
      {depositOpen && options && balance !== null && (
        <WalletDeposit key={JSON.stringify(options)} options={options} balance={balance}
          onClose={() => { setDepositOpen(false); refresh() }} />
      )}
    </div>
  )
}
