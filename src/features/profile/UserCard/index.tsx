import { memo } from 'react'
import { useNavigate } from '@/router'
import { getSafeImageURLEx, profileAge } from '@/helpers/helpers'
import UserCardView, { type User } from './UserCardView'

type UserCardProps = {
  user: User
  viewMode?: 'compact' | 'list' | 'card'
}

export const UserCard = memo(function UserCard({ user, viewMode = 'card' }: UserCardProps) {
  const navigate = useNavigate()
  const location = typeof user.location === 'string' ? user.location : user.location?.display
  return <UserCardView
    user={user}
    viewMode={viewMode}
    handleProfileClick={() => navigate('/' + encodeURIComponent(user.username))}
    avatarURL={getSafeImageURLEx(user.public_id ?? user.id, user.avatar, 'large')}
    userAge={String(profileAge(user) ?? '')}
    location={location?.trim() ?? ''}
  />
})
