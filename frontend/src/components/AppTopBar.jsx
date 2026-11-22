import { useNavigate } from 'react-router-dom'
import { t } from '../lib/i18n.js'
import { Brand } from './Brand.jsx'
import { PlayerBadge } from './PlayerProgress.jsx'
import Icon from './Icon.jsx'
import { useConnectionTrouble } from './SyncBanner.jsx'

export function AppTopBar() {
  const nav = useNavigate()
  const trouble = useConnectionTrouble()
  return (
    <div className="home-app-bar">
      <Brand />
      <div className="app-top-actions">
        <PlayerBadge />
        <button
          type="button"
          className="ib app-settings-btn"
          onClick={() => nav('/settings')}
          aria-label={t('Settings')}
        >
          <Icon name="gear" />
          {trouble && <span className="tab-dot" aria-hidden="true" />}
        </button>
      </div>
    </div>
  )
}
