import type { SerializedEditorState } from 'lexical'

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function documentOf(value: unknown): SerializedEditorState | null {
  if (!isRecord(value)) return null
  const root = value.root ?? value
  if (!isRecord(root) || root.type !== 'root' || !Array.isArray(root.children)) return null
  return { root } as SerializedEditorState
}

/** API translations may contain a Lexical document, its JSON encoding, or ordinary text. */
export function articleContent(content: unknown, language: string): SerializedEditorState | string {
  const direct = documentOf(content)
  if (direct) return direct
  const candidates = isRecord(content)
    ? [content[language], content[language.split('-')[0]], ...Object.values(content)]
    : [content]
  for (const value of candidates) {
    if (typeof value === 'string') {
      if (!value.trim()) continue
      if (value.trimStart().startsWith('{')) {
        try {
          return documentOf(JSON.parse(value)) ?? value
        } catch {
          // A post can contain literal braces or a pasted code sample.
        }
      }
      return value
    }
    const document = documentOf(value)
    if (document) return document
  }
  return ''
}

/** Metadata should contain visible words, never the serialized editor state or hidden runs. */
export function articleExcerpt(content: unknown, language: string): string {
  const article = articleContent(content, language)
  if (typeof article === 'string') return article
  function visible(node: unknown): string {
    if (!isRecord(node)) return ''
    if (typeof node.style === 'string' && /background-color:\s*currentcolor/i.test(node.style)) return ' '
    if (typeof node.text === 'string') return node.text
    if (node.type === 'linebreak') return ' '
    if (!Array.isArray(node.children)) return ''
    const block = ['root', 'list', 'table', 'tablerow', 'tablecell'].includes(String(node.type))
    return node.children.map(visible).join(block ? ' ' : '')
  }
  return visible(article.root).replace(/\s+/g, ' ').trim()
}
