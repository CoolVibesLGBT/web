import { readPrivacyLevel, type PrivacyLevel } from '@/features/profile/privacy'

type ProfilePrivacy = `${PrivacyLevel}`
export type PostAudience = ProfilePrivacy | 'community'

export function profilePrivacy(value: unknown): ProfilePrivacy {
  return readPrivacyLevel(value) ?? 'private'
}

export function postAudiences(privacy: ProfilePrivacy): PostAudience[] {
  if (privacy === 'public') return ['public', 'community', 'friends_only', 'followers_only', 'mutuals_only', 'private']
  return privacy === 'private' ? ['private'] : [privacy, 'private']
}

// Legacy empty post audiences inherit the author's current privacy.
export function isPublicPost(post: { audience?: string | null; author?: { privacy_level?: string } } | null) {
  return post?.author?.privacy_level === 'public' && (!post.audience || post.audience === 'public')
}
