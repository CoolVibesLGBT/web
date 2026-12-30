import { readFileSync } from 'node:fs'

type Guide = { title: string; id: string; url: string }

// The full guide is also the sole source for shorter, independently fetchable chapters.
export function guideFiles() {
  const files = new Map<string, string>()
  const full = readFileSync('public/llms-full.txt', 'utf8')
  const { guide_sections: sections } = JSON.parse(readFileSync('public/product.json', 'utf8')) as { guide_sections: Guide[] }
  const chapters = full.split(/^## \d+\. /m).slice(1)
  if (chapters.length !== sections.length) throw new Error('Guide index and full guide disagree')
  for (const [i, chapter] of chapters.entries()) {
    const { title, id, url } = sections[i]
    const file = 'llms/' + id + '.md'
    if (!/^[a-z-]+$/.test(id) || files.has(file) || !chapter.startsWith(title + '\n') || url !== 'https://coolvibes.gay/' + file) {
      throw new Error('Invalid product chapter ' + id)
    }
    files.set(file, '# CoolVibes — ' + chapter.trim() +
      '\n\n[Product index](https://coolvibes.gay/llms.txt) · [Complete guide](https://coolvibes.gay/llms-full.txt)\n')
  }
  return files
}
