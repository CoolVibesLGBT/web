import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, Copy, ExternalLink, Link2, Wallet } from 'lucide-react'
import { FormField, GroupedSection, ListRow, Sheet } from '@/components/ui/Interface'
import { DEFAULT_TOKEN_SYMBOL } from '@/constants/constants'
import useClipboard from '@/hooks/useClipboard'
import { getLanguageTag } from '@/i18n/language'
import { api, type DepositOptions, type DepositResult } from '@/services/api'
import { amountText, tipHundredths } from '@/services/wallet'

export default function WalletDeposit({ options, balance, onClose }: {
  options: DepositOptions
  balance: string
  onClose: () => void
}) {
  const { t, i18n } = useTranslation('common')
  const clipboard = useClipboard()
  const [checkout, setCheckout] = useState(!options.asset)
  const [amount, setAmount] = useState('')
  const [result, setResult] = useState<DepositResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const [expired, setExpired] = useState(false)
  const attempt = useRef<{ amount: string; key: string } | null>(null)
  const request = useRef<AbortController | null>(null)
  const cents = tipHundredths(amount.trim().replace(',', '.'))
  const total = amountText(cents * BigInt(options.units))
  const valid = cents > 0n && total.split('.')[0].length <= 20
  const rate = (unit: string, value: number) => <bdi dir="ltr">1 {unit} = {value} {DEFAULT_TOKEN_SYMBOL}</bdi>

  useEffect(() => () => request.current?.abort(), [])
  useEffect(() => {
    if (!result || !('url' in result)) return
    const deadline = Date.parse(result.expires_at)
    const check = () => setExpired(Date.now() >= deadline)
    const timer = window.setTimeout(check, Math.max(0, deadline - Date.now()) + 1)
    document.addEventListener('visibilitychange', check)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [result])

  const create = async (method: 'address' | 'checkout') => {
    if (request.current || (method === 'checkout' && !valid)) return
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    setFailed(false)
    try {
      const value = amountText(cents)
      if (method === 'checkout' && attempt.current?.amount !== value) {
        attempt.current = { amount: value, key: crypto.randomUUID() }
      }
      const target = await api.walletDeposit(method === 'address' ? { method } : {
        method, amount: value, idempotency_key: attempt.current!.key,
      }, options, controller.signal)
      if (!controller.signal.aborted) setResult(target)
    } catch {
      if (!controller.signal.aborted) setFailed(true)
    } finally {
      request.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }
  const value = result && ('url' in result ? result.url : result.address)
  return (
    <Sheet isOpen onClose={onClose} title={t('wallet.deposit')}>
      <div className="cv-wallet-deposit" aria-busy={busy}>
        <p aria-live="polite">{t('wallet.available_balance')} <bdi dir="ltr">{balance} {DEFAULT_TOKEN_SYMBOL}</bdi></p>
        {busy && <p role="status">{t('wallet.processing')}</p>}
        {failed && <p role="alert">{t('wallet.deposit_error_message')}</p>}
        {!result && !checkout && !busy && options.asset && (
          <GroupedSection>
            <ListRow icon={<Link2 />} title={t('wallet.payment_link')} description={rate(options.currency, options.units)}
              onClick={() => { setFailed(false); setCheckout(true) }} />
            <ListRow icon={<Wallet />} title={t('wallet.deposit_address')} description={rate(options.asset, options.asset_units!)}
              onClick={() => void create('address')} />
          </GroupedSection>
        )}
        {!result && checkout && (
          <form onSubmit={event => { event.preventDefault(); void create('checkout') }}>
            <FormField label={t('wallet.amount') + ' (' + options.currency + ')'}>
              <input type="text" inputMode="decimal" dir="ltr" autoComplete="off" maxLength={23}
                value={amount} disabled={busy} onChange={e => { setAmount(e.target.value); setFailed(false) }} />
            </FormField>
            <p>{rate(options.currency, options.units)}</p>
            {valid && <p><bdi dir="ltr">{amountText(cents)} {options.currency} → {total} {DEFAULT_TOKEN_SYMBOL}</bdi></p>}
            <button type="submit" className="cv-btn cv-btn-primary" disabled={!valid || busy}>{t('wallet.create_link')}</button>
          </form>
        )}
        {result && 'address' in result && (
          <>
            <p><bdi dir="ltr">{options.asset} · {result.chain} ({options.chain_id})</bdi></p>
            {options.token && <code dir="ltr">{options.token}</code>}
            <p>{rate(options.asset!, options.asset_units!)}</p>
            <p>{t('wallet.deposit_warning').replace('{currency}', options.asset + ' (' + result.chain + ')')}</p>
          </>
        )}
        {result && 'url' in result && (
          <>
            <p><bdi dir="ltr">{amountText(cents)} {options.currency} → {total} {DEFAULT_TOKEN_SYMBOL}</bdi></p>
            <p>{t('wallet.expires')} <time dateTime={result.expires_at}>{new Date(result.expires_at).toLocaleString(getLanguageTag(i18n.language))}</time></p>
            {!expired && <a className="cv-btn cv-btn-primary" href={result.url} target="_blank" rel="noopener noreferrer">
              <ExternalLink aria-hidden="true" />{t('wallet.proceed_to_payment')}
            </a>}
          </>
        )}
        {value && !expired && <>
          <FormField label={t(checkout ? 'wallet.payment_link' : 'wallet.deposit_address')}>
            <input dir="ltr" readOnly value={value} onClick={e => e.currentTarget.select()} />
          </FormField>
          <button type="button" className="cv-btn cv-btn-secondary" onClick={() => void clipboard.copy(value)}>
            {clipboard.status === 'copied' ? <Check /> : <Copy />}{t(clipboard.status === 'copied' ? 'chat_actions.copied' : 'chat_actions.copy')}
          </button>
          {clipboard.status === 'failed' && <p role="alert">{t('chat_actions.copy_failed')}</p>}
          <p>{t('wallet.after_confirmation')}</p>
        </>}
        {expired && <p role="status">{t('wallet.link_expired')}</p>}
      </div>
    </Sheet>
  )
}
