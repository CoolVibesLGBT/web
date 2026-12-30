import { useEffect, useRef, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { getLanguageTag } from '@/i18n/language'
import { useTranslation } from 'react-i18next'
import { FormField, Sheet } from '@/components/ui/Interface'
import { DEFAULT_TOKEN_SYMBOL } from '@/constants/constants'
import { api, type WalletStep, type WalletEntry, type WithdrawalOptions } from '@/services/api'
import { currentCredential } from '@/services/browserSession'
import { scaledBalance, withdrawalCost, withdrawalLabel, type WithdrawalStatus } from '@/services/wallet'

// Keep only unresolved intents, scoped to the credential that authorized them.
// A timeout can happen after Core has already reserved the amount.
const unresolved = new WeakMap<object, Map<string, string>>()

export default function WalletWithdrawal({ options, balance, entries, onClose, refresh }: {
  options: WithdrawalOptions
  balance: string
  entries: WalletEntry[]
  onClose: () => void
  refresh: () => void
}) {
  const { t, i18n } = useTranslation('common')
  const [input, setInput] = useState('')
  const [address, setAddress] = useState('')
  const [step, setStep] = useState<WalletStep | null>(null)
  const [password, setPassword] = useState('')
  const [otp, setOtp] = useState('')
  const requestKey = useRef('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [receipt, setReceipt] = useState<{ id: string; status: WithdrawalStatus } | null>(null)
  const lock = useRef(false)
  const amount = input.trim().replace(',', '.')
  const cost = withdrawalCost(amount, options.units, options.decimals)
  const insufficient = cost !== null && scaledBalance(cost) > scaledBalance(balance)
  const destination = address.trim()
  const validAddress = ['tron', 'tron-testnet', 'bitcoin', 'solana'].includes(options.chain)
    ? /^[A-Za-z0-9]{14,128}$/.test(destination)
    : /^0x[0-9a-fA-F]{40}$/.test(destination) && !/^0x0{40}$/.test(destination)
  const valid = !!cost && validAddress && destination !== options.token
  const status = receipt && (entries.find(item => item.id === receipt.id)?.status ?? receipt.status)
  const retrying = error === 'wallet.withdraw_unknown'
  const phase = step?.state
  const review = phase === 'new_address' || phase === 'waiting' || phase === 'challenge'
  const needsOTP = phase === 'activate' || phase === 'new_address' || phase === 'challenge'
  const blocked = phase === 'locked'
  const overLimit = !!step && cost !== null && scaledBalance(cost) > scaledBalance(step.remaining)

  useEffect(() => {
    const controller = new AbortController()
    api.walletSecurity('status', {}, controller.signal).then(result => {
      if (!controller.signal.aborted) setStep(result)
    }).catch(() => {
      if (!controller.signal.aborted) setError('wallet.unavailable')
    })
    return () => controller.abort()
  }, [])

  useEffect(() => {
    if (!step?.until || status || busy || retrying || (phase !== 'activate' && phase !== 'challenge')) return
    const timer = window.setTimeout(() => {
      setStep({ ...step, state: phase === 'activate' ? 'setup' : 'ready', uri: undefined, challenge: undefined, until: undefined })
      setOtp('')
      setError('wallet.proof_expired')
    }, Math.max(0, Date.parse(step.until) - Date.now()))
    return () => window.clearTimeout(timer)
  }, [busy, phase, retrying, status, step])

  const disabled = busy || (!step && !error) || (phase === 'setup' && !password)
    || (needsOTP && !retrying && !/^\d{6}$/.test(otp))
    || ((phase === 'ready' || review) && !retrying && (!valid || insufficient || overLimit))

  const submit = async () => {
    if (disabled || lock.current || receipt) return
    lock.current = true
    setBusy(true)
    setError('')
    const session = currentCredential()
    const attempts = unresolved.get(session) ?? new Map<string, string>()
    unresolved.set(session, attempts)
    const intent = JSON.stringify([options.quote, destination, cost])
    const paying = phase === 'challenge'
    try {
      if (paying && step?.challenge) {
        const key = requestKey.current
        attempts.set(intent, key)
        // After a timeout only look up an existing reservation. Never retain or resend the OTP.
        const result = await api.walletWithdraw(destination, amount, options, key, retrying ? '' : step.challenge, retrying ? '' : otp)
        attempts.delete(intent)
        if (session === currentCredential()) setReceipt(result)
        return
      }
      let next: WalletStep
      if (!step || blocked) next = await api.walletSecurity('status')
      else if (phase === 'setup') next = await api.walletSecurity('enroll', { password })
      else if (phase === 'activate') next = await api.walletSecurity('activate', { otp })
      else {
        if (!review) requestKey.current = attempts.get(intent) ?? crypto.randomUUID()
        next = await api.walletSecurity(phase === 'new_address' ? 'register' : 'prepare', {
          address: destination, amount, quote: options.quote, idempotency_key: requestKey.current,
          ...(phase === 'new_address' ? { otp } : {}),
        })
      }
      if (session !== currentCredential()) return
      if (next.state === 'invalid') setError('wallet.invalid_proof')
      else if (next.state === 'funds' || next.state === 'limit') {
        setStep({ ...next, state: 'ready' })
        setError(next.state === 'funds' ? 'tips.insufficient' : 'wallet.limit')
      } else {
        if (next.state === 'setup' && phase === 'activate') setError('wallet.proof_expired')
        setStep(next)
      }
    } catch (reason) {
      if (session !== currentCredential()) return
      const data = (reason as { response?: { data?: { code?: string; state?: string } } })?.response?.data
      if (data?.code === 'WALLET_GUARD') {
        if (data.state === 'invalid') setError('wallet.invalid_proof')
        else {
          setStep(null)
          setError(data.state === 'locked' ? 'wallet.locked'
            : data.state === 'limit' ? 'wallet.limit' : 'wallet.proof_expired')
        }
      } else if (paying && !['INSUFFICIENT_BALANCE', 'INVALID_INPUT', 'BILLING_CONFLICT'].includes(data?.code ?? '')) {
        setError('wallet.withdraw_unknown')
      } else {
        if (paying) setStep(null)
        setError(data?.code === 'INSUFFICIENT_BALANCE' ? 'tips.insufficient' : 'chat_actions.action_failed')
      }
    } finally {
      setPassword('')
      setOtp('')
      lock.current = false
      setBusy(false)
      if (paying && session === currentCredential()) refresh()
    }
  }

  return (
    <Sheet isOpen onClose={onClose} title={t('wallet.withdraw')}>
      <form className="cv-wallet-deposit" aria-busy={busy} onSubmit={event => { event.preventDefault(); void submit() }}>
        <p aria-live="polite">{t('wallet.cash')} <bdi dir="ltr">{balance} {DEFAULT_TOKEN_SYMBOL}</bdi></p>
        {step && !blocked && !status && <p>{t('wallet.daily')} <bdi dir="ltr">{step.remaining} / {step.daily_limit} {DEFAULT_TOKEN_SYMBOL}</bdi></p>}
        {phase === 'setup' && <>
          <p>{t('wallet.setup')}</p>
          <FormField label={t('auth.password')}>
            <input type="password" disabled={busy} autoComplete="current-password" value={password}
              onChange={event => { setPassword(event.target.value); setError('') }} />
          </FormField>
        </>}
        {step?.state === 'activate' && step.uri && <>
          <p>{t('wallet.scan')}</p>
          <QRCodeSVG className="cv-wallet-qr" value={step.uri} size={216} marginSize={4} />
          <details><summary>{t('wallet.setup')}</summary><code dir="ltr">{new URL(step.uri).searchParams.get('secret')}</code></details>
        </>}
        {(phase === 'ready' || review) && <>
          <p><bdi dir="ltr">{options.asset} · {options.chain} ({options.chain_id})</bdi></p>
          {options.token && <code dir="ltr">{options.token}</code>}
          {review ? <>
            <p>{t('wallet.withdraw_address')}</p>
            <code dir="ltr">{destination}</code>
            {!status && phase === 'challenge' && <p>{t('wallet.withdraw_notice')}</p>}
            {phase === 'new_address' && <p>{t('wallet.delay', { hours: step?.delay_hours })}</p>}
          </> : <>
            <FormField label={t('wallet.withdraw_address')}>
              <input type="text" dir="ltr" disabled={busy} autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={128}
                value={address} onChange={event => { setAddress(event.target.value); setError('') }} />
            </FormField>
            <FormField label={t('wallet.amount') + ' (' + options.asset + ')'}>
              <input type="text" dir="ltr" disabled={busy} autoComplete="off" inputMode="decimal" maxLength={39}
                value={input} onChange={event => { setInput(event.target.value); setError('') }} />
            </FormField>
            <p><bdi dir="ltr">1 {options.asset} = {options.units} {DEFAULT_TOKEN_SYMBOL}</bdi></p>
          </>}
          {cost && <bdi dir="ltr">{cost} {DEFAULT_TOKEN_SYMBOL} → {amount} {options.asset}</bdi>}
        </>}
        {status ? <>
          <p role="status">{t(withdrawalLabel(status))}</p>
          <button type="button" className="cv-btn cv-btn-secondary" onClick={onClose}>{t('wallet.close')}</button>
        </> : <>
          {blocked && <p role="alert">{t('wallet.locked')}</p>}
          {step?.until && !retrying && <p role="status">{t(phase === 'waiting' || phase === 'locked' ? 'wallet.available_after' : 'wallet.expires')}{' '}
            <time dateTime={step.until}>{new Date(step.until).toLocaleString(getLanguageTag(i18n.language))}</time></p>}
          {needsOTP && !retrying && <FormField label={t('wallet.otp')}>
            <input type="text" dir="ltr" disabled={busy} inputMode="numeric" autoComplete="one-time-code" maxLength={6}
              value={otp} onChange={event => { setOtp(event.target.value.replace(/[^0-9]/g, '')); setError('') }} />
          </FormField>}
          {error && <p role="alert">{t(error)}</p>}
          {phase === 'ready' && (insufficient || overLimit) && !error && !busy &&
            <p role="alert">{t(insufficient ? 'tips.insufficient' : 'wallet.limit')}</p>}
          <button type="submit" className="cv-btn cv-btn-primary" disabled={disabled}>
            {t(busy || (!step && !error) ? 'wallet.processing' : retrying || blocked || !step || phase === 'waiting' ? 'nearby.try_again'
              : phase === 'challenge' ? 'wallet.confirm_withdraw' : phase === 'new_address' ? 'wallet.register' : 'wallet.continue')}
          </button>
        </>}
      </form>
    </Sheet>
  )
}
