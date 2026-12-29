import { memo } from 'react'
import { useNavigate } from '@/router'
import { profileAge } from '@/helpers/helpers'
import type { ReactionChange } from './ActionBar'
import UserCardView, { type User } from './UserCardView'

type UserCardProps = {
  user: User
  onReactionChange: ReactionChange
  viewMode?: 'compact' | 'list' | 'card'
}

export const UserCard = memo(function UserCard({ user, viewMode = 'card', onReactionChange }: UserCardProps) {
  const navigate = useNavigate()
  const location = typeof user.location === 'string' ? user.location : user.location?.display
  return <UserCardView
    user={user}
    onReactionChange={onReactionChange}
    viewMode={viewMode}
    handleProfileClick={() => navigate('/' + encodeURIComponent(user.username))}
    userAge={String(profileAge(user) ?? '')}
    location={location?.trim() ?? ''}
  />
})
