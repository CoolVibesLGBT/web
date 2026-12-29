import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import Popover from '@/components/ui/Popover'

export type TableSize = { rows: number; columns: number }
const limit = 6
const cells = Array.from({ length: limit * limit }, (_, index) => ({ rows: Math.floor(index / limit) + 1, columns: index % limit + 1 }))
const name = ({ rows, columns }: TableSize) => `${rows} × ${columns}`

function cellAt(target: Element | null): TableSize | null {
  const cell = target?.closest<HTMLElement>('.cv-article-table-size button')
  return cell ? { rows: Number(cell.dataset.rows), columns: Number(cell.dataset.columns) } : null
}

/** Pick a table's size by pointing at its last cell. A finger can also drag across the grid. */
export default function TableSizePicker({ anchor, label, onSelect, onClose }: {
  anchor: HTMLElement | null
  label: string
  onSelect: (size: TableSize) => void
  onClose: () => void
}) {
  const grid = useRef<HTMLDivElement>(null)
  const pressed = useRef<string | null>(null)
  const [size, setSize] = useState<TableSize>({ rows: 3, columns: 3 })
  const focus = (rows: number, columns: number) =>
    grid.current?.querySelector<HTMLElement>(`[data-rows="${rows}"][data-columns="${columns}"]`)?.focus({ preventScroll: true })
  useLayoutEffect(() => focus(3, 3), [])

  const preview = (next: TableSize | null) => { if (next && name(next) !== name(size)) setSize(next) }
  const select = (next: TableSize) => { onClose(); onSelect(next) }
  const pointed = (event: PointerEvent) => cellAt(document.elementFromPoint(event.clientX, event.clientY))

  function release(event: PointerEvent) {
    const next = pointed(event), start = pressed.current
    pressed.current = null
    // A tap still ends in a native click; only a drag to another cell needs handling here.
    if (event.pointerType !== 'mouse' && next && start && name(next) !== start) select(next)
  }

  function navigate(event: KeyboardEvent) {
    const steps: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }
    const step = steps[event.key]
    if (!step) return
    event.preventDefault()
    const clamp = (value: number) => Math.min(limit, Math.max(1, value))
    focus(clamp(size.rows + step[0]), clamp(size.columns + step[1]))
  }

  return <Popover anchor={anchor} onClose={onClose} label={label} manual autoHeight widthRem={16.25} heightRem={24} className="cv-article-menu">
    <div className="cv-article-table-picker" dir="ltr">
      <div ref={grid} role="group" aria-label={label} className="cv-article-table-size" onKeyDown={navigate}
        onPointerDown={event => { const start = pointed(event); pressed.current = start && name(start); preview(start) }}
        onPointerMove={event => preview(pointed(event))} onPointerUp={release} onPointerCancel={() => { pressed.current = null }}>
        {cells.map(cell => <button key={name(cell)} type="button" data-ripple="off" data-rows={cell.rows} data-columns={cell.columns}
          aria-label={name(cell)} tabIndex={name(cell) === name(size) ? 0 : -1}
          data-picked={cell.rows <= size.rows && cell.columns <= size.columns || undefined}
          onFocus={() => preview(cell)} onClick={() => select(cell)} />)}
      </div>
      <p aria-hidden="true">{name(size)}</p>
    </div>
  </Popover>
}
