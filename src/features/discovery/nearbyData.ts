import { publicId } from '@/helpers/publicId'
import type { User } from '@/features/profile/UserCard/UserCardView'

export type NearbyPerson = User & { id: string; public_id: string }
export type NearbyCursor = { next: string; distance?: number } | null
export type NearbyCenter = { latitude: number; longitude: number }
export type NearbyPage = { users: NearbyPerson[]; cursor: NearbyCursor }
export type NearbyRow = { key: string; people: NearbyPerson[] }

export function coordinates(input: unknown): [number, number] | null {
  if (!input || typeof input !== 'object') return null
  const { latitude, longitude } = input as Partial<NearbyCenter>
  if (typeof latitude !== 'number' || typeof longitude !== 'number' ||
    !Number.isFinite(latitude) || Math.abs(latitude) > 90 ||
    !Number.isFinite(longitude) || Math.abs(longitude) > 180) return null
  return [latitude, longitude]
}

// The nearby DTO only guarantees public_id. Keep the lossless decimal string
// for older components that use id. Never deduplicate on an undefined alias.
export function nearbyPage(input: unknown, existing: NearbyPerson[] = [], previous: NearbyCursor = null, blocked = new Set<string>()): NearbyPage {
  const page = input as { users?: unknown; cursor?: NearbyCursor } | null
  if (!Array.isArray(page?.users)) throw new Error('Invalid nearby response')
  const cursor = page.cursor ?? null
  if (cursor !== null && (typeof cursor.next !== 'string' || !cursor.next.trim() ||
      cursor.next === previous?.next || (cursor.distance != null && (!Number.isFinite(cursor.distance) || cursor.distance < 0)))) {
    throw new Error('Invalid nearby cursor')
  }
  const people = new Map(existing.filter(user => !blocked.has(user.public_id)).map(user => [user.public_id, user]))
  for (const raw of page.users) {
    const id = publicId(raw?.public_id ?? raw?.id)
    if (!id || typeof raw.username !== 'string' || !raw.username.trim()) throw new Error('Invalid nearby profile')
    if (blocked.has(id)) continue
    people.set(id, { ...raw, id, public_id: id, isOnline: (raw.is_online ?? raw.isOnline) === true })
  }
  return { users: Array.from(people.values()), cursor: page.users.length ? cursor : null }
}

export function nearbyRows(users: NearbyPerson[], columns: number, ads: boolean): NearbyRow[] {
  const rows: NearbyRow[] = []
  let row: NearbyPerson[] = []
  for (let i = 0; i < users.length; i++) {
    row.push(users[i])
    const showAd = ads && (i + 1) % 8 === 0
    if (row.length >= columns || showAd || i === users.length - 1) {
      rows.push({ key: row[0].public_id, people: row })
      row = []
    }
    if (showAd) rows.push({ key: 'ad-' + users[i].public_id, people: [] })
  }
  return rows
}
