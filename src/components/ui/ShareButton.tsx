import { cloneElement, useState, type MouseEvent, type ReactElement } from 'react'
import { createPortal } from 'react-dom'
import { Check, Copy, Share2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import useClipboard from '@/hooks/useClipboard'
import { FormField, GroupedSection, ListRow, Sheet } from './Interface'

interface ShareButtonProps {
  url: string
  title?: string
  trigger: ReactElement<{ onClick?: (event: MouseEvent) => void }>
}

export default function ShareButton({ url, title, trigger }: ShareButtonProps) {
  const { t } = useTranslation('common')
  const [open, setOpen] = useState(false)
  const [shareFailed, setShareFailed] = useState(false)
  const clipboard = useClipboard()

  const share = async () => {
    try {
      await navigator.share({ title, url })
      setOpen(false)
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) setShareFailed(true)
    }
  }

  return <>
    {cloneElement(trigger, { onClick: event => {
      event.stopPropagation()
      event.preventDefault()
      clipboard.reset()
      setShareFailed(false)
      setOpen(true)
    } })}
    {open && createPortal(
      <div onClick={event => event.stopPropagation()}>
        <Sheet isOpen className="cv-panel-sheet" title={t('referrals.share')} onClose={() => setOpen(false)}>
          <div className="px-4 pb-4">
            <FormField label={t('chat_actions.public_link')}>
              <input type="url" readOnly dir="ltr" value={url} onFocus={event => event.currentTarget.select()} />
            </FormField>
            <GroupedSection>
              <ListRow icon={clipboard.status === 'copied' ? <Check /> : <Copy />}
                title={<span aria-live="polite">{t(clipboard.status === 'copied' ? 'chat_actions.link_copied' : 'chat_actions.copy')}</span>}
                onClick={() => { setShareFailed(false); void clipboard.copy(url) }} />
              {typeof navigator.share === 'function' && <ListRow icon={<Share2 />} title={t('referrals.share')} onClick={share} />}
            </GroupedSection>
            {clipboard.status === 'failed' && <p role="alert">{t('chat_actions.copy_failed')}</p>}
            {shareFailed && <p role="alert">{t('chat_actions.action_failed')}</p>}
          </div>
        </Sheet>
      </div>, document.body
    )}
  </>
}
