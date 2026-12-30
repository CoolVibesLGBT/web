import { useTranslation } from 'react-i18next'
import RouteProgress from './RouteProgress'

const RouteLoader = () => {
  const { t } = useTranslation('common')
  return <RouteProgress label={t('emoticons.loading')} />
}

export default RouteLoader
