import { useLocation, useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { t } from '../lib/i18n.js'
import Elapsed from './Elapsed.jsx'
import Icon from './Icon.jsx'

export default function ActiveWorkoutBar() {
  const S = useStore(s => s.S)
  const loc = useLocation()
  const nav = useNavigate()

  if (!S.active || loc.pathname === '/workout') return null

  const editing = !!S.active.editingWorkoutId
  const running = !editing && !S.active.backfill && S.active.start > 0

  return (
    <div className="active-workout-bar" role="region" aria-label={t('Active workout')}>
      <div className="active-workout-meta">
        <span className="active-workout-dot" aria-hidden="true" />
        <div className="active-workout-copy">
          <strong>{S.active.name || t('Workout')}</strong>
          <small>
            {running ? <Elapsed start={S.active.start} /> : editing ? t('Editing workout') : t('In progress')}
          </small>
        </div>
      </div>
      <button
        type="button"
        className="btn primary sm active-workout-cta"
        aria-label={editing ? t('Edit workout') : t('Resume')}
        onClick={() => nav('/workout')}
      >
        <Icon name={editing ? 'pencil' : 'play'} />
        <span>{editing ? t('Edit') : t('Resume')}</span>
      </button>
    </div>
  )
}
