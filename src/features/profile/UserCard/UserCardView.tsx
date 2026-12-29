import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MapPin } from '@/components/ui/illustratedIcons';
import { ActionBar } from './ActionBar';
import './user-card.css';

export interface User {
  id?: string;
  public_id: string | number;
  username: string;
  displayname?: string;
  name?: string;
  avatar?: string | { file?: { url?: string } } | null;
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
  avatarURL: string;
  userAge: string;
  location: string;
}

export default function UserCardView({ user, viewMode, handleProfileClick, avatarURL, userAge, location }: UserCardViewProps) {
  const { t } = useTranslation('common');
  const [failedAvatar, setFailedAvatar] = useState('');
  const name = user.displayname || user.name || user.username || t('app.someone');
  const username = user.username || user.name?.toLowerCase().replace(/\s+/g, '') || 'profile';

  return <article className="cv-person-card" data-view={viewMode}>
    <div className="cv-person-layout">
    <a className="cv-person-profile" href={`/${encodeURIComponent(username)}`} aria-label={`${t('app.view_profile')}: ${name}`} onClick={event => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      handleProfileClick();
    }}>
      <span className="cv-person-avatar">
        <span className="cv-person-initial" aria-hidden="true">{name.charAt(0).toUpperCase()}</span>
        {avatarURL && avatarURL !== failedAvatar && <img src={avatarURL} alt="" loading="lazy" decoding="async" onError={() => setFailedAvatar(avatarURL)} />}
        {(user.is_online ?? user.isOnline) && <span className="cv-person-online"><span />{t('discovery.online')}</span>}
      </span>
      <span className="cv-person-info">
        <span className="cv-person-name"><bdi title={name}>{name}</bdi>{userAge && <span className="cv-person-age">{userAge}</span>}</span>
        {location && <span className="cv-person-location"><MapPin /><span title={location}>{location}</span></span>}
      </span>
    </a>
    <ActionBar mode={viewMode} user={user} />
    </div>
  </article>;
}
