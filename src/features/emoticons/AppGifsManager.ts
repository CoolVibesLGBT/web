import { api } from '@/services/api'
import { Actions } from '@/services/actions'
import { currentCredential, type Credential } from '@/services/browserSession'
import { normalizeEmoticon, type ChatEmoticon } from './types'

type Page = { documents: ChatEmoticon[]; nextOffset: string }
type Pages = Map<string, Promise<Page>>

// A query may reveal personal interests. Let the browser collect searches
// with the rest of their session when the user leaves or switches accounts.
const searches = new WeakMap<Credential, Pages>()

function parsePage(data: unknown, previous: string): Page {
  if (!data || typeof data !== 'object') throw new Error('Invalid reaction page')
  const page = data as Record<string, unknown>
  const nextOffset = page.nextOffset ?? ''
  if (page.success === false || !Array.isArray(page.documents) ||
      typeof nextOffset !== 'string' || (nextOffset && nextOffset === previous)) {
    throw new Error('Invalid reaction page')
  }
  const documents = page.documents.map(item => {
    const media = normalizeEmoticon(item)
    if (media?.kind !== 'gif') throw new Error('Invalid reaction media')
    return media
  })
  return { documents, nextOffset }
}

export const appGifsManager = {
  searchGifs(query: string, nextOffset = '', retry = false): Promise<Page> {
    const credential = currentCredential()
    const pages = searches.get(credential) ?? new Map<string, Promise<Page>>()
    searches.set(credential, pages)
    const key = JSON.stringify([query.trim(), nextOffset])
    const cached = pages.get(key)
    if (cached && !retry) return cached
    const request = api.call<unknown>(Actions.CMD_CHAT_GIFS_SEARCH, {
      method: 'POST', body: { query: query.trim(), offset: nextOffset },
    }).then(data => parsePage(data, nextOffset)).catch(error => {
      if (pages.get(key) === request) pages.delete(key)
      throw error
    })
    pages.set(key, request)
    while (pages.size > 32) pages.delete(pages.keys().next().value!)
    return request
  },
}
