export enum PrivacyLevel {
  Public = "public",
  FriendsOnly = "friends_only",
  FollowersOnly = "followers_only",
  MutualsOnly = "mutuals_only",
  Private = "private",
}

export function readPrivacyLevel(value: unknown): PrivacyLevel | undefined {
  return Object.values(PrivacyLevel).find(level => level === value)
}
