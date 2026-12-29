import { publicId } from '@/helpers/publicId'

export const photoRequestsRoute = '/profile?photos=requests'

// Both parties receive this event. Only the album owner has incoming requests.
export function incomingPhotoChange(raw: unknown, accountId: unknown) {
  try {
    const event = typeof raw === 'string' ? JSON.parse(raw) : raw
    const owner = publicId(accountId)
    if (!owner || event?.version !== '1' || publicId(event.data?.owner_id) !== owner) return null
    const request = publicId(event.data.request_id)
    const viewer = publicId(event.data.viewer_id)
    if (!request) return null
    switch (event.type) {
      case 'private_photos.access.requested':
        if (event.data.status !== 'pending' || !viewer || viewer === owner) return null
        return { request, pending: true }
      case 'private_photos.access.updated':
      case 'private_photos.access.revoked':
      case 'private_photos.access.invalidated':
        return { request, pending: false }
      default:
        return null
    }
  } catch {
    return null
  }
}
