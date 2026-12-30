import { $isTextNode, TextNode, type DOMConversionMap } from 'lexical'
import { SPOILER_COLOR } from '../articleText'

// The browser serializes the toolbar's hex colors as rgb() in exported HTML.
function hex(value: string) {
  const match = /^rgb\((\d+), (\d+), (\d+)\)$/.exec(value)
  return match ? '#' + match.slice(1).map(channel => Number(channel).toString(16).padStart(2, '0')).join('') : ''
}

/** Extend the standard inline conversions only for styles produced by the article toolbar. */
export function bioFormatting(): DOMConversionMap {
  const defaults = TextNode.importDOM()!
  const conversions: DOMConversionMap = {}
  for (const tag of ['span', 'strong', 'em', 'mark', 'code', 'sub', 'sup']) {
    conversions[tag] = element => {
      const original = defaults[tag](element)
      if (!original || !element.hasAttribute('style')) return null
      return {
        ...original,
        conversion(node) {
          const output = original.conversion(node)
          if (!output?.forChild) return output
          const convert = output.forChild
          const { color, backgroundColor, fontSize, textTransform } = node.style
          const foreground = hex(color)
          const background = backgroundColor === SPOILER_COLOR ? SPOILER_COLOR : hex(backgroundColor)
          const size = /^\d+px$/.test(fontSize) ? parseInt(fontSize, 10) : 0
          const styles = [
            foreground && `color: ${foreground};`,
            background && `background-color: ${background};`,
            size >= 8 && size <= 72 && `font-size: ${size}px;`,
          ].filter(Boolean).join(' ')
          return {
            ...output,
            forChild(child, parent) {
              const text = convert(child, parent)
              if ($isTextNode(text)) {
                if (styles) text.setStyle([text.getStyle(), styles].filter(Boolean).join(' '))
                if ((textTransform === 'uppercase' || textTransform === 'lowercase' || textTransform === 'capitalize')
                  && !text.hasFormat(textTransform)) text.toggleFormat(textTransform)
              }
              return text
            },
          }
        },
      }
    }
  }
  return conversions
}
