import type { CheckInTagItem } from '@/contexts/AppContext'
import { getLocalizedContent } from '@/helpers/helpers'

export type CheckInCategory = 'all' | 'plans' | 'social' | 'interests' | 'location' | 'attributes' | 'preferences'

/** The API has no categories. This grouping matches the mobile app; unknown tags stay under All. */
const categories: Record<Exclude<CheckInCategory, 'all'>, string> = {
  plans: 'available_now night_only coffee_date dinner_date movie_night party club travel gym_together gaming beach swimming walking',
  social: 'seeking_love seeking_fun seeking_chat paid_meeting single in_relationship open_relationship married looking_for_relationship friends_with_benefits open_to_chat video_call voice_call texting meet_in_person new_friends language_exchange',
  interests: 'geek nerd sporty foodie traveler nature_lover music art photography technology fashion movies books sports cooking',
  location: 'has_place has_vehicle owns_home at_home at_hotel at_work traveling visiting_city local_resident hosting can_travel',
  attributes: 'has_money clean_hygienic hairless hairy muscular chubby chill fun respectful introvert extrovert adventurous romantic_soul verified_user',
  preferences: 'top bottom versatile side romantic discreet out no_pressure consent_first sober no_drugs no_alcohol safe_meeting public_meeting',
}
const categoryByTag = new Map(Object.entries(categories)
  .flatMap(([category, tags]) => tags.split(' ').map(tag => [tag, category as CheckInCategory] as const)))

const suggestions = ['seeking_chat', 'coffee_date', 'walking', 'available_now', 'new_friends', 'dinner_date', 'movie_night', 'gaming', 'travel']

export const checkInCategory = (tag: string) => categoryByTag.get(tag)

export const checkInTagLabel = (tag: CheckInTagItem, language: string) =>
  String(getLocalizedContent(tag.name, language) || tag.tag.replace(/_/g, ' '))

const searchText = (value: string) => value.replace(/[İı]/g, 'i').toLowerCase()
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/_/g, ' ')

/** Concrete plans lead the full list. Filtering never changes the slugs sent to the API. */
export function visibleCheckInTags(tags: CheckInTagItem[], category: CheckInCategory, query: string, language: string) {
  const terms = searchText(query).trim().split(/\s+/).filter(Boolean)
  if (terms.length) return tags.filter(tag => {
    const text = searchText([checkInTagLabel(tag, language), checkInTagLabel(tag, 'en'), tag.tag].join(' '))
    return terms.every(term => text.includes(term))
  })
  if (category !== 'all') return tags.filter(tag => checkInCategory(tag.tag) === category)
  const rank = (tag: CheckInTagItem) => {
    const index = suggestions.indexOf(tag.tag)
    return index < 0 ? suggestions.length : index
  }
  return [...tags].sort((a, b) => rank(a) - rank(b))
}
