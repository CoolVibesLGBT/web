import { publicId } from '../helpers/publicId'

// Balances are PostgreSQL numeric(38,18). A JS number cannot represent them
// reliably. The picker offers hundredths, rounding available funds down.
export function walletAmount(value: unknown): value is string {
  return typeof value === 'string' && /^(?:0|[1-9]\d{0,19})(?:\.\d{1,18})?$/.test(value)
}

export function hundredths(value: string): bigint {
  if (!walletAmount(value)) throw new Error('Invalid wallet balance')
  const [whole, fraction = ''] = value.split('.')
  return BigInt(whole) * 100n + BigInt((fraction + '00').slice(0, 2))
}

export function amountText(value: bigint): string {
  if (value < 0n) throw new Error('Invalid tip amount')
  const fraction = String(value % 100n).padStart(2, '0').replace(/0+$/, '')
  return String(value / 100n) + (fraction ? '.' + fraction : '')
}

export function tipHundredths(input: string): bigint {
  if (!/^(?:\d{1,20}(?:\.\d{0,2})?|\.\d{1,2})$/.test(input)) return 0n
  const [integer, decimal] = input.split('.')
  return hundredths(String(BigInt(integer || '0')) + (decimal ? '.' + decimal : ''))
}

export type WithdrawalStatus = 'submitting' | 'pending' | 'processing' | 'review' | 'finalized' | 'failed' | 'rejected'

export function validWithdrawalStatus(value: unknown): value is WithdrawalStatus {
  return typeof value === 'string' && ['submitting', 'pending', 'processing', 'review', 'finalized', 'failed', 'rejected'].includes(value)
}

export function withdrawalLabel(status: WithdrawalStatus) {
  if (status === 'failed' || status === 'rejected') return 'wallet.withdraw_refunded'
  if (status === 'review') return 'wallet.withdraw_review'
  if (status === 'finalized') return 'wallet.withdraw_finalized'
  if (status === 'processing' || status === 'submitting') return 'wallet.processing'
  return 'wallet.withdraw_pending'
}

export function scaledBalance(value: string): bigint {
  if (!walletAmount(value)) throw new Error('Invalid balance')
  const [whole, fraction = ''] = value.split('.')
  return BigInt(whole + fraction.padEnd(18, '0'))
}

export function withdrawalCost(amount: string, units: number, decimals: number) {
  if (!walletAmount(amount) || (amount.split('.')[1]?.length ?? 0) > decimals ||
      !Number.isSafeInteger(units) || units < 1) return null
  const cost = scaledBalance(amount) * BigInt(units)
  if (cost === 0n || cost >= 10n ** 38n) return null
  const digits = String(cost).padStart(19, '0')
  const fraction = digits.slice(-18).replace(/0+$/, '')
  return digits.slice(0, -18) + (fraction ? '.' + fraction : '')
}

interface Attempt {
  key: string
  sending: boolean
}

// A retry after a timeout or an incomplete receipt must reuse its original
// key even if the feed row was virtualized away and mounted again.
const attempts = new WeakMap<object, Map<string, Attempt>>()

export async function submitTip(
  session: object,
  postId: string,
  amount: string,
  send: (key: string) => Promise<unknown>,
): Promise<string> {
  if (!publicId(postId) || !walletAmount(amount) || hundredths(amount) < 1n ||
    amountText(hundredths(amount)) !== amount) throw new Error('Invalid tip')
  const ledger = attempts.get(session) ?? new Map<string, Attempt>()
  attempts.set(session, ledger)
  const intent = `${postId}:${amount}`
  let attempt = ledger.get(intent)
  if (attempt?.sending) throw new Error('Transfer already pending')
  if (!attempt) {
    const bytes = crypto.getRandomValues(new Uint8Array(16))
    attempt = { key: Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join(''), sending: false }
    ledger.set(intent, attempt)
  }
  attempt.sending = true
  try {
    const receipt = await send(attempt.key) as Record<string, unknown> | null
    if (receipt?.idempotency_key !== attempt.key || receipt.post_id !== postId || receipt.amount !== amount ||
        !walletAmount(receipt.balance)) throw new Error('Missing tip confirmation')
    ledger.delete(intent)
    return receipt.balance
  } finally {
    attempt.sending = false
  }
}
