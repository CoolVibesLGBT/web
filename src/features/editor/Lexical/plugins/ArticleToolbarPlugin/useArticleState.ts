import { useEffect, useState } from 'react'
import { $isCodeNode } from '@lexical/code'
import { $isLinkNode } from '@lexical/link'
import { $isListNode, ListNode } from '@lexical/list'
import { $isHeadingNode } from '@lexical/rich-text'
import { $getSelectionStyleValueForProperty } from '@lexical/selection'
import { $isTableCellNode, $isTableSelection } from '@lexical/table'
import { $findMatchingParent, $getNearestNodeOfType, mergeRegister } from '@lexical/utils'
import {
  $getSelection, $isElementNode, $isRangeSelection, CAN_REDO_COMMAND, CAN_UNDO_COMMAND,
  COMMAND_PRIORITY_LOW, SELECTION_CHANGE_COMMAND, type LexicalEditor,
} from 'lexical'
import { SPOILER_COLOR } from '../../articleText'

const initial = {
  selected: false, table: false, block: 'paragraph', align: 'left', link: '',
  bold: false, italic: false, underline: false, strikethrough: false, highlight: false,
  uppercase: false, lowercase: false, capitalize: false,
  spoiler: false, color: '', background: '', fontSize: '',
}
export type ArticleState = typeof initial

function $readState(previous: ArticleState): ArticleState {
  const selection = $getSelection()
  if ($isTableSelection(selection)) return { ...previous, selected: true, table: true }
  // Focusing a menu or a dialog can leave the editor without a selection.
  if (!$isRangeSelection(selection)) return { ...previous, selected: false }
  const node = selection.anchor.getNode()
  const block = $findMatchingParent(node, item => $isElementNode(item) && !item.isInline())
  const list = $getNearestNodeOfType(node, ListNode)
  const link = $findMatchingParent(node, $isLinkNode)
  const background = $getSelectionStyleValueForProperty(selection, 'background-color', '')
  return {
    selected: !selection.isCollapsed(),
    table: !!$findMatchingParent(node, $isTableCellNode),
    block: $isListNode(list) ? list.getListType()
      : $isHeadingNode(block) ? block.getTag()
        : $isCodeNode(block) ? 'code' : block?.getType() ?? 'paragraph',
    align: ($isElementNode(block) && block.getFormatType()) || 'left',
    link: $isLinkNode(link) ? link.getURL() : '',
    bold: selection.hasFormat('bold'),
    italic: selection.hasFormat('italic'),
    underline: selection.hasFormat('underline'),
    strikethrough: selection.hasFormat('strikethrough'),
    highlight: selection.hasFormat('highlight'),
    uppercase: selection.hasFormat('uppercase'),
    lowercase: selection.hasFormat('lowercase'),
    capitalize: selection.hasFormat('capitalize'),
    spoiler: background.toLowerCase() === SPOILER_COLOR,
    color: $getSelectionStyleValueForProperty(selection, 'color', ''),
    background,
    fontSize: $getSelectionStyleValueForProperty(selection, 'font-size', ''),
  }
}

/** Formatting at the caret, without rerendering when a keystroke changes none of it. */
export function useArticleState(editor: LexicalEditor) {
  const [state, setState] = useState(initial)
  useEffect(() => {
    let latest = initial
    const $sync = () => {
      const next = $readState(latest)
      if ((Object.keys(next) as Array<keyof ArticleState>).every(key => next[key] === latest[key])) return
      latest = next
      setState(next)
    }
    editor.read($sync)
    return mergeRegister(
      editor.registerUpdateListener(({ editorState }) => editorState.read($sync, { editor })),
      editor.registerCommand(SELECTION_CHANGE_COMMAND, () => { $sync(); return false }, COMMAND_PRIORITY_LOW),
    )
  }, [editor])
  return state
}

export function useArticleHistory(editor: LexicalEditor) {
  const [undo, setUndo] = useState(false)
  const [redo, setRedo] = useState(false)
  useEffect(() => mergeRegister(
    editor.registerCommand(CAN_UNDO_COMMAND, value => { setUndo(value); return false }, COMMAND_PRIORITY_LOW),
    editor.registerCommand(CAN_REDO_COMMAND, value => { setRedo(value); return false }, COMMAND_PRIORITY_LOW),
  ), [editor])
  return { undo, redo }
}
