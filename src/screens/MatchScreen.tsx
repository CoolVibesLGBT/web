import { useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion, type PanInfo } from 'framer-motion'
import { Heart, HeartOff, Info, MapPin, MessageCircle, RefreshCw, SlidersHorizontal, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { VirtuosoGrid } from 'react-virtuoso'
import AnimatedEmptyState from '@/components/ui/AnimatedEmptyState'
import ConfirmationModal from '@/components/ui/ConfirmationModal'
import { FormField, Sheet } from '@/components/ui/Interface'
import RouteLoader from '@/components/ui/RouteLoader'
import ViewTabs from '@/components/ui/ViewTabs'
import { useAuth } from '@/contexts/AuthContext'
import { compatibilityLabel, confirmedMatch, matchPage, type MatchCriteria, type MatchDecision, type MatchPage, type MatchProfile, type MatchTab } from '@/features/matches/matchData'
import { getLocalizedContent, getSafeImageURL, profileAge } from '@/helpers/helpers'
import { getLanguageTag } from '@/i18n/language'
import { useLocation, useNavigate } from '@/router'
import { api } from '@/services/api'
import '@/features/profile/UserCard/user-card.css'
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
  return <Sheet isOpen className="cv-panel-sheet" title={t('matching.filters')} onClose={onClose}>
    <form className="px-4 pb-4" onSubmit={event => {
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
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <button type="button" className="cv-btn cv-btn-secondary" onClick={() => onApply({})}>{t('appearance.reset')}</button>
        <button type="submit" className="cv-btn cv-btn-primary">{t('classifieds.apply')}</button>
      </div>
    </form>
  </Sheet>
}

function MatchPhoto({ profile, large = false }: { profile: MatchProfile; large?: boolean }) {
  const [failed, setFailed] = useState<string>()
  const url = getSafeImageURL(profile.avatar, large ? 'cover' : 'small')
  return <span className="cv-person-avatar" aria-hidden="true">
    {url && url !== failed
      ? <img src={url} alt="" draggable={false} loading={large ? 'eager' : 'lazy'} onError={() => setFailed(url)} />
      : <span className="cv-person-initial">{Array.from(profile.displayname)[0]?.toLocaleUpperCase()}</span>}
  </span>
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
    {score && <span className="cv-match-score" title={t('matching.compatibility')}>
      <Heart aria-hidden="true" fill="currentColor" />
      <span className={large ? undefined : 'sr-only'}>{t('matching.compatibility')}</span>
      <bdi>{score}</bdi>
    </span>}
    <span className="cv-person-info">
      <span className="cv-person-name">
        <bdi>{profile.displayname}</bdi>
        {age !== null && <span className="cv-person-age">{age.toLocaleString(language)}</span>}
        {profile.is_online && <span className="cv-match-online" title={t('discovery.online')}>
          <span className="sr-only">{t('discovery.online')}</span>
        </span>}
      </span>
      {(location || !large) && <span className="cv-person-location">
        {location && <><MapPin aria-hidden="true" /><bdi>{location}</bdi></>}
      </span>}
      {bio && <span dir="auto" className="cv-match-bio">{bio}</span>}
    </span>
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
  const { search } = useLocation()
  const selected = new URLSearchParams(search).get('tab')
  const tab = tabs.find(value => value === selected) ?? 'match_now'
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
    const params = new URLSearchParams(search)
    if (value === 'match_now') params.delete('tab')
    else params.set('tab', value)
    navigate(params.size ? `/match?${params}` : '/match', { replace: true })
    scrollParent?.scrollTo({ top: 0 })
  }, [tab, scrollParent, search, navigate])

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
      if (page.users.length === 1 && (discover || page.cursor)) void load()
    } catch {
      if (version === generation.current) setActionFailed(true)
    } finally {
      locked.current = false
      setBusy(false)
    }
  }

  const disabled = busy || loading
  const filterCount = Object.keys(criteria).length
  const filterLabel = t('matching.filters') + (filterCount ? ` (${filterCount})` : '')
  const messageButton = (profile: MatchProfile) => <button type="button" className="cv-icon-button"
    title={t('match.send_message')} aria-label={`${t('match.send_message')} · ${profile.displayname}`}
    disabled={disabled} onClick={() => void act(profile, 'message')}>
    <MessageCircle aria-hidden="true" />
  </button>

  const swipe = (info: PanInfo) => {
    const distance = Math.abs(info.offset.x) >= 90 ? info.offset.x : Math.abs(info.velocity.x) > 550 ? info.velocity.x : 0
    if (distance && current) void act(current, distance > 0 ? 'like' : 'dislike')
  }

  return <div className="skyline-page-scroll cv-match-page" data-discover={discover || undefined} ref={setScrollParent}>
    <div className="cv-tab-bar cv-tab-bar--top cv-match-nav">
      <ViewTabs items={tabs.map(id => ({ id, label: t(`match.${headings[id]}`) }))} activeId={tab}
        onSelect={switchTab} disabled={busy} label={t('app.nav.matches')} />
      {discover && <button type="button" className="cv-icon-button cv-match-filters" title={filterLabel}
        aria-label={filterLabel} aria-haspopup="dialog" disabled={busy} onClick={() => setShowFilters(true)}>
        <SlidersHorizontal aria-hidden="true" />
        {filterCount > 0 && <span aria-hidden="true">{filterCount}</span>}
      </button>}
      {current && <button type="button" className="cv-icon-button" onClick={refresh}
        disabled={disabled} title={t('match.refresh')} aria-label={t('match.refresh')}>
        <RefreshCw aria-hidden="true" className={loading ? 'motion-safe:animate-spin' : undefined} />
      </button>}
    </div>
    {actionFailed && !mutual && <div className="cv-discovery-status"><p role="alert">{t('matching.failed')}</p></div>}
    {loading && !current && <RouteLoader />}
    {!loading && !current && !listFailed && <AnimatedEmptyState kind={discover ? 'discover' : tab} title={t(`match.${emptyLabels[tab]}`)}>
      <button type="button" className="cv-btn cv-btn-primary" onClick={refresh}>{t('match.refresh')}</button>
    </AnimatedEmptyState>}
    {discover && current && <section className="cv-match-deck" aria-busy={busy}>
      <div className="cv-match-stage">
        {next && <div className="cv-match-next" aria-hidden="true"><MatchPhoto profile={next} large /></div>}
        <AnimatePresence initial={false}>
          <motion.article key={current.public_id} className="cv-match-current"
            drag={disabled ? false : 'x'} dragElastic={0.28} dragConstraints={{ left: 0, right: 0 }}
            onDragEnd={(_, info) => swipe(info)}
            initial={reduceMotion ? false : { opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: reduceMotion ? 0 : 0.18 }}>
            <MatchSummary profile={current} large />
            <button type="button" className="cv-icon-button cv-match-info" aria-haspopup="dialog" disabled={busy}
              onClick={() => setPreview(current)} aria-label={t('match.view_profile')} title={t('match.view_profile')}>
              <Info aria-hidden="true" />
            </button>
          </motion.article>
        </AnimatePresence>
      </div>
      <div className="cv-match-actions">
        <button type="button" className="cv-icon-button cv-match-pass" disabled={disabled}
          title={t('discovery.dislike')} aria-label={t('discovery.dislike')}
          onClick={() => void act(current, 'dislike')}><X aria-hidden="true" /></button>
        {messageButton(current)}
        <button type="button" className="cv-icon-button cv-match-like" disabled={disabled}
          title={t('discovery.like')} aria-label={t('discovery.like')}
          onClick={() => void act(current, 'like')}><Heart aria-hidden="true" fill="currentColor" /></button>
      </div>
    </section>}
    {!discover && scrollParent && current && <div className="cv-discovery-panel cv-match-history">
      <VirtuosoGrid key={tab} customScrollParent={scrollParent} data={page.users}
        computeItemKey={(_, profile) => profile.public_id} increaseViewportBy={280}
        listClassName="cv-match-grid"
        rangeChanged={({ endIndex }) => {
          if (endIndex === page.users.length - 1 && page.cursor && !listFailed && !locked.current) void load(page)
        }}
        itemContent={(_, profile) => <article className="cv-person-card">
          <button type="button" className="cv-person-profile"
            title={t('match.view_profile')} onClick={() => navigate(`/${encodeURIComponent(profile.username)}`)}>
            <span className="sr-only">{t('match.view_profile')} · </span>
            <MatchSummary profile={profile} />
          </button>
          {tab === 'matches' && <div className="cv-person-actions">
            {messageButton(profile)}
            <button type="button" className="cv-icon-button cv-match-pass" disabled={disabled}
              title={t('matching.unmatch')} aria-label={`${t('matching.unmatch')} · ${profile.displayname}`}
              onClick={() => setRemoving(profile)}><HeartOff aria-hidden="true" /></button>
          </div>}
        </article>} />
    </div>}
    {(listFailed || page.cursor) && <div className="cv-discovery-status">
      {listFailed && <p role="alert">{t('matching.failed')}</p>}
      <button type="button" className="cv-btn cv-btn-secondary" disabled={disabled}
        onClick={() => void load(page.cursor ? page : undefined)}>
        {loading ? t('match.loading') : listFailed ? t('places.retry') : t('match.load_more')}
      </button>
    </div>}
    {showFilters && <MatchFilters criteria={criteria} onClose={() => setShowFilters(false)} onApply={nextCriteria => {
      setShowFilters(false)
      setPage(emptyPage)
      setLoading(true)
      setCriteria(nextCriteria)
    }} />}
    {preview && <Sheet isOpen className="cv-panel-sheet cv-profile-preview" title={preview.displayname} onClose={() => setPreview(undefined)}>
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
