import { useAtomValue } from 'jotai'
import { useTranslation } from 'react-i18next'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import AvatarImage from '@/components/ui/AvatarImage'
import type { NearbyPerson } from '@/features/discovery/nearbyData'
import { ActionBar } from '@/features/profile/UserCard/ActionBar'
import { profileAge } from '@/helpers/helpers'
import { useLocation, useNavigate } from '@/router'
import { globalState } from '@/state/nearby'
import { useBubbleSphere } from './useBubbleSphere'

type BubbleViewProps = {
  users?: NearbyPerson[]
  onUserSelect?: (user: NearbyPerson) => void
}

export default function BubbleView({ users: externalUsers, onUserSelect }: BubbleViewProps) {
  const state = useAtomValue(globalState)
  const users = externalUsers ?? state.nearbyUsers
  const { t } = useTranslation('common')
  const navigate = useNavigate()
  const location = useLocation()
  const reduced = useReducedMotion()
  const { container, active, moving } = useBubbleSphere(users)
  const selected = users[active]

  function openProfile(user: NearbyPerson) {
    if (onUserSelect) return onUserSelect(user)
    const returnTo = location.pathname + (location.search || '')
    navigate('/' + encodeURIComponent(user.username), { state: { returnTo } })
  }

  return <>
    <div className="cv-bubble-sphere" ref={container}>
      {users.map(user => (
        <button key={user.public_id} type="button" onClick={() => openProfile(user)}
          aria-label={t('app.view_profile') + ' ' + user.username}>
          <AvatarImage user={user} draggable={false} decoding="async" />
        </button>
      ))}
    </div>
    <AnimatePresence>
      {selected && !moving && (
        <motion.div className="cv-panel-card cv-bubble-selection"
          initial={{ opacity: 0, y: reduced ? 0 : 24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: reduced ? 0 : 24 }}
          transition={{ duration: reduced ? 0 : .2 }}>
          <button type="button" onClick={() => openProfile(selected)}
            className="cv-list-hover flex min-h-11 w-full items-center justify-center gap-2 rounded-xl px-3 font-medium"
            aria-label={t('app.view_profile') + ' ' + selected.username}>
            <bdi className="truncate">{selected.username}</bdi>
            {profileAge(selected) !== null && <span className="text-[var(--cv-neutral-2)]">{profileAge(selected)}</span>}
          </button>
          <ActionBar mode="bubble" user={selected} />
        </motion.div>
      )}
    </AnimatePresence>
  </>
}
