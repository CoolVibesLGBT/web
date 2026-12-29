import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, Heart, HeartOff, MessageCircle, MoreHorizontal } from 'lucide-react'
import { Sheet } from '@/components/ui/Interface'
import { ShieldBan } from '@/components/ui/illustratedIcons'
import ReportButton from '@/components/ui/ReportButton'
import { useAuth } from '@/contexts/AuthContext'
import { publicId } from '@/helpers/publicId'
import { useNavigate } from '@/router'
import { api } from '@/services/api'
import './user-card.css'

type Person = {
  public_id?: string | number
  id?: string
  username?: string
  displayname?: string
  viewer_reaction?: string
}
type Mode = 'list' | 'compact' | 'card' | 'bubble' | 'profile'
export type ReactionChange = (id: string, reaction: 'like' | 'dislike' | '') => void
type Props = { user: Person; mode: Mode; canMessage?: boolean; onReactionChange?: ReactionChange }
type Action = 'message' | 'like' | 'dislike' | 'block'

export function ActionBar(props: Props) {
  const { user: viewer } = useAuth()
  const id = publicId(props.user.public_id ?? props.user.id)
  const owner = publicId(viewer?.public_id ?? viewer?.id)
  if (!owner || !id || owner === id) return null
  return <PersonActions {...props} id={id} key={owner + '/' + id} />
}

function PersonActions({ id, user, mode, canMessage = true, onReactionChange }: Props & { id: string }) {
  const { t } = useTranslation('common')
  const navigate = useNavigate()
  const [menu, setMenu] = useState<'more' | 'block' | null>(null)
  const [pending, setPending] = useState<Action | null>(null)
  const reaction = user.viewer_reaction
  const [error, setError] = useState(false)
  const [blocked, setBlocked] = useState(false)
  const locked = useRef(false)
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])
  const name = user.displayname || user.username || t('app.someone')
  const profile = mode === 'profile'
  const expanded = mode === 'list' || mode === 'bubble'
  const busy = pending !== null
  const showDislikeBadge = !expanded && !profile && reaction === 'dislike'

  async function act(action: Action) {
    if (locked.current || blocked) return
    locked.current = true
    setError(false)
    setPending(action)
    try {
      if (action === 'message') {
        const state = await api.openPrivateChat(user)
        if (mounted.current) navigate('/messages', { state })
      } else if (action === 'block') {
        await api.setBlocked(id, true)
        setBlocked(true)
        if (profile && mounted.current) navigate('/nearby', { replace: true })
      } else {
        const enabled = await api.reactToUser(id, action)
        onReactionChange?.(id, enabled ? action : '')
      }
      setMenu(null)
    } catch {
      setError(true)
    } finally {
      locked.current = false
      setPending(null)
    }
  }

  if (blocked) return null
  const failure = error && <p className="cv-person-error" role="alert">{t('chat_actions.action_failed')}</p>
  const buttons = <>
    <button type="button" className={profile ? 'cv-profile-action' : undefined}
      aria-label={t('profile.send_message')} title={t('profile.send_message')}
      disabled={busy || !canMessage} onClick={() => act('message')}>
      <MessageCircle aria-hidden="true" />{profile && <span>{t('profile.send_message')}</span>}
    </button>
    {!profile && <button type="button" onClick={() => act('like')} disabled={busy}
      aria-pressed={reaction === 'like'} aria-label={t('discovery.like')} title={t('discovery.like')}><Heart aria-hidden="true" fill={reaction === 'like' ? 'currentColor' : 'none'} /></button>}
    {expanded && <button type="button" onClick={() => act('dislike')} disabled={busy}
      aria-pressed={reaction === 'dislike'} aria-label={t('discovery.dislike')} title={t('discovery.dislike')}><HeartOff aria-hidden="true" /></button>}
    <button type="button" className={profile ? 'cv-profile-action' : undefined}
      data-disliked={showDislikeBadge || undefined}
      aria-description={showDislikeBadge ? t('discovery.dislike') : undefined}
      disabled={busy} onClick={() => { setMenu('more'); setError(false) }}
      aria-label={t('app.nav.more')} title={t('app.nav.more')} aria-haspopup="dialog" aria-expanded={menu !== null}>
      <MoreHorizontal aria-hidden="true" />
      {showDislikeBadge && <span className="cv-dislike-indicator"><HeartOff aria-hidden="true" /></span>}
    </button>
  </>
  return <>
    {profile ? buttons : <div className="cv-person-actions" data-mode={mode} aria-busy={busy}>{buttons}</div>}
    {!menu && failure}
    {menu && <Sheet isOpen onClose={() => { if (!busy) { setMenu(null); setError(false) } }} title={name}
      hideCloseButton={busy} variant={menu === 'block' ? 'alert' : 'sheet'}
      actions={menu === 'block' && <>
        <button type="button" className="cv-btn cv-btn-secondary min-h-11" disabled={busy} onClick={() => { setMenu(null); setError(false) }}>{t('app.cancel')}</button>
        <button type="button" className="cv-btn cv-btn-primary min-h-11" disabled={busy} onClick={() => act('block')}>{t('discovery.block')}</button>
      </>}>
      {menu === 'block'
        ? <p className="p-4">{t('safety.block_prompt', { name })}</p>
        : <div className="cv-person-menu">
          {!expanded && !profile && <button type="button" aria-pressed={reaction === 'dislike'} disabled={busy}
            onClick={() => act('dislike')}><HeartOff /><span>{t('discovery.dislike')}</span>
            {reaction === 'dislike' && <Check className="ms-auto" aria-hidden="true" />}</button>}
          <ReportButton type="user" id={id} onModalClose={() => setMenu(null)} />
          <button type="button" disabled={busy} onClick={() => { setMenu('block'); setError(false) }}>
            <ShieldBan /><span>{t('discovery.block')}</span>
          </button>
        </div>}
      {failure}
    </Sheet>}
  </>
}
