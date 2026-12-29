import { publicId as readPublicId } from '@/helpers/publicId'

export type MatchTab = 'match_now' | 'matches' | 'liked' | 'passed'
export type MatchCriteria = { min_age?: number; max_age?: number; max_distance_km?: number }
export type MatchDecision = 'like' | 'dislike' | 'remove'

export interface MatchProfile {
  public_id: string
  username: string
  displayname: string
  age?: number
  compatibility?: number
  avatar?: unknown
  is_online?: boolean
  location?: { display?: string; city?: string; country?: string }
  bio?: string | Record<string, string>
}

export interface MatchPage {
  users: MatchProfile[]
  cursor: string | null
}

function profileId(value: unknown): string {
  const id = readPublicId(value)
  if (!id) throw new Error('Invalid match profile ID')
  return id
}

export function matchPage(input: unknown, previous?: MatchPage): MatchPage {
  const page = input as Partial<MatchPage> | null
  if (!Array.isArray(page?.users)) throw new Error('Missing match list')
  const cursor = page.cursor ?? null
  if (cursor !== null && (typeof cursor !== 'string' || !cursor || cursor === previous?.cursor)) {
    throw new Error('Invalid match cursor')
  }
  const byId = new Map(previous?.users.map(user => [user.public_id, user]))
  for (const user of page.users) {
    const id = profileId(user?.public_id)
    if (typeof user.username !== 'string' || !user.username.trim()) throw new Error('Missing match username')
    byId.set(id, { ...user, public_id: id, displayname: user.displayname || user.username })
  }
  return { users: [...byId.values()], cursor }
}

export function confirmedMatch(input: unknown, publicId: string, decision: MatchDecision): boolean {
  const result = input as { matched?: unknown; target_user?: unknown } | null
  if (profileId(result?.target_user) !== publicId || typeof result?.matched !== 'boolean' ||
      (decision !== 'like' && result.matched)) {
    throw new Error('Invalid match confirmation')
  }
  return result.matched
}

export function compatibilityLabel(value: unknown, language: string): string | null {
  if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0 || value > 100) return null
  return new Intl.NumberFormat(language, { style: 'percent' }).format(value / 100)
}
