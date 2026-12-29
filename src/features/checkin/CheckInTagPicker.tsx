import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Check, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Virtuoso, type VirtuosoHandle } from 'react-virtuoso'
import AnimatedEmptyState from '@/components/ui/AnimatedEmptyState'
import SearchField from '@/components/ui/SearchField'
import ViewTabs from '@/components/ui/ViewTabs'
import type { CheckInTagItem } from '@/contexts/AppContext'
import CheckInTagArtwork from './CheckInTagArtwork'
import { checkInCategory, checkInTagLabel, visibleCheckInTags, type CheckInCategory } from './checkinTags'

type Props = {
  tags: CheckInTagItem[]
  language: string
  selected: string[]
  onChange: (tags: string[]) => void
}

/** Searching and filtering stay local. Every tap updates the draft directly, as in the mobile app. */
export default function CheckInTagPicker({ tags, language, selected, onChange }: Props) {
  const { t, i18n } = useTranslation('common')
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<CheckInCategory>('all')
  const [columns, setColumns] = useState(3)
  const [scroller, setScroller] = useState<HTMLElement | null>(null)
  const root = useRef<HTMLElement>(null)
  const controls = useRef<HTMLDivElement>(null)
  const list = useRef<VirtuosoHandle>(null)

  const catalog = useMemo(() => visibleCheckInTags(tags, category, query, language), [tags, category, query, language])
  const tabs = useMemo(() => {
    const available = new Set(tags.map(tag => checkInCategory(tag.tag)))
    const labels: Array<{ id: CheckInCategory; label: string }> = [
      { id: 'all', label: t('places.all') },
      { id: 'plans', label: t('checkins.plans') },
      { id: 'social', label: t('checkins.social') },
      { id: 'interests', label: t('profile.interests') },
      { id: 'location', label: t('create_post.toolbar_location') },
      { id: 'attributes', label: t('profile.attributes') },
      { id: 'preferences', label: t('checkins.preferences') },
    ]
    return labels.filter(item => item.id === 'all' || available.has(item.id))
  }, [tags, t])
  const byName = useMemo(() => new Map(tags.map(tag => [tag.tag, tag])), [tags])

  useLayoutEffect(() => {
    const element = root.current
    if (!element) return
    setScroller(element.closest<HTMLElement>('.cv-checkin-choices'))
    const measure = () => {
      if (!element.clientWidth) return
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize)
      setColumns(Math.max(2, Math.min(6, Math.floor(element.clientWidth / (rem * 6.1)))))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  // Start new results at the top, but keep the location visible if it has not been scrolled away.
  useEffect(() => {
    const top = root.current?.querySelector<HTMLElement>('.cv-checkin-heading')
    if (!scroller || !top) return
    const start = scroller.scrollTop + top.getBoundingClientRect().bottom - scroller.getBoundingClientRect().top
    if (scroller.scrollTop > start) scroller.scrollTop = start
  }, [category, query, scroller])

  const toggle = (value: string) =>
    onChange(selected.includes(value) ? selected.filter(item => item !== value) : [...selected, value])

  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    const grid = event.currentTarget
    const current = Number((event.target as HTMLElement).closest('button')?.dataset.checkinIndex)
    if (!Number.isInteger(current)) return
    const rtl = i18n.dir() === 'rtl'
    const last = catalog.length - 1
    const offsets: Record<string, number> = {
      ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1, ArrowDown: columns, ArrowUp: -columns,
      Home: -current, End: last - current,
    }
    if (typeof offsets[event.key] !== 'number') return
    event.preventDefault()
    const next = Math.max(0, Math.min(last, current + offsets[event.key]))
    // Move within measured rows directly. Home and End can target an unmounted row.
    const focusTag = () => {
      const button = grid.querySelector<HTMLButtonElement>('[data-checkin-index="' + next + '"]')
      if (!button || !scroller) return false
      button.focus({ preventScroll: true })
      const rect = button.getBoundingClientRect()
      const top = controls.current?.getBoundingClientRect().bottom ?? 0
      if (rect.top < top || rect.bottom > scroller.getBoundingClientRect().bottom) {
        button.scrollIntoView({ block: 'center', inline: 'nearest' })
      }
      return true
    }
    if (!focusTag()) list.current?.scrollIntoView({ index: Math.floor(next / columns), done: focusTag })
  }

  return <section className="cv-checkin-picker" aria-label={t('checkins.tags')} ref={root}>
    <h3 className="cv-checkin-heading">{t('checkins.activity_title')}</h3>
    <div className="cv-checkin-controls" ref={controls}>
      <SearchField value={query} onChange={value => { setQuery(value); setCategory('all') }} label={t('checkins.search_tags')} />
      {!query.trim() && tabs.length > 1 && <ViewTabs<CheckInCategory> variant="segmented" label={t('checkins.tags')}
        items={tabs} activeId={category} onSelect={setCategory} />}
      {/* A fixed height keeps the next tag under the finger when the selection changes. */}
      <div className="cv-checkin-selection" aria-live="polite">
        {selected.length ? [...selected].reverse().map(name => {
          const tag = byName.get(name)
          const label = tag ? checkInTagLabel(tag, language) : name
          return <button key={name} type="button" aria-label={t('checkins.remove_tag', { name: label })} onClick={() => toggle(name)}>
            <span data-ripple-surface>{label}<X aria-hidden="true" /></span>
          </button>
        }) : <p>{t('checkins.multi_select')}</p>}
      </div>
    </div>
    <div className="cv-checkin-catalog" onKeyDown={navigate}>
      {!catalog.length ? <AnimatedEmptyState compact title={t('checkins.no_tags')} /> : scroller && <Virtuoso
        key={category} ref={list} customScrollParent={scroller} totalCount={Math.ceil(catalog.length / columns)} increaseViewportBy={240}
        itemContent={row => <div className="cv-checkin-grid" style={{ gridTemplateColumns: 'repeat(' + columns + ', minmax(0, 1fr))' }}>
          {catalog.slice(row * columns, (row + 1) * columns).map((tag, offset) => {
            const pressed = selected.includes(tag.tag)
            return <button key={tag.tag} type="button" className="cv-checkin-tag-option" aria-pressed={pressed}
              data-checkin-index={row * columns + offset} onClick={() => toggle(tag.tag)}>
              <span className="cv-checkin-tag-portrait" data-ripple-surface>
                <CheckInTagArtwork tag={tag} sizes="64px" />
                {pressed && <Check aria-hidden="true" />}
              </span>
              <span className="cv-checkin-tag-label">{checkInTagLabel(tag, language)}</span>
            </button>
          })}
        </div>} />}
    </div>
  </section>
}
