import { useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion, type PanInfo } from 'framer-motion'
import { Heart, HeartOff, Info, MapPin, MessageCircle, RefreshCw, SlidersHorizontal, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { VirtuosoGrid } from 'react-virtuoso'
import AnimatedEmptyState from '@/components/ui/AnimatedEmptyState'
import ConfirmationModal from '@/components/ui/ConfirmationModal'
import { FormField, Sheet } from '@/components/ui/Interface'
import ViewTabs from '@/components/ui/ViewTabs'
import { useAuth } from '@/contexts/AuthContext'
import { compatibilityLabel, confirmedMatch, matchPage, type MatchCriteria, type MatchDecision, type MatchPage, type MatchProfile, type MatchTab } from '@/features/matches/matchData'
import { getLocalizedContent, getSafeImageURL, profileAge } from '@/helpers/helpers'
import { getLanguageTag } from '@/i18n/language'
import { useNavigate } from '@/router'
import { api } from '@/services/api'
import ProfileScreen from './ProfileScreen'

const emptyPage: MatchPage = { users: [], cursor: null }
const tabs = ['match_now', 'matches', 'liked', 'passed'] as const
const headings = { match_now: 'match_now', matches: 'my_matches', liked: 'liked', passed: 'passed' }
const emptyLabels = { match_now: 'no_profiles', matches: 'no_matches', liked: 'no_profiles_liked', passed: 'no_profiles_passed' }

function MatchFilters({ criteria, onApply, onClose }: {
  criteria: MatchCriteria
  onApply: (next: MatchCriteria) => void
  onClose: () => void
}) {
  const { t } = useTranslation('common')
  const [minimum, setMinimum] = useState(String(criteria.min_age ?? ''))
  return <Sheet isOpen title={t('matching.filters')} onClose={onClose}>
    <form className="grid gap-4 p-4" onSubmit={event => {
      event.preventDefault()
      const values = new FormData(event.currentTarget)
      const next: MatchCriteria = {}
      for (const key of ['min_age', 'max_age', 'max_distance_km'] as const) {
        if (values.get(key)) next[key] = Number(values.get(key))
      }
      onApply(next)
    }}>
      <FormField label={t('matching.min_age')}>
        <input type="number" min="18" max="120" inputMode="numeric" name="min_age"
          value={minimum} onChange={event => setMinimum(event.target.value)} />
      </FormField>
      <FormField label={t('matching.max_age')}>
        <input type="number" min={minimum || 18} max="120" inputMode="numeric" name="max_age" defaultValue={criteria.max_age} />
      </FormField>
      <FormField label={t('matching.max_distance')}>
        <input type="number" min="0.01" max="20050" step="any" inputMode="decimal" name="max_distance_km" defaultValue={criteria.max_distance_km} />
      </FormField>
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className="cv-btn cv-btn-secondary" onClick={() => onApply({})}>{t('appearance.reset')}</button>
        <button type="submit" className="cv-btn cv-btn-primary">{t('classifieds.apply')}</button>
      </div>
    </form>
  </Sheet>
}

function MatchPhoto({ profile, large = false }: { profile: MatchProfile; large?: boolean }) {
  const [failed, setFailed] = useState<string>()
  const url = getSafeImageURL(profile.avatar, large ? 'cover' : 'small')
  return url && url !== failed ?
    <img src={url} alt="" className="absolute inset-0 h-full w-full object-cover" draggable={false}
      loading={large ? 'eager' : 'lazy'} onError={() => setFailed(url)} /> :
    <div aria-hidden="true" className="absolute inset-0 flex items-center justify-center bg-[var(--color-brand-light-solid)] text-5xl font-medium text-[var(--color-brand)]">
      {Array.from(profile.displayname)[0]?.toLocaleUpperCase()}
    </div>
}

function MatchSummary({ profile, large = false }: { profile: MatchProfile; large?: boolean }) {
  const { t, i18n } = useTranslation('common')
  const language = getLanguageTag(i18n.language)
  const age = profileAge(profile)
  const score = compatibilityLabel(profile.compatibility, language)
  const location = profile.location?.display || profile.location?.city || profile.location?.country
  const bio = large && getLocalizedContent(profile.bio, i18n.language)
  return <>
    <MatchPhoto profile={profile} large={large} />
    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/90 via-black/10 to-transparent" />
    {score && <span className="absolute start-3 top-3 flex max-w-[90%] items-center gap-2 rounded-full bg-black/70 px-3 py-2 text-sm font-medium text-white">
      <Heart className="size-4 shrink-0" aria-hidden="true" />{t('matching.compatibility')} {score}
    </span>}
    <div className={`absolute inset-x-0 bottom-0 max-h-[60%] overflow-hidden bg-gradient-to-t from-black/80 to-transparent pt-8 text-white ${large ? 'px-5 pb-5' : 'px-3 pb-3'}`}>
      <h3 className={`line-clamp-2 break-words font-semibold ${large ? 'text-2xl' : 'text-base'}`}>
        <bdi>{profile.displayname}</bdi>{age !== null && `, ${age.toLocaleString(language)}`}
      </h3>
      {profile.is_online && <p className="flex items-center gap-1.5 text-sm"><span className="size-2 rounded-full bg-green-400" />{t('discovery.online')}</p>}
      {location && <p className="flex items-center gap-1 text-sm"><MapPin aria-hidden="true" className="size-4 shrink-0" /><bdi className="truncate">{location}</bdi></p>}
      {bio && <p className="mt-2 line-clamp-3 break-words text-base" dir="auto">{bio}</p>}
    </div>
  </>
}

export default function MatchScreen() {
  const { user } = useAuth()
  return <Matches key={String(user?.public_id ?? '')} />
}

function Matches() {
  const { t } = useTranslation('common')
  const navigate = useNavigate()
  const reduceMotion = useReducedMotion()
  const [tab, setTab] = useState<MatchTab>('match_now')
  const [page, setPage] = useState<MatchPage>(emptyPage)
  const [criteria, setCriteria] = useState<MatchCriteria>({})
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [listFailed, setListFailed] = useState(false)
  const [actionFailed, setActionFailed] = useState(false)
  const [showFilters, setShowFilters] = useState(false)
  const [preview, setPreview] = useState<MatchProfile>()
  const [removing, setRemoving] = useState<MatchProfile>()
  const [mutual, setMutual] = useState<MatchProfile>()
  const [scrollParent, setScrollParent] = useState<HTMLDivElement | null>(null)
  const generation = useRef(0)
  const loadingMore = useRef(false)
  const locked = useRef(false)
  const current = page.users[0]
  const next = page.users[1]
  const discover = tab === 'match_now'

  const load = useCallback(async (previous?: MatchPage) => {
    if (previous && (!previous.cursor || loadingMore.current)) return
    const version = ++generation.current
    loadingMore.current = true
    setListFailed(false)
    setLoading(true)
    if (!previous) setPage(emptyPage)
    try {
      const cursor = previous?.cursor
      const result = tab === 'match_now' ? await api.fetchMatchUnseen(20, criteria)
        : tab === 'matches' ? await api.fetchMatchedProfiles(24, cursor)
          : tab === 'liked' ? await api.fetchLikedProfiles(24, cursor)
            : await api.fetchPassedProfiles(24, cursor)
      if (generation.current === version) setPage(matchPage(result, previous))
    } catch {
      if (generation.current === version) setListFailed(true)
    } finally {
      if (generation.current === version) {
        loadingMore.current = false
        setLoading(false)
      }
    }
  }, [tab, criteria])

  useEffect(() => {
    setActionFailed(false)
    void load()
    return () => { generation.current++ }
  }, [load])

  const switchTab = useCallback((value: MatchTab) => {
    if (locked.current || value === tab) return
    setPage(emptyPage)
    setLoading(true)
    setListFailed(false)
    setTab(value)
    scrollParent?.scrollTo({ top: 0 })
  }, [tab, scrollParent])

  const refresh = useCallback(() => {
    if (!locked.current && !loadingMore.current) {
      setActionFailed(false)
      void load()
    }
  }, [load])

  // Keep keyboard and shell controls in sync with the visible list.
  useEffect(() => {
    const publish = () => window.dispatchEvent(new CustomEvent('cv:match-controls-state', {
      detail: { activeTab: tab, resultCount: page.users.length, isLoading: loading }
    }))
    const change = (event: Event) => {
      const value = (event as CustomEvent<{ tab: MatchTab }>).detail?.tab
      if (tabs.includes(value)) switchTab(value)
    }
    publish()
    window.addEventListener('cv:match-controls-request', publish)
    window.addEventListener('cv:match-set-tab', change)
    window.addEventListener('cv:match-refresh', refresh)
    return () => {
      window.removeEventListener('cv:match-controls-request', publish)
      window.removeEventListener('cv:match-set-tab', change)
      window.removeEventListener('cv:match-refresh', refresh)
    }
  }, [tab, page.users.length, loading, switchTab, refresh])

  useEffect(() => () => {
    window.dispatchEvent(new CustomEvent('cv:match-controls-state', { detail: null }))
  }, [])

  const act = async (profile: MatchProfile, action: MatchDecision | 'message') => {
    if (locked.current || loadingMore.current) return
    const version = generation.current
    const id = profile.public_id
    locked.current = true
    setBusy(true)
    setRemoving(undefined)
    setActionFailed(false)
    try {
      if (action === 'message') {
        const result = await api.createChat([id], 'private')
        const chatId = result?.chat?.id
        if (typeof chatId !== 'string' || !chatId.trim()) throw new Error('Missing chat ID')
        if (version === generation.current) navigate('/messages', {
          state: { openChat: chatId, userId: id, publicId: id, username: profile.username, displayName: profile.displayname }
        })
        return
      }
      const response = action === 'remove' ? await api.deleteMatch(id) : await api.createMatch(id, action)
      const matched = confirmedMatch(response, id, action)
      if (version !== generation.current) return
      setPage(before => ({ ...before, users: before.users.filter(item => item.public_id !== id) }))
      if (matched) setMutual(profile)
      if (discover && page.users.length === 1) void load()
    } catch {
      if (version === generation.current) setActionFailed(true)
    } finally {
      locked.current = false
      setBusy(false)
    }
  }

  const disabled = busy || loading
  const messageButton = (profile: MatchProfile) => <button type="button" className="cv-btn cv-btn-secondary min-h-11 min-w-11"
    aria-label={`${t('match.send_message')} · ${profile.displayname}`} disabled={disabled} onClick={() => void act(profile, 'message')}>
    <MessageCircle aria-hidden="true" className="size-6" />
  </button>

  const swipe = (info: PanInfo) => {
    const distance = Math.abs(info.offset.x) >= 90 ? info.offset.x : Math.abs(info.velocity.x) > 550 ? info.velocity.x : 0
    if (distance && current) void act(current, distance > 0 ? 'like' : 'dislike')
  }

  return <div className="skyline-page-scroll w-full text-[var(--cv-neutral-1)]" ref={setScrollParent}>
    <div className="mx-auto flex min-h-full w-full max-w-7xl flex-col gap-3 px-2 pb-8">
      <div className="cv-tab-bar cv-tab-bar--top">
        <ViewTabs items={tabs.map(id => ({ id, label: t(`match.${headings[id]}`) }))} activeId={tab}
          onSelect={switchTab} disabled={busy} label={t('app.nav.matches')} />
      </div>
      <div className="flex min-h-11 items-center justify-end gap-2">
        {discover && <button type="button" className="cv-btn cv-btn-secondary min-h-11" disabled={busy} onClick={() => setShowFilters(true)}>
          <SlidersHorizontal className="size-5" />{t('matching.filters')}{Object.keys(criteria).length > 0 && ` (${Object.keys(criteria).length})`}
        </button>}
        <button type="button" className="cv-btn cv-btn-secondary min-h-11 min-w-11" onClick={refresh}
          disabled={disabled} aria-label={t('match.refresh')}>
          <RefreshCw className={`size-5 ${loading ? 'motion-safe:animate-spin' : ''}`} />
        </button>
      </div>
      {actionFailed && <p role="alert" className="text-center text-[var(--cv-critical)]">{t('matching.failed')}</p>}
      {loading && !current && <p className="py-8 text-center" role="status">{t('match.loading_profiles')}</p>}
      {!loading && !current && !listFailed && <AnimatedEmptyState kind={tab === 'match_now' ? 'discover' : tab} title={t(`match.${emptyLabels[tab]}`)}>
        <button type="button" className="cv-btn cv-btn-primary" onClick={refresh}>{t('match.refresh')}</button>
      </AnimatedEmptyState>}
      {discover && current && <section className="mx-auto w-full max-w-[470px]" aria-busy={busy}>
        <div className="relative h-[60dvh] min-h-[330px] max-h-[700px]">
          {next && <div aria-hidden="true" className="absolute inset-2 overflow-hidden rounded-[20px]">
            <MatchPhoto profile={next} large />
          </div>}
          <AnimatePresence initial={false}>
            <motion.article key={current.public_id} className="absolute inset-0 overflow-hidden rounded-[20px]"
              drag={disabled ? false : 'x'} dragElastic={0.28} dragConstraints={{ left: 0, right: 0 }}
              onDragEnd={(_, info) => swipe(info)}
              initial={reduceMotion ? false : { opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: reduceMotion ? 0 : 0.18 }}>
              <MatchSummary profile={current} large />
              <button type="button" className="absolute end-3 top-3 grid size-11 place-items-center rounded-full bg-black/70 text-white"
                onClick={() => setPreview(current)} aria-label={t('match.view_profile')}><Info className="size-6" /></button>
            </motion.article>
          </AnimatePresence>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
          <button type="button" className="cv-btn cv-btn-secondary min-h-12 min-w-12" disabled={disabled}
            aria-label={t('discovery.dislike')} onClick={() => void act(current, 'dislike')}><X className="size-7 text-[var(--cv-critical)]" /></button>
          {messageButton(current)}
          <button type="button" className="cv-btn cv-btn-primary min-h-12 min-w-12" disabled={disabled}
            aria-label={t('discovery.like')} onClick={() => void act(current, 'like')}><Heart className="size-6" fill="currentColor" /></button>
        </div>
      </section>}
      {!discover && scrollParent && current && <VirtuosoGrid key={tab} customScrollParent={scrollParent} data={page.users}
        computeItemKey={(_, profile) => profile.public_id} increaseViewportBy={280}
        listClassName="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5"
        endReached={() => { if (page.cursor && !listFailed && !locked.current) void load(page) }}
        itemContent={(_, profile) => <article className="overflow-hidden rounded-2xl bg-[var(--cv-surface-3)]">
          <button type="button" className="relative block aspect-[3/4] w-full overflow-hidden text-start"
            aria-label={`${t('match.view_profile')} · ${profile.displayname}`} onClick={() => navigate(`/${encodeURIComponent(profile.username)}`)}>
            <MatchSummary profile={profile} />
          </button>
          {tab === 'matches' && <div className="flex flex-wrap items-center justify-evenly gap-1 py-1">
            {messageButton(profile)}
            <button type="button" className="cv-btn cv-btn-secondary min-h-11 min-w-11" disabled={disabled}
              aria-label={`${t('matching.unmatch')} · ${profile.displayname}`} onClick={() => setRemoving(profile)}>
              <HeartOff className="size-5 text-[var(--cv-critical)]" />
            </button>
          </div>}
        </article>} />}
      {listFailed && <p role="alert" className="text-center">{t('matching.failed')}</p>}
      {(listFailed || page.cursor) && <button type="button" className="cv-btn cv-btn-secondary mx-auto min-h-11" disabled={disabled}
        onClick={() => void load(page.cursor ? page : undefined)}>
        {loading ? t('match.loading') : listFailed ? t('places.retry') : t('match.load_more')}
      </button>}
    </div>
    {showFilters && <MatchFilters criteria={criteria} onClose={() => setShowFilters(false)} onApply={nextCriteria => {
      setShowFilters(false)
      setCriteria(nextCriteria)
    }} />}
    {preview && <Sheet isOpen title={preview.displayname} onClose={() => setPreview(undefined)}>
      <ProfileScreen inline isEmbed username={preview.username} />
    </Sheet>}
    {removing && <ConfirmationModal isOpen variant="danger" title={`${t('matching.unmatch')} · ${removing.displayname}`}
      message={t('matching.unmatch_prompt')} confirmText={t('matching.unmatch')} cancelText={t('app.cancel')}
      onClose={() => setRemoving(undefined)} onConfirm={() => void act(removing, 'remove')} />}
    {mutual && <Sheet isOpen variant="alert" title={t('match.its_a_match')} onClose={() => setMutual(undefined)}
      actions={<button type="button" className="cv-btn cv-btn-primary" disabled={disabled}
        onClick={() => void act(mutual, 'message')}>{t('match.send_message')}</button>}>
      <Heart className="mx-auto mb-3 size-12 text-[var(--color-brand)]" fill="currentColor" />
      <p>{t('match.you_and_liked', { name: mutual.displayname })}</p>
      {actionFailed && <p role="alert">{t('matching.failed')}</p>}
    </Sheet>}
  </div>
}
