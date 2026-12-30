import { useLayoutEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { mergeRegister } from '@lexical/utils'
import type { LexicalEditor } from 'lexical'
import { SPOILER_COLOR } from '../articleText'

// Scaling a long feed card during a tap can move the inline target out from under the finger.
function keepTargetStill(event: PointerEvent) {
  if (event.target instanceof Element && event.target.closest('a, [data-article-reveal], .cv-article-table-scroll')) {
    event.stopPropagation()
  }
}

/** A concealed link reveals its text on the first activation and navigates on the next. */
function reveal(event: Event) {
  if (event instanceof KeyboardEvent && event.key !== 'Enter' && event.key !== ' ') return
  const control = event.target instanceof Element && event.target.closest<HTMLElement>('[data-article-reveal]')
  if (!control) return
  event.preventDefault()
  event.stopPropagation()
  delete control.dataset.articleReveal
  control.removeAttribute('aria-label')
  control.removeAttribute('role')
  control.removeAttribute('tabindex')
  control.dataset.articleRevealed = ''
}

/** Decorate the read-only DOM after Lexical commits. Never write reveal state into saved content. */
export function useArticlePreview(editor: LexicalEditor) {
  const { t } = useTranslation('common')
  useLayoutEffect(() => {
    function prepare(root: HTMLElement | null) {
      if (!root) return
      for (const text of root.querySelectorAll<HTMLElement>('[data-lexical-text][style]')) {
        if (text.style.backgroundColor !== SPOILER_COLOR) continue
        const control = text.closest('a') ?? text
        if (control.hasAttribute('data-article-revealed')) continue
        control.dataset.articleReveal = ''
        control.dataset.ripple = 'off'
        control.setAttribute('role', 'button')
        control.setAttribute('aria-label', t('editor.spoiler'))
        control.tabIndex = 0
      }
    }
    return mergeRegister(
      editor.registerRootListener((root, previous) => {
        previous?.removeEventListener('pointerdown', keepTargetStill)
        previous?.removeEventListener('click', reveal, true)
        previous?.removeEventListener('keydown', reveal, true)
        root?.addEventListener('pointerdown', keepTargetStill)
        root?.addEventListener('click', reveal, true)
        root?.addEventListener('keydown', reveal, true)
        prepare(root)
      }),
      editor.registerUpdateListener(({ dirtyElements, dirtyLeaves }) => {
        if (dirtyElements.size || dirtyLeaves.size) prepare(editor.getRootElement())
      }),
    )
  }, [editor, t])
}
