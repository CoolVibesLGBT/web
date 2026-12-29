import { useEffect } from 'react'
import { CheckListPlugin } from '@lexical/react/LexicalCheckListPlugin'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'

/**
 * Lexical looks for the marker on the right only when the item itself has dir="rtl", but automatic
 * direction leaves that attribute off. Expose the resolved direction while Lexical handles the press.
 */
function exposeDirection(event: Event) {
  const item = event.target
  if (!(item instanceof HTMLElement) || item.getAttribute('role') !== 'checkbox' || item.dir === 'rtl') return
  if (getComputedStyle(item).direction !== 'rtl') return
  const previous = item.getAttribute('dir')
  item.dir = 'rtl'
  setTimeout(() => {
    if (previous === null) item.removeAttribute('dir')
    else item.setAttribute('dir', previous)
  })
}

export default function ArticleCheckListPlugin() {
  const [editor] = useLexicalComposerContext()
  useEffect(() => editor.registerRootListener((root, previousRoot) => {
    for (const type of ['pointerdown', 'click']) {
      previousRoot?.removeEventListener(type, exposeDirection, true)
      root?.addEventListener(type, exposeDirection, true)
    }
  }), [editor])
  return <CheckListPlugin />
}
