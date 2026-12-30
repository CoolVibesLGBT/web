import { getLocalizedContent } from '@/helpers/helpers'
import type { Place } from '@/types/places'

function text(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function webAddress(value: unknown) {
  const source = text(value)
  if (!source || /[\s\\]/.test(source)) return ''
  try {
    const url = new URL(source.includes(':') ? source : 'https://' + source)
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return ''
    return url.href
  } catch {
    return ''
  }
}

// Current API responses use metadata and location. Older search results use extras.place.
export function placeCoordinates(place: Place): [number, number] | null {
  for (const source of [place.location, place.metadata, place.extras?.place]) {
    const { latitude, longitude } = source ?? {}
    if (Number.isFinite(latitude) && Number.isFinite(longitude) &&
        Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180) return [latitude, longitude]
  }
  return null
}

export function placeDetails(place: Place, language: string) {
  const info = { ...place.extras?.place, ...place.metadata }
  const location = place.location ?? {}
  const town = text(location.town) || text(info.town) || text(location.city)
  const province = text(location.province) || text(info.province) || text(location.region) || text(info.region)
  const country = text(location.country) || text(info.country)
  const urls = Array.isArray(info.urls) ? info.urls : []
  const address = text(location.address) || text(info.address)
  return {
    title: getLocalizedContent(place.title, language).trim() || text(info.name),
    description: getLocalizedContent(info.description, language),
    locationText: [...new Set([town, province, country].filter(Boolean))].join(', '),
    address, town, province, country,
    postcode: text(location.postcode) || text(info.postcode),
    image: webAddress(info.image),
    telephone: text(info.telephone),
    email: text(info.email),
    website: [...urls, info.website].map(webAddress).find(Boolean) || '',
  }
}
