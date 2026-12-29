import { useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Flag } from 'lucide-react'
import { useApp } from '@/contexts/AppContext'
import { api } from '@/services/api'
import { FormField, Sheet } from './Interface'
import IllustratedIcon from './IllustratedIcon'

export type ReportableType = 'post' | 'user'
type Props = {
  type: ReportableType
  id: string | number
  onReportSuccess?: () => void
  onModalClose?: () => void
  className?: string
}

export default function ReportButton({ type, id, onReportSuccess, onModalClose, className }: Props) {
  const { t } = useTranslation('common')
  const { data, refresh, defaultLanguage } = useApp()
  const [open, setOpen] = useState(false)
  const [kind, setKind] = useState('')
  const [description, setDescription] = useState('')
  const [query, setQuery] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState(false)
  const [sent, setSent] = useState(false)
  const locked = useRef(false)
  const reasons = useMemo(() => (data?.report_kinds ?? [])
    .filter(row => typeof row.key === 'string' && row.key.trim())
    .map(row => ({
      key: row.key,
      order: row.display_order ?? 0,
      label: row.name?.[defaultLanguage] || row.name?.en || row.key,
    })).sort((a, b) => a.order - b.order), [data?.report_kinds, defaultLanguage])
  const search = query.trim().toLocaleLowerCase()
  const choices = reasons.filter(row => !search || (row.label + ' ' + row.key).toLocaleLowerCase().includes(search))
  const selected = reasons.find(row => row.key === kind)
  const length = Array.from(description.trim()).length

  function close() {
    if (locked.current) return
    setOpen(false)
    setKind('')
    setDescription('')
    setQuery('')
    setError(false)
    setSent(false)
    onModalClose?.()
  }

  async function submit() {
    if (locked.current || !selected || length > 4000 || sent) return
    locked.current = true
    setPending(true)
    setError(false)
    try {
      if (type === 'user') await api.handleUserReport(id, selected.key, description)
      else await api.handlePostReport(id, selected.key, description)
      setSent(true)
      onReportSuccess?.()
    } catch {
      setError(true)
    } finally {
      locked.current = false
      setPending(false)
    }
  }

  return <>
    <button type="button" className={className} aria-haspopup="dialog" onClick={event => {
      event.stopPropagation()
      setOpen(true)
    }}><Flag aria-hidden="true" className="size-5" /><span>{t('safety.report')}</span></button>
    {open && <Sheet isOpen onClose={close} title={t('safety.report')} hideCloseButton={pending}
      actions={sent
        ? <button type="button" className="cv-btn cv-btn-primary min-h-11" onClick={close}>{t('app.close')}</button>
        : selected && <button className="cv-btn cv-btn-primary min-h-11" type="button" aria-busy={pending}
          disabled={pending || length > 4000} onClick={submit}>{t('safety.report')}</button>}>
      {sent ? <p role="status" className="p-4">{t('safety.sent')}</p>
        : selected ? <div className="grid gap-3 p-4">
          <button type="button" className="cv-btn cv-btn-secondary min-h-11" disabled={pending}
            onClick={() => { setKind(''); setError(false) }}>{selected.label}</button>
          <FormField label={t('safety.details')} hint={length + ' / 4000'}
            error={length > 4000 ? length + ' / 4000' : undefined}>
            <textarea rows={5} disabled={pending} value={description} onChange={event => setDescription(event.target.value)} />
          </FormField>
          {error && <p role="alert">{t('chat_actions.action_failed')}</p>}
        </div>
        : <div className="grid gap-2 p-4">
          {reasons.length ? <>
            <FormField label={t('safety.reason')}>
              <input type="search" value={query} onChange={event => setQuery(event.target.value)} />
            </FormField>
            {!choices.length && <p role="status">{t('search.no_results')}</p>}
            {choices.map(row => <button key={row.key} type="button"
              className="flex min-h-11 items-center gap-3 rounded-xl p-2 text-start hover:bg-[var(--cv-list-hover)]"
              onClick={() => setKind(row.key)}>
              <IllustratedIcon name={'report-' + row.key} fallback="report-other" className="size-8" />
              <span>{row.label}</span>
            </button>)}
          </> : <>
            <p role="alert">{t('chat_actions.action_failed')}</p>
            <button type="button" className="cv-btn cv-btn-secondary min-h-11" disabled={pending}
              onClick={async () => {
                setPending(true)
                try { await refresh() } catch { setError(true) } finally { setPending(false) }
              }}>{t('nearby.try_again')}</button>
          </>}
        </div>}
    </Sheet>}
  </>
}
