import { useRef, useState, type FormEvent, type ReactNode } from 'react'
import {
  AlignCenter, AlignJustify, AlignLeft, AlignRight, BetweenHorizontalEnd, BetweenHorizontalStart, BetweenVerticalEnd, BetweenVerticalStart, Eraser, Highlighter, Indent, Minus, MoreHorizontal,
  Outdent, PaintBucket, Palette, PanelTop, Trash2, Type,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { $createLinkNode, TOGGLE_LINK_COMMAND } from '@lexical/link'
import type { HeadingTagType } from '@lexical/rich-text'
import { $patchStyleText } from '@lexical/selection'
import {
  $deleteTableColumnAtSelection, $deleteTableRowAtSelection, $insertTableColumnAtSelection,
  $insertTableRowAtSelection, $isTableCellNode, $isTableNode, $isTableRowNode, INSERT_TABLE_COMMAND, TableCellHeaderStates,
} from '@lexical/table'
import { $findMatchingParent } from '@lexical/utils'
import {
  $createTextNode, $getSelection, $isRangeSelection, $setSelection, FORMAT_ELEMENT_COMMAND, FORMAT_TEXT_COMMAND,
  INDENT_CONTENT_COMMAND, OUTDENT_CONTENT_COMMAND, REDO_COMMAND, UNDO_COMMAND,
  HISTORY_PUSH_TAG, SKIP_DOM_SELECTION_TAG,
  type BaseSelection, type ElementFormatType, type LexicalEditor, type TextFormatType,
} from 'lexical'
import { FormField, Sheet } from '@/components/ui/Interface'
import {
  clearFormatting, formatBulletList, formatCheckList, formatCode, formatHeading, formatNumberedList,
  formatParagraph, formatQuote,
} from '../ToolbarPlugin/utils'
import ArticleIcon from './ArticleIcon'
import ArticleMenu, { type ArticleMenuItem } from './ArticleMenu'
import TableSizePicker, { type TableSize } from './TableSizePicker'
import type { ArticleIconName } from './articleIcons'
import { SPOILER_COLOR } from '../../articleText'
import { useArticleHistory, useArticleState } from './useArticleState'
import './article-toolbar.css'

type Tool = {
  id: string
  label: string
  icon: ReactNode
  active?: boolean
  expanded?: boolean
  onClick?: () => void
  menu?: ArticleMenuItem[]
  tableSize?: boolean
}

const linkProtocols = ['http:', 'https:', 'mailto:', 'tel:']
const headings: HeadingTagType[] = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6']
const defaultFontSize = 17

function validLink(value: string) {
  try {
    const url = new URL(value)
    return linkProtocols.includes(url.protocol) && !!(url.host || url.pathname)
  } catch {
    return false
  }
}

const hexColor = (value: string, fallback: string) => /^#[0-9a-f]{6}$/i.test(value) ? value : fallback

export function ArticleHistory({ editor, disabled }: { editor: LexicalEditor; disabled?: boolean }) {
  const { t } = useTranslation('common')
  const { undo, redo } = useArticleHistory(editor)
  return <div className="cv-article-history">
    <button type="button" aria-label={t('editor.undo')} title={t('editor.undo')} disabled={disabled || !undo}
      onMouseDown={event => event.preventDefault()} onClick={() => editor.dispatchCommand(UNDO_COMMAND, undefined)}>
      <ArticleIcon name="undo" />
    </button>
    <button type="button" aria-label={t('editor.redo')} title={t('editor.redo')} disabled={disabled || !redo}
      onMouseDown={event => event.preventDefault()} onClick={() => editor.dispatchCommand(REDO_COMMAND, undefined)}>
      <ArticleIcon name="redo" />
    </button>
  </div>
}

/** One bar for the shared editor: insertion tools at the caret, text tools for a selection. */
export default function ArticleToolbarPlugin({ editor, disabled = false, formatOnly = false, attachments = [], emoji }: {
  editor: LexicalEditor
  disabled?: boolean
  formatOnly?: boolean
  attachments?: ArticleMenuItem[]
  emoji?: { label: string; active: boolean; onClick: () => void }
}) {
  const { t } = useTranslation('common')
  const state = useArticleState(editor)
  const [formatting, setFormatting] = useState(false)
  const [menu, setMenu] = useState<{ id: string; anchor: HTMLElement } | null>(null)
  const [linkDraft, setLinkDraft] = useState<string | null>(null)
  const [linkInvalid, setLinkInvalid] = useState(false)
  const saved = useRef<BaseSelection | null>(null)
  const label = (key: string) => t(`editor.${key}`)
  const icon = (name: ArticleIconName) => <ArticleIcon name={name} />

  const remember = () => editor.read(() => { saved.current = $getSelection()?.clone() ?? saved.current })
  /** Menus and dialogs take DOM focus, so put the caret back before changing the document. */
  const run = (action: () => void) => {
    editor.update(() => {
      if (!$getSelection() && saved.current) $setSelection(saved.current.clone())
    }, { discrete: true })
    action()
    editor.focus()
  }
  const text = (format: TextFormatType) => run(() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, format))
  const style = (patch: Record<string, string | null>) => editor.update(() => {
    if (!$getSelection() && saved.current) $setSelection(saved.current.clone())
    const selection = $getSelection()
    if (selection) $patchStyleText(selection, patch)
  })
  const resize = (step: number) => run(() => {
    const size = Math.min(72, Math.max(8, (parseFloat(state.fontSize) || defaultFontSize) + step))
    style({ 'font-size': `${size}px` })
  })
  const table = (action: () => void) => run(() => editor.update(action))
  /** Repeatable table edits keep focus on the pressed menu row. */
  const repeat = (action: () => void) => editor.update(() => {
    if (!$getSelection() && saved.current) $setSelection(saved.current.clone())
    action()
  }, { tag: [HISTORY_PUSH_TAG, SKIP_DOM_SELECTION_TAG] })
  const insertTable = ({ rows, columns }: TableSize) => run(() => editor.dispatchCommand(INSERT_TABLE_COMMAND, {
    rows: String(rows), columns: String(columns), includeHeaders: { rows: true, columns: false },
  }))
  const $currentTable = () => {
    const selection = $getSelection()
    return selection && $findMatchingParent(selection.getNodes()[0], $isTableNode)
  }
  const $toggleHeader = () => {
    const row = $currentTable()?.getFirstChild()
    if (!$isTableRowNode(row)) return
    const cells = row.getChildren().filter($isTableCellNode)
    const header = cells.every(cell => cell.getHeaderStyles() & TableCellHeaderStates.ROW)
    cells.forEach(cell => cell.setHeaderStyles(header ? TableCellHeaderStates.NO_STATUS : TableCellHeaderStates.ROW, TableCellHeaderStates.ROW))
  }
  const $deleteTable = () => {
    const node = $currentTable()
    if (!node) return
    node.selectNext()
    node.remove()
  }

  const openLink = () => {
    remember()
    setLinkInvalid(false)
    setLinkDraft(state.link)
  }
  const closeLink = () => {
    setLinkDraft(null)
    requestAnimationFrame(() => editor.focus())
  }
  const applyLink = (url: string | null) => {
    run(() => editor.update(() => {
      const selection = $getSelection()
      if (url && !state.link && $isRangeSelection(selection) && selection.isCollapsed()) {
        selection.insertNodes([$createLinkNode(url).append($createTextNode(url))])
      } else editor.dispatchCommand(TOGGLE_LINK_COMMAND, url)
    }))
    closeLink()
  }
  const submitLink = (event: FormEvent) => {
    event.preventDefault()
    event.stopPropagation()
    const url = linkDraft?.trim() ?? ''
    if (validLink(url)) applyLink(url)
    else setLinkInvalid(true)
  }

  const block = (id: string, key: string, name: ArticleIconName, action: () => void, separator = false): ArticleMenuItem => ({
    id, label: label(key), icon: icon(name), checked: state.block === id, separator, onSelect: () => run(action),
  })
  const blockTool: Tool = {
    id: 'block', label: label('insert'), icon: icon(state.selected || formatting || formatOnly ? 'quote' : 'add'), menu: [
      block('paragraph', 'text', 'text', () => formatParagraph(editor)),
      {
        id: 'headings', label: label('heading'), row: headings.map((tag, index) => ({
          id: tag, label: `${label('heading')} ${index + 1}`, text: `H${index + 1}`,
          checked: state.block === tag, onSelect: () => run(() => formatHeading(editor, state.block, tag)),
        })),
      },
      block('quote', 'quote', 'blockquote', () => formatQuote(editor, state.block), true),
      block('code', 'code', 'code', () => formatCode(editor, state.block)),
    ],
  }
  const listTool: Tool = {
    id: 'list', label: label('list'), icon: icon('list'), active: ['bullet', 'number', 'check'].includes(state.block), menu: [
      block('paragraph', 'text', 'text', () => formatParagraph(editor)),
      block('bullet', 'bullets', 'bullet', () => formatBulletList(editor, state.block)),
      block('number', 'numbered', 'number', () => formatNumberedList(editor, state.block)),
      block('check', 'checklist', 'checklist', () => formatCheckList(editor, state.block)),
    ],
  }
  const tableTool: Tool = state.table ? {
    id: 'table', label: label('table'), icon: icon('table'), active: true, menu: [
      { id: 'row-above', label: label('row_above'), icon: <BetweenHorizontalStart />, keep: true, onSelect: () => repeat(() => { $insertTableRowAtSelection(false) }) },
      { id: 'row-below', label: label('row_below'), icon: <BetweenHorizontalEnd />, keep: true, onSelect: () => repeat(() => { $insertTableRowAtSelection(true) }) },
      { id: 'column-before', label: label('column_before'), icon: <BetweenVerticalStart className="rtl:-scale-x-100" />, keep: true, onSelect: () => repeat(() => { $insertTableColumnAtSelection(false) }) },
      { id: 'column-after', label: label('column_after'), icon: <BetweenVerticalEnd className="rtl:-scale-x-100" />, keep: true, onSelect: () => repeat(() => { $insertTableColumnAtSelection(true) }) },
      { id: 'header-row', label: label('header_row'), icon: <PanelTop />, keep: true, onSelect: () => repeat($toggleHeader) },
      { id: 'delete-row', label: label('delete_row'), icon: <Minus />, destructive: true, separator: true, onSelect: () => table($deleteTableRowAtSelection) },
      { id: 'delete-column', label: label('delete_column'), icon: <Minus />, destructive: true, onSelect: () => table($deleteTableColumnAtSelection) },
      { id: 'delete-table', label: label('delete_table'), icon: <Trash2 />, destructive: true, onSelect: () => table($deleteTable) },
    ],
  } : {
    id: 'table', label: label('table'), icon: icon('table'),
    tableSize: true,
  }
  const moreTool: Tool = {
    id: 'more', label: t('app.nav.more'), icon: <MoreHorizontal />, menu: [
      {
        id: 'align', label: label('align'), row: ([['left', AlignLeft], ['center', AlignCenter], ['right', AlignRight], ['justify', AlignJustify]] as const)
          .map(([value, Icon]) => ({
            id: value, label: label(`align_${value}`), icon: <Icon />, checked: state.align === value,
            onSelect: () => run(() => editor.dispatchCommand(FORMAT_ELEMENT_COMMAND, value as ElementFormatType)),
          })),
      },
      {
        id: 'size', label: label('text_size'), row: [
          { id: 'smaller', label: label('smaller'), text: 'A−', onSelect: () => resize(-1) },
          { id: 'larger', label: label('larger'), text: 'A+', onSelect: () => resize(1) },
          { id: 'outdent', label: label('outdent'), icon: <Outdent />, onSelect: () => run(() => editor.dispatchCommand(OUTDENT_CONTENT_COMMAND, undefined)) },
          { id: 'indent', label: label('indent'), icon: <Indent />, onSelect: () => run(() => editor.dispatchCommand(INDENT_CONTENT_COMMAND, undefined)) },
        ],
      },
      {
        id: 'case', label: label('letter_case'), row: ([['uppercase', 'AA'], ['lowercase', 'aa'], ['capitalize', 'Aa']] as const)
          .map(([value, sample]) => ({ id: value, label: label(value), text: sample, checked: state[value], onSelect: () => text(value) })),
      },
      { id: 'highlight', label: label('highlight'), icon: <Highlighter />, checked: state.highlight, separator: true, onSelect: () => text('highlight') },
      { id: 'color', label: label('text_color'), icon: <Palette />, color: { value: hexColor(state.color, '#000000'), onChange: color => style({ color }) } },
      { id: 'background', label: label('background_color'), icon: <PaintBucket />, color: { value: hexColor(state.background, '#ffffff'), onChange: color => style({ 'background-color': color }) } },
      { id: 'clear', label: label('clear_formatting'), icon: <Eraser />, separator: true, onSelect: () => run(() => clearFormatting(editor)) },
    ],
  }
  const formatTool: Tool = {
    id: 'format', label: t('checkins.format_text'), icon: <Type />, expanded: formatting, onClick: () => setFormatting(value => !value),
  }

  const textTools = formatOnly || formatting || state.selected
  const tools: Tool[] = textTools ? [
    ...(!formatOnly && !state.selected ? [formatTool] : []),
    { id: 'bold', label: label('bold'), icon: icon('bold'), active: state.bold, onClick: () => text('bold') },
    { id: 'italic', label: label('italic'), icon: icon('italic'), active: state.italic, onClick: () => text('italic') },
    { id: 'strike', label: label('strikethrough'), icon: icon('strike'), active: state.strikethrough, onClick: () => text('strikethrough') },
    { id: 'underline', label: label('underline'), icon: icon('underline'), active: state.underline, onClick: () => text('underline') },
    {
      id: 'spoiler', label: label('spoiler'), icon: icon('spoiler'), active: state.spoiler,
      onClick: () => run(() => style({ 'background-color': state.spoiler ? null : SPOILER_COLOR })),
    },
    { id: 'link', label: label('link'), icon: icon('link'), active: !!state.link, onClick: openLink },
    ...(state.table ? [] : [listTool, blockTool]),
    moreTool,
  ] : [
    ...(state.table ? [] : [blockTool, listTool]),
    tableTool,
    ...(attachments.length ? [{ id: 'attach', label: label('attach'), icon: icon('attach'), active: attachments.some(item => item.checked), menu: attachments }] : []),
    ...(emoji ? [{ id: 'emoji', label: emoji.label, icon: icon('emoji'), expanded: emoji.active, onClick: emoji.onClick }] : []),
    formatTool,
  ]
  const openTool = tools.find(tool => tool.id === menu?.id)

  return <>
    <div className="cv-article-tools" role="toolbar" aria-label={t('checkins.format_text')}>
      {tools.map((tool, index) => <button key={tool.id} type="button" className="cv-article-tool" disabled={disabled}
        style={{ animationDelay: `${index * 20}ms` }} data-tool={tool.id} aria-label={tool.label} title={tool.label}
        aria-pressed={tool.menu || tool.tableSize || tool.expanded !== undefined ? undefined : tool.active}
        aria-expanded={tool.menu || tool.tableSize ? menu?.id === tool.id : tool.expanded} aria-haspopup={tool.menu ? 'menu' : tool.tableSize ? 'dialog' : undefined}
        data-active={tool.active || tool.expanded || undefined}
        onMouseDown={event => event.preventDefault()}
        onClick={event => {
          if (!tool.menu && !tool.tableSize) return tool.onClick?.()
          remember()
          setMenu(menu?.id === tool.id ? null : { id: tool.id, anchor: event.currentTarget })
        }}>
        <span className="cv-article-tool-surface" data-ripple-surface />
        {tool.icon}
      </button>)}
    </div>
    {menu && openTool?.menu && <ArticleMenu key={menu.id} anchor={menu.anchor} items={openTool.menu} label={openTool.label} onClose={() => setMenu(null)} />}
    {menu && openTool?.tableSize && <TableSizePicker anchor={menu.anchor} label={openTool.label} onSelect={insertTable} onClose={() => setMenu(null)} />}
    {linkDraft !== null && <Sheet isOpen className="cv-panel-sheet cv-article-link" title={label('link')} onClose={closeLink}>
      <form onSubmit={submitLink} noValidate>
        <FormField label={label('link')} error={linkInvalid ? label('invalid_link') : undefined}>
          <input type="url" inputMode="url" dir="ltr" placeholder="https://" autoComplete="url" autoCapitalize="none" spellCheck={false}
            value={linkDraft} onChange={event => { setLinkDraft(event.target.value); setLinkInvalid(false) }} />
        </FormField>
        <div className="cv-article-link-actions">
          {state.link && <button type="button" className="cv-btn cv-btn-secondary" onClick={() => applyLink(null)}>{label('remove_link')}</button>}
          <button type="submit" className="cv-btn cv-btn-primary">{t('app.confirm')}</button>
        </div>
      </form>
    </Sheet>}
  </>
}
