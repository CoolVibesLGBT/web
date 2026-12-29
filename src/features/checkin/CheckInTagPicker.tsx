import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Check, ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Virtuoso, type VirtuosoHandle } from 'react-virtuoso'
import { Sheet } from '@/components/ui/Interface'
import ViewTabs from '@/components/ui/ViewTabs'
import type { CheckInTagItem } from '@/contexts/AppContext'
import { getLocalizedContent } from '@/helpers/helpers'
import CheckInTagArtwork from './CheckInTagArtwork'

type Props = {
  tags: CheckInTagItem[]
  language: string
  selected: string[]
  onChange: (tags: string[]) => void
}

const suggestions = ['open_to_chat', 'coffee_date', 'walking', 'available_now', 'movie_night']

function toggle(values: string[], value: string) {
  return values.includes(value) ? values.filter(item => item !== value) : [...values, value]
}

function TagButton({ tag, language, pressed, onClick, index }: {
  tag: CheckInTagItem
  language: string
  pressed: boolean
  onClick: () => void
  index?: number
}) {
  return <button type="button" className="cv-checkin-tag-option" aria-pressed={pressed}
    data-checkin-index={index} onClick={onClick}>
    <span className="cv-checkin-tag-portrait">
      <CheckInTagArtwork tag={tag} sizes="64px" />
      {pressed && <Check aria-hidden="true" />}
    </span>
    <span className="cv-checkin-tag-label">{String(getLocalizedContent(tag.name, language) || tag.tag)}</span>
  </button>
}

function TagLibrary({ tags, language, selected, onChange, columns, onClose }: Props & {
  columns: number
  onClose: () => void
}) {
  const { t, i18n } = useTranslation('common')
  const [draft, setDraft] = useState(selected)
  const [filter, setFilter] = useState<'all' | 'selected'>('all')
  const list = useRef<VirtuosoHandle>(null)
  const container = useRef<HTMLDivElement>(null)
  const catalog = filter === 'selected' ? tags.filter(tag => draft.includes(tag.tag)) : tags

  function navigate(event: KeyboardEvent<HTMLDivElement>) {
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
    list.current?.scrollIntoView({
      index: Math.floor(next / columns),
      done: () => container.current?.querySelector<HTMLButtonElement>('[data-checkin-index="' + next + '"]')?.focus(),
    })
  }

  return <Sheet isOpen className="cv-panel-sheet cv-checkin-library" title={t('checkins.tags')} onClose={onClose}
    headerActions={<button type="button" className="cv-panel-header-action" onClick={() => onChange(draft)}>
      {t('app.confirm')}
    </button>}>
    <ViewTabs<'all' | 'selected'> variant="segmented" label={t('checkins.tags')} activeId={filter} onSelect={setFilter}
      items={[
        { id: 'all', label: t('places.all'), count: tags.length },
        { id: 'selected', label: t('chat_actions.selected', { count: draft.length }), disabled: !draft.length },
      ]} />
    <div className="cv-checkin-catalog" ref={container} onKeyDown={navigate}>
      <Virtuoso key={filter} ref={list} totalCount={Math.ceil(catalog.length / columns)} overscan={160}
        itemContent={row => <div className="cv-checkin-grid" style={{ gridTemplateColumns: 'repeat(' + columns + ', minmax(0, 1fr))' }}>
          {catalog.slice(row * columns, (row + 1) * columns).map((tag, offset) =>
            <TagButton key={tag.tag} tag={tag} language={language} index={row * columns + offset}
              pressed={draft.includes(tag.tag)} onClick={() => {
                const next = toggle(draft, tag.tag)
                if (!next.length) setFilter('all')
                setDraft(next)
              }} />
          )}
        </div>} />
    </div>
  </Sheet>
}

export default function CheckInTagPicker({ tags, language, selected, onChange }: Props) {
  const { t } = useTranslation('common')
  const grid = useRef<HTMLDivElement>(null)
  const [columns, setColumns] = useState(3)
  const [open, setOpen] = useState(false)
  // Only reorder after confirming the library, so tapping a shortcut never moves it.
  const [pinned, setPinned] = useState(selected)
  const byName = new Map(tags.map(tag => [tag.tag, tag]))
  const shortcuts = [...new Set([...pinned, ...suggestions, ...byName.keys()])]
    .flatMap(name => byName.get(name) ?? []).slice(0, columns)

  useLayoutEffect(() => {
    const element = grid.current
    if (!element) return
    const measure = () => {
      if (!element.clientWidth) return
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize)
      setColumns(Math.max(2, Math.min(5, Math.floor(element.clientWidth / (rem * 5.3)))))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  return <section className="cv-checkin-picker" aria-label={t('checkins.tags')}>
    <div className="cv-checkin-picker-bar">
      <h3 aria-live="polite">{t('checkins.tags')}{selected.length > 0 && <span>{selected.length}</span>}</h3>
      <button type="button" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
        {t('places.all')} <ChevronRight aria-hidden="true" />
      </button>
    </div>
    <div className="cv-checkin-grid" ref={grid}>
      {shortcuts.map(tag => <TagButton key={tag.tag} tag={tag} language={language}
        pressed={selected.includes(tag.tag)} onClick={() => onChange(toggle(selected, tag.tag))} />)}
    </div>
    {open && <TagLibrary tags={tags} language={language} selected={selected} columns={columns}
      onClose={() => setOpen(false)} onChange={next => {
        onChange(next)
        setPinned(next)
        setOpen(false)
      }} />}
  </section>
}
