import AvatarImage from '@/components/ui/AvatarImage'
import { useTranslation } from 'react-i18next';
import { MapPin } from 'lucide-react';
import { ActionBar, type ReactionChange } from './ActionBar';
import './user-card.css';

export interface User {
  id?: string;
  public_id: string | number;
  username: string;
  displayname?: string;
  name?: string;
  avatar?: unknown;
  profile_image_url?: string;
  age?: number;
  date_of_birth?: string;
  location?: string | { display?: string };
  isOnline?: boolean;
  is_online?: boolean;
  viewer_reaction?: string;
}

export interface UserCardViewProps {
  user: User;
  viewMode: 'compact' | 'list' | 'card';
  handleProfileClick: () => void;
  onReactionChange: ReactionChange;
  userAge: string;
  location: string;
}

export default function UserCardView({ user, viewMode, handleProfileClick, onReactionChange, userAge, location }: UserCardViewProps) {
  const { t } = useTranslation('common');
  const name = user.displayname || user.name || user.username || t('app.someone');
  const username = user.username || user.name?.toLowerCase().replace(/\s+/g, '') || 'profile';

  return <article className="cv-person-card" data-view={viewMode}>
    <div className="cv-person-layout">
    <a className="cv-person-profile" href={`/${encodeURIComponent(username)}`} aria-label={`${t('app.view_profile')}: ${name}`} onClick={event => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      handleProfileClick();
    }}>
      {viewMode !== 'list' && <span className="cv-person-press" data-ripple-surface aria-hidden="true" />}
      <span className="cv-person-avatar">
        <AvatarImage user={user} variant={viewMode === 'list' ? 'small' : 'large'} loading="lazy" decoding="async" />
        {(user.is_online ?? user.isOnline) && <span className="cv-person-online"><span />{t('discovery.online')}</span>}
      </span>
      <span className="cv-person-info">
        <span className="cv-person-name"><bdi title={name}>{name}</bdi>{userAge && <span className="cv-person-age">{userAge}</span>}</span>
        {location && <span className="cv-person-location"><MapPin /><span title={location}>{location}</span></span>}
      </span>
    </a>
    <ActionBar mode={viewMode} user={user} onReactionChange={onReactionChange} />
    </div>
  </article>;
}
