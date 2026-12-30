import { createRequire } from 'node:module'
import type { Plugin } from 'vite'

interface Entry {
  unified: string
  non_qualified?: string | null
  skin_variations?: Record<string, Entry>
}

const moduleId = 'virtual:emoji-sequences'

// Text rendering only needs Unicode sequences. Leave the full catalog (names,
// categories and artwork metadata) in the on-demand picker.
export function emojiSequences(): Plugin {
  return {
    name: 'emoji-sequences',
    resolveId(id) {
      if (id === moduleId) return '\0' + moduleId
    },
    load(id) {
      if (id !== '\0' + moduleId) return
      const data: Entry[] = createRequire(import.meta.url)('emoji-datasource-facebook/emoji.json')
      const unicode = (value: string) => String.fromCodePoint(...value.split('-').map(code => parseInt(code, 16)))
      const known = new Set<string>()
      for (const item of data) {
        for (const variant of [item, ...Object.values(item.skin_variations ?? {})]) {
          known.add(unicode(variant.unified))
          if (variant.non_qualified) known.add(unicode(variant.non_qualified))
        }
      }
      return 'export default ' + JSON.stringify([...known].sort((a, b) => b.length - a.length))
    },
  }
}
