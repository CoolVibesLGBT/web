import { useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from 'react'
import Popover from '@/components/ui/Popover'

export type ArticleMenuItem = {
  id: string
  label: string
  icon?: ReactNode
  /** Short visible text for compact choices such as H1. The label remains the accessible name. */
  text?: string
  onSelect?: () => void
  checked?: boolean
  destructive?: boolean
  separator?: boolean
  /** Leave the menu open so the action can be repeated. */
  keep?: boolean
  color?: { value: string; onChange: (value: string) => void }
  /** Related compact choices share one row. */
  row?: ArticleMenuItem[]
}

export default function ArticleMenu({ anchor, label, items, onClose, placement = 'above' }: {
  anchor: HTMLElement | null
  label: string
  items: ArticleMenuItem[]
  onClose: () => void
  placement?: 'above' | 'below'
}) {
  const menu = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const selected = menu.current?.querySelector<HTMLElement>('[aria-checked="true"]')
    const initial = selected ?? menu.current?.querySelector<HTMLElement>('button, input')
    initial?.focus({ preventScroll: true })
    selected?.scrollIntoView({ block: 'nearest' })
  }, [])

  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Tab') {
      anchor?.focus({ preventScroll: true })
      onClose()
      return
    }
    if (!['ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return
    const controls = [...event.currentTarget.querySelectorAll<HTMLElement>('button, input')]
    const current = controls.indexOf(document.activeElement as HTMLElement)
    const rtl = getComputedStyle(event.currentTarget).direction === 'rtl'
    const forward = event.key === 'ArrowDown' || event.key === (rtl ? 'ArrowLeft' : 'ArrowRight')
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? controls.length - 1
      : (current + (forward ? 1 : controls.length - 1)) % controls.length
    event.preventDefault()
    controls[next]?.focus()
  }

  const choice = (item: ArticleMenuItem, compact = false) => item.color
    ? <label key={item.id} className="cv-article-menu-item">
      {item.icon}<span>{item.label}</span>
      <input type="color" value={item.color.value} onChange={event => item.color?.onChange(event.target.value)} />
    </label>
    : <button key={item.id} type="button" value={item.id} role={item.checked === undefined ? 'menuitem' : 'menuitemradio'}
      aria-checked={item.checked} aria-label={compact ? item.label : undefined} title={compact ? item.label : undefined}
      className={`cv-article-menu-item${item.destructive ? ' is-destructive' : ''}`}
      onClick={() => { if (!item.keep) onClose(); item.onSelect?.() }}>
      {item.icon}{compact ? item.text && <span>{item.text}</span> : <><span>{item.label}</span>
        {item.checked && <span className="cv-article-menu-check" aria-hidden="true">✓</span>}</>}
    </button>

  return <Popover anchor={anchor} onClose={onClose} label={label} placement={placement} align={placement === 'below' ? 'center' : 'start'}
    manual autoHeight widthRem={16.25} heightRem={24} className="cv-article-menu">
    <div ref={menu} role="menu" aria-label={label} className="cv-article-menu-items" onKeyDown={navigate}>
      {items.map(item => <div key={item.id} role="none" className={item.separator ? 'has-separator' : undefined}>
        {item.row
          ? <div role="group" aria-label={item.label} className="cv-article-menu-row">{item.row.map(child => choice(child, true))}</div>
          : choice(item)}
      </div>)}
    </div>
  </Popover>
}

