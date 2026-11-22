import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { DAYN, DAYS, exCount, uid, weekOrder, weekStartOf } from '../lib/format.js'
import { t } from '../lib/i18n.js'
import { calculateDailyBurnTarget, estimateWorkoutBurn } from '../lib/focus-mode.js'
import { createTargetHistoryEntry, generatePersonalPlan } from '../lib/targets.js'
import { buildOnboardingWorkout, replaceWithOnboardingWorkout } from '../lib/onboarding-workout.js'
import { deriveSessionName } from '../lib/session-merge.js'
import { DEFAULT_GLYPH, glyphOf } from '../lib/glyphs.js'
import { lastBW } from '../lib/history.js'
import MiniBodyMap from './MiniBodyMap.jsx'
import Icon from './Icon.jsx'
import { Button, Segmented } from './ui.jsx'

export default function WorkoutPlanView({ onBrowseExercises, isWeightLossPlan = false }) {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const pushState = useStore(s => s.pushState)
  const toast = useUI(s => s.toast)

  const latestInputs = S?.targetHistory?.at(-1)?.inputs || {}
  const initialDays = Number(latestInputs.trainingDaysPerWeek || latestInputs.trainingDays) || 3
  const [daysPerWeek, setDaysPerWeek] = useState(() => Math.min(5, Math.max(2, initialDays)))
  const [equipment, setEquipment] = useState(() => latestInputs.equipment || 'gym')
  const [experience, setExperience] = useState(() => S?.goal?.experience || latestInputs.experience || 'intermediate')
  const [builderOpen, setBuilderOpen] = useState(() => !(S?.routines?.length > 0))

  const routines = Array.isArray(S?.routines) ? S.routines : []
  const hasRoutines = routines.length > 0

  const latestBwKg = useMemo(() => {
    if (Array.isArray(S?.bodyweight) && S.bodyweight.length) {
      const w = Number(lastBW(S)?.w)
      if (Number.isFinite(w) && w > 0) return S?.unit === 'lb' ? w / 2.20462 : w
    }
    return Number(latestInputs.weightKg) || 78
  }, [S, latestInputs.weightKg])

  const activityLevel = latestInputs.activityLevel || S?.goal?.activityLevel || 'moderate'

  const previewPlan = useMemo(() => {
    return generatePersonalPlan({
      age: Number(S?.profile?.age || latestInputs.age) || 30,
      sex: S?.profile?.sex && S.profile.sex !== 'other' ? S.profile.sex : null,
      heightCm: Number(S?.profile?.heightCm || latestInputs.heightCm) || 175,
      weightKg: latestBwKg,
      targetWeightKg: Number(S?.goal?.targetWeightKg || latestInputs.targetWeightKg) || Math.max(55, latestBwKg - 5),
      goal: S?.goal?.type || (isWeightLossPlan ? 'fat_loss' : 'maintenance'),
      pace: S?.goal?.pace || latestInputs.pace || 'moderate',
      activityLevel,
      trainingDaysPerWeek: daysPerWeek,
      experience,
      dietPreference: latestInputs.dietPreference || 'balanced',
      equipment
    })
  }, [S?.profile, S?.goal, latestInputs, latestBwKg, activityLevel, isWeightLossPlan, daysPerWeek, experience, equipment])

  const previewWorkout = useMemo(() => buildOnboardingWorkout(previewPlan), [previewPlan])
  const burnTarget = useMemo(
    () => calculateDailyBurnTarget({ activityLevel, trainingDays: daysPerWeek }),
    [activityLevel, daysPerWeek]
  )

  const avgBurnKcal = useMemo(() => {
    if (!previewWorkout?.routines?.length) return 0
    const burns = previewWorkout.routines.map(r =>
      estimateWorkoutBurn({
        entries: (r.ex || []).map(e => ({
          id: e.id,
          sets: Array.from({ length: Number(e.sets) || 3 }, () => ({ done: true }))
        }))
      })
    )
    return Math.round(burns.reduce((s, n) => s + n, 0) / burns.length)
  }, [previewWorkout])

  const applyPlan = () => {
    update(draft => {
      replaceWithOnboardingWorkout(draft, previewPlan)
      if (!draft.targets || typeof draft.targets !== 'object') draft.targets = {}
      draft.targets.dailyBurn = burnTarget
      if (!draft.dailyTargets || typeof draft.dailyTargets !== 'object') draft.dailyTargets = {}
      draft.dailyTargets.burnCalories = burnTarget
      if (!draft.goal || typeof draft.goal !== 'object') {
        draft.goal = { type: isWeightLossPlan ? 'fat_loss' : 'maintenance' }
      }
      draft.goal.experience = experience
      const hist = createTargetHistoryEntry(previewPlan)
      draft.targetHistory = Array.isArray(draft.targetHistory) ? [...draft.targetHistory, hist] : [hist]
    })
    Promise.resolve(pushState()).catch(() => {})
    setBuilderOpen(false)
    toast(t('Your workout plan is ready.'))
  }

  const handleCreateClick = async () => {
    if (!hasRoutines) {
      applyPlan()
      return
    }
    const { confirmSheet } = await import('../sheets.jsx')
    confirmSheet({
      title: t('Replace current workout plan?'),
      message: t('Your weekly schedule will update to the new routines. Past logged workouts stay untouched.'),
      confirmText: t('Update plan'),
      onConfirm: applyPlan
    })
  }

  const openStarterPlans = async () => {
    const { starterPlanSheet } = await import('../sheets.jsx')
    starterPlanSheet()
  }

  const startRoutineFlow = async ids => {
    const { startFlow } = await import('../sheets.jsx')
    startFlow(ids)
  }

  const assignDay = async day => {
    const { dayAssignSheet } = await import('../sheets.jsx')
    dayAssignSheet(day)
  }

  const createBlankRoutine = () => {
    const r = { id: uid(), name: t('New routine'), emoji: DEFAULT_GLYPH, ex: [] }
    update(draft => {
      if (!Array.isArray(draft.routines)) draft.routines = []
      draft.routines.push(r)
    })
    nav('/plan/r/' + r.id)
  }

  const ws = weekStartOf(S || {})
  const todayDow = new Date().getDay()
  const order = weekOrder(ws)

  return (
    <div className="wplan-wrap">
      {(!hasRoutines || builderOpen) ? (
        <section className="fmode-card wplan-builder" aria-label={t('Workout plan creator')}>
          <div className="fmode-row-between" style={{ alignItems: 'flex-start' }}>
            <div>
              <span className="fmode-eyebrow">
                {isWeightLossPlan ? t('Weight loss workout plan') : t('Personalized workout plan')}
              </span>
              <h2>{hasRoutines ? t('Update your workout plan') : t('Create your workout plan')}</h2>
            </div>
            {hasRoutines && (
              <Button size="sm" variant="ghost" onClick={() => setBuilderOpen(false)}>
                {t('Cancel')}
              </Button>
            )}
          </div>
          <p className="wplan-sub">
            {isWeightLossPlan
              ? t('Pick your days and equipment to build a fat-burning routine automatically.')
              : t('Pick your days and equipment to generate a balanced weekly split.')}
          </p>

          <div className="wplan-builder-fields">
            <div className="wplan-field">
              <span className="wplan-field-label">{t('Days per week')}</span>
              <Segmented
                value={daysPerWeek}
                onChange={v => setDaysPerWeek(Number(v))}
                options={[2, 3, 4, 5].map(v => ({ value: v, label: t('{0} days', v) }))}
              />
            </div>

            <div className="wplan-field">
              <span className="wplan-field-label">{t('Equipment')}</span>
              <Segmented
                value={equipment}
                onChange={setEquipment}
                options={[
                  { value: 'gym', label: t('Full Gym') },
                  { value: 'dumbbells', label: t('Dumbbells') },
                  { value: 'bodyweight', label: t('Bodyweight') }
                ]}
              />
            </div>

            <div className="wplan-field">
              <span className="wplan-field-label">{t('Level')}</span>
              <Segmented
                value={experience}
                onChange={setExperience}
                options={[
                  { value: 'beginner', label: t('Beginner') },
                  { value: 'intermediate', label: t('Intermediate') },
                  { value: 'advanced', label: t('Advanced') }
                ]}
              />
            </div>
          </div>

          {previewPlan?.workout && (
            <div className="wplan-preview">
              <div className="fmode-row-between">
                <strong>{previewPlan.workout.name}</strong>
                {avgBurnKcal > 0 && (
                  <span className="tag">{t('~{0} kcal / session', avgBurnKcal)}</span>
                )}
              </div>
              <p>{previewPlan.workout.description}</p>
              {previewWorkout?.schedule?.length > 0 && (
                <div className="wplan-preview-days">
                  {previewWorkout.schedule.map(slot => {
                    const matched = previewWorkout.routines.find(r => r.id === slot.routineId)
                    return (
                      <span key={slot.day} className="wplan-preview-chip">
                        <b>{t(DAYS[slot.day])}</b> · {matched?.name}
                      </span>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          <Button
            variant="primary"
            icon="sparkles"
            className="fmode-full-btn"
            onClick={handleCreateClick}
          >
            {hasRoutines ? t('Update my workout plan') : t('Create my workout plan')}
          </Button>
        </section>
      ) : (
        <div className="fmode-row-between wplan-regen-bar">
          <div>
            <strong>{previewPlan?.workout?.name || t('Active workout plan')}</strong>
            <div className="small muted">{t('{0} routines · {1} days', routines.length, Object.values(S?.week || {}).filter(v => [].concat(v || []).some(Boolean)).length)}</div>
          </div>
          <Button size="sm" variant="secondary" icon="sparkles" onClick={() => setBuilderOpen(true)}>
            {t('Create / regenerate plan')}
          </Button>
        </div>
      )}

      {hasRoutines && (
        <>
          <h4 className="sec">{t('This week’s workouts')}</h4>
          <div className="list plan-week">
            {order.map(d => {
              const ids = [].concat(S?.week?.[d] || []).filter(Boolean)
              const rs = ids.map(id => routines.find(r => r.id === id)).filter(Boolean)
              const totalEx = rs.reduce((sum, r) => sum + (r.ex?.length || 0), 0)
              return (
                <div
                  key={d}
                  className="item plan-day wplan-day-row"
                  data-day={d}
                  aria-label={t(DAYN[d])}
                  onClick={() => assignDay(d)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={e => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      assignDay(d)
                    }
                  }}
                >
                  <span className={'plan-day-n' + (d === todayDow ? ' today' : '')} aria-hidden="true">
                    {t(DAYS[d])}
                  </span>
                  <span className={'lrow-i' + (rs.length ? '' : ' rest')}>
                    <Icon name={rs.length ? glyphOf(rs[0].emoji) : 'moon'} />
                  </span>
                  <div className="grow" style={{ minWidth: 0 }}>
                    <div className="tt">
                      {rs.length ? deriveSessionName(rs.map(r => r.name)) : t('Rest day')}
                    </div>
                    <div className="ss">
                      {rs.length ? exCount(totalEx) : t('Tap to assign a workout')}
                    </div>
                  </div>
                  {rs.length > 0 && <MiniBodyMap routines={rs} body={S.body} />}
                  {rs.length > 0 && (
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={e => {
                        e.stopPropagation()
                        startRoutineFlow(rs.map(r => r.id))
                      }}
                    >
                      {t('Start')}
                    </Button>
                  )}
                </div>
              )
            })}
          </div>

          <h4 className="sec">{t('Your routines')}</h4>
          <div className="list plan-routines">
            {routines.map(r => (
              <div
                key={r.id}
                className="item plan-routine wplan-day-row"
                onClick={() => nav('/plan/r/' + r.id)}
                role="button"
                tabIndex={0}
                onKeyDown={e => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    nav('/plan/r/' + r.id)
                  }
                }}
              >
                <span className="lrow-i">
                  <Icon name={glyphOf(r.emoji)} />
                </span>
                <div className="grow" style={{ minWidth: 0 }}>
                  <div className="tt">{r.name}</div>
                  <div className="ss">{exCount(r.ex?.length || 0)}</div>
                </div>
                <MiniBodyMap routines={[r]} body={S.body} />
                <Button
                  size="sm"
                  variant="tinted"
                  onClick={e => {
                    e.stopPropagation()
                    startRoutineFlow([r.id])
                  }}
                >
                  {t('Start')}
                </Button>
              </div>
            ))}
          </div>
        </>
      )}

      <div className="wplan-quick-actions">
        <Button size="sm" variant="secondary" icon="clipboard" onClick={openStarterPlans}>
          {t('Starter plans')}
        </Button>
        <Button size="sm" variant="secondary" icon="plus" onClick={createBlankRoutine}>
          {t('New routine')}
        </Button>
        {onBrowseExercises && (
          <Button size="sm" variant="ghost" icon="dumbbell" onClick={onBrowseExercises}>
            {t('Browse exercises')}
          </Button>
        )}
      </div>
    </div>
  )
}
