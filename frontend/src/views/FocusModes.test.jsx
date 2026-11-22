// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEF, useStore } from '../store/useStore.js'
import { useNutrition } from '../store/useNutrition.js'
import { useUI } from '../store/useUI.js'
import { todayISO } from '../lib/format.js'
import { localApi, signInLocalDefaultProfile } from '../lib/local-backend.js'
import { mergeStates } from '../lib/sync-merge.js'
import Home from './Home.jsx'
import GoFull, { InviteFriendsCard } from './GoFull.jsx'
import Group from './Group.jsx'
import Library from './Library.jsx'
import FullRoutinePlanView from '../components/FullRoutinePlanView.jsx'
import Heatmap from '../components/Heatmap.jsx'
import { EXIDX } from '../lib/exercises.js'
import { eqAvailable } from '../lib/equipment.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

let host, root, originalS, originalUser, originalNutrition, originalClipboard, originalShare

const clickBtn = async text => {
  const btn = [...host.querySelectorAll('button')].find(
    b => b.textContent.trim() === text || b.getAttribute('aria-label') === text
  )
  expect(btn, `button: ${text}`).toBeTruthy()
  await act(async () => btn.click())
}

const setInput = async (selector, val) => {
  const el = host.querySelector(selector)
  expect(el, selector).toBeTruthy()
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, val)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

const seedState = (patch = {}) => {
  const S = structuredClone(DEF)
  S.targets = {
    dailyCalories: 2200,
    dailyBurn: 500,
    waterMl: 3000,
    macros: { proteinG: 160, carbsG: 220, fatG: 70 },
    proteinGrams: 160,
    carbsGrams: 220,
    fatGrams: 70
  }
  S.bodyweight = [{ d: todayISO(), w: 80 }]
  S.goal = { type: 'fat_loss', targetWeightKg: 75 }
  S.targetHistory = [{ at: Date.now() - 86400000, inputs: { weightKg: 82 } }]
  Object.assign(S, patch)
  useStore.setState({ S, user: { id: 'u1', name: 'Alex' }, ready: true })
}

beforeEach(() => {
  const st = useStore.getState()
  originalS = st.S
  originalUser = st.user
  originalNutrition = { days: useNutrition.getState().days, library: useNutrition.getState().library }
  originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
  originalShare = Object.getOwnPropertyDescriptor(navigator, 'share')
  localStorage.clear()
  window.scrollTo = vi.fn()
  seedState()
  useNutrition.setState({ days: {}, library: {} })
  useUI.setState({ sheets: [], toasts: [], work: null, timer: null })
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  useStore.setState({ S: originalS, user: originalUser })
  useNutrition.setState(originalNutrition)
  useUI.setState({ sheets: [], toasts: [], work: null, timer: null })
  if (originalClipboard) Object.defineProperty(navigator, 'clipboard', originalClipboard)
  else delete navigator.clipboard
  if (originalShare) Object.defineProperty(navigator, 'share', originalShare)
  else delete navigator.share
  localStorage.clear()
})

const renderWithRouter = (node, initialPath = '/home') =>
  act(async () =>
    root.render(
      <MemoryRouter initialEntries={[initialPath]}>
        <Routes>
          <Route path="*" element={node} />
          <Route path="/settings" element={<div>Settings view</div>} />
          <Route path="/food" element={<div>Food diary view</div>} />
        </Routes>
      </MemoryRouter>
    )
  )

describe('Home focus modes', () => {
  it('renders calories mode with macros, hydration increment, expandable meal rows, Settings gear, and respects showWeightCard: false', async () => {
    const today = todayISO()
    useNutrition.setState({
      days: {
        [today]: {
          entries: [
            {
              id: 'entry_1',
              name: 'Oatmeal bowl',
              meal: 'breakfast',
              qty: 1,
              unit: 'bowl',
              nutrients: { calories: 340, protein: 14, carbs: 56, fat: 7 }
            }
          ],
          waterMl: 500
        }
      }
    })
    seedState({ focusMode: 'calories', showWeightCard: false })

    await renderWithRouter(<Home />)

    expect(host.querySelector('.fmode-weight-card')).toBeNull()
    expect(host.querySelector('[aria-label="Settings"]')).toBeTruthy()
    expect(host.querySelector('[aria-label="Macros"]')).toBeTruthy()
    expect(host.querySelector('.fmode-hydration-val').textContent).toContain('0.5')

    await clickBtn('+250 ml')
    expect(useNutrition.getState().days[today].waterMl).toBe(750)

    const breakfastRow = host.querySelector('.fmode-meal-row')
    expect(breakfastRow.getAttribute('aria-expanded')).toBe('false')
    expect(host.querySelector('.fmode-meal-entry')).toBeNull()

    await act(async () => breakfastRow.click())
    expect(breakfastRow.getAttribute('aria-expanded')).toBe('true')
    expect(host.querySelector('.fmode-meal-entry').textContent).toContain('Oatmeal bowl')

    await act(async () => host.querySelector('[aria-label="Add to Breakfast"]').click())
    expect(useUI.getState().sheets).toHaveLength(1)
  })

  it('renders exercise mode with selected day strip, burn card, and training card', async () => {
    seedState({ focusMode: 'exercise' })
    await renderWithRouter(<Home />)

    expect(host.querySelector('.fmode-weight-card')).toBeTruthy()
    expect(host.querySelector('.fmode-burn-card')).toBeTruthy()
    expect(host.querySelector('.fmode-training-card')).toBeTruthy()
    expect(host.querySelector('.fmode-week-strip')).toBeTruthy()
  })

  it('renders full mode with net calories, macros, hydration, compact training card, and burn card', async () => {
    seedState({
      focusMode: 'full',
      routines: [{ id: 'r1', name: 'Upper A', ex: [{ id: '0025', sets: 3, reps: '8' }] }],
      week: { [String(new Date().getDay())]: ['r1'] }
    })
    await renderWithRouter(<Home />)

    expect(host.querySelector('.fmode-combined-card')).toBeTruthy()
    expect(host.querySelector('[aria-label="Macros"]')).toBeTruthy()
    expect(host.querySelector('[aria-label="Hydration"]')).toBeTruthy()
    expect(host.querySelector('.fmode-training-card')).toBeTruthy()
    expect(host.querySelector('.fmode-burn-card')).toBeTruthy()
  })
})

describe('GoFull & InviteFriendsCard', () => {
  it('toggles pricing tiers, unlocks full mode on trial click, and shows Copied! after copying invite', async () => {
    seedState({ focusMode: 'calories' })
    delete navigator.share
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })

    await renderWithRouter(
      <>
        <GoFull />
        <InviteFriendsCard />
      </>,
      '/go-full'
    )

    const monthlyBtn = [...host.querySelectorAll('.fmode-price-option')].find(b => b.textContent.includes('Monthly'))
    expect(monthlyBtn.getAttribute('aria-pressed')).toBe('false')
    await act(async () => monthlyBtn.click())
    expect(monthlyBtn.getAttribute('aria-pressed')).toBe('true')

    const shareBtn = [...host.querySelectorAll('button')].find(b => b.textContent.includes('Share my invite'))
    await act(async () => shareBtn.click())
    expect(writeText).toHaveBeenCalledOnce()
    expect(host.textContent).toContain('Copied!')

    await act(async () => host.querySelector('.fmode-trial-btn').click())
    expect(useStore.getState().S.focusMode).toBe('full')
  })
})

describe('Group view', () => {
  it('shows mode badge, switches Friends/Family, and adds/removes custom members in S.groupMembers', async () => {
    seedState({ focusMode: 'exercise' })
    await renderWithRouter(<Group />, '/group')

    expect(host.querySelector('.fmode-mode-badge').textContent).toBe('Exercise')
    expect(host.querySelector('.fmode-rank-list').textContent).toContain('Maya')

    await clickBtn('Family')
    expect(host.querySelector('.fmode-rank-list').textContent).toContain('Dad')

    await clickBtn('Friends')
    await clickBtn('Add member')
    await setInput('[aria-label="Member name"]', 'Sam')
    await setInput('[aria-label="Target percentage"]', '92')
    await act(async () => host.querySelector('.fmode-group-add-form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))

    expect(useStore.getState().S.groupMembers.friends).toHaveLength(1)
    expect(useStore.getState().S.groupMembers.friends[0]).toMatchObject({ name: 'Sam', pct: 92, custom: true })
    expect(host.querySelector('.fmode-rank-list').textContent).toContain('Sam')

    await clickBtn('Remove Sam')
    expect(useStore.getState().S.groupMembers.friends).toHaveLength(0)
  })
})

describe('FullRoutinePlanView', () => {
  it('renders AppTopBar, MacroBarStrip, HydrationQuickCard, and switches Day/Week/Month scopes', async () => {
    seedState({ focusMode: 'full' })
    await renderWithRouter(<FullRoutinePlanView onEditRoutines={vi.fn()} />, '/plan')

    expect(host.querySelector('[aria-label="Settings"]')).toBeTruthy()
    expect(host.querySelector('[aria-label="Macros"]')).toBeTruthy()
    expect(host.querySelector('[aria-label="Hydration"]')).toBeTruthy()

    await clickBtn('Week')
    expect(host.querySelector('.fmode-week-list')).toBeTruthy()

    await clickBtn('Month')
    expect(host.querySelector('.fmode-month-grid')).toBeTruthy()
  })
})

describe('Heatmap nutrition and activity modes', () => {
  it('renders nutrition mode without Time/Volume toggle and formats items · kcal tooltip', async () => {
    const today = todayISO()
    await renderWithRouter(
      <Heatmap
        S={useStore.getState().S}
        mode="nutrition"
        nutritionDays={{
          [today]: {
            entries: [
              { id: '1', name: 'Eggs', nutrients: { calories: 220 } },
              { id: '2', name: 'Toast', nutrients: { calories: 130 } }
            ]
          }
        }}
      />,
      '/stats'
    )

    expect(host.querySelector('.seg')).toBeNull()
    expect(host.querySelector('.hm-legend').textContent).toContain('Less logged')
    expect(host.querySelector('.hm-legend').textContent).toContain('More logged')
    const loggedCell = host.querySelector(`.hm-c[title^="${today}"]`)
    expect(loggedCell).toBeTruthy()
    expect(loggedCell.getAttribute('title')).toContain('2 items')
    expect(loggedCell.getAttribute('title')).toContain('350 kcal')
    expect(loggedCell.className).not.toContain('l0')
  })

  it('folds S.activities duration using act.d in activity mode', async () => {
    const today = todayISO()
    const S = structuredClone(useStore.getState().S)
    S.workouts = []
    S.activities = [{ id: 'act1', d: today, name: 'Tennis', durationMin: 45 }]

    await renderWithRouter(<Heatmap S={S} mode="activity" />, '/stats')

    const cell = host.querySelector(`.hm-c[title^="${today}"]`)
    expect(cell).toBeTruthy()
    expect(cell.getAttribute('title')).toContain('45 min')
    expect(cell.getAttribute('title')).toContain('1 activity')
  })
})

describe('local-backend nutrition sync contract & sync-merge activities', () => {
  it('round-trips nutrition month index and days/library/rev through localApi', async () => {
    signInLocalDefaultProfile()
    const ym = '2026-11'
    const putRes = await localApi(`/api/nutrition/${ym}`, {
      method: 'PUT',
      body: {
        days: { '2026-11-22': { entries: [{ id: 'f1', name: 'Apple' }], waterMl: 500 } },
        library: { apple: { name: 'Apple', kcal: 95 } }
      }
    })
    expect(putRes.ok).toBe(true)
    expect(putRes.rev).toBe(1)

    const listRes = await localApi('/api/nutrition')
    expect(listRes).toEqual({ months: [ym] })

    const monthRes = await localApi(`/api/nutrition/${ym}`)
    expect(monthRes).toEqual({
      days: { '2026-11-22': { entries: [{ id: 'f1', name: 'Apple' }], waterMl: 500 } },
      library: { apple: { name: 'Apple', kcal: 95 } },
      rev: 1
    })
  })

  it('unions activities and customActivities in mergeStates without losing entries from either device', () => {
    const a = {
      ...structuredClone(DEF),
      _ts: 200,
      activities: [{ id: 'a1', d: '2026-11-20', durationMin: 30, createdAt: 100 }],
      customActivities: [{ id: 'ca1', name: 'Padel' }]
    }
    const b = {
      ...structuredClone(DEF),
      _ts: 150,
      activities: [{ id: 'a2', d: '2026-11-22', durationMin: 50, createdAt: 200 }],
      customActivities: [{ id: 'ca2', name: 'Squash' }]
    }
    const merged = mergeStates(a, b)
    expect(merged.activities.map(x => x.id)).toEqual(['a2', 'a1'])
    expect(merged.customActivities.map(x => x.id).sort()).toEqual(['ca1', 'ca2'])
  })
})

describe('Weight loss plan Exercises -> Workout plan integration', () => {
  it('opens Library as Workout plan for fat_loss, builds a custom dumbbell split on tap, and toggles to All exercises', async () => {
    seedState({ goal: { type: 'fat_loss', targetWeightKg: 75 }, focusMode: 'full', routines: [] })
    await renderWithRouter(<Library />, '/library')

    expect(host.querySelector('h1').textContent).toBe('Workout plan')
    expect(host.textContent).toContain('Weight loss workout plan')

    await clickBtn('3 days')
    await clickBtn('Dumbbells')
    await clickBtn('Create my workout plan')

    const nextS = useStore.getState().S
    expect(nextS.routines).toHaveLength(3)
    expect(Object.keys(nextS.week)).toHaveLength(3)
    nextS.routines.forEach(r => {
      expect(r.ex.length).toBeGreaterThan(0)
      r.ex.forEach(slot => expect(eqAvailable(['dumbbell'], EXIDX[slot.id])).toBe(true))
    })
    expect(host.querySelector('.plan-week').textContent).toContain('Start')

    await clickBtn('All exercises')
    expect(host.querySelector('h1').textContent).toBe('Exercises')
  })

  it('defaults Library to All exercises when goal is muscle_gain', async () => {
    seedState({ goal: { type: 'muscle_gain', targetWeightKg: 85 }, focusMode: 'full', routines: [] })
    await renderWithRouter(<Library />, '/library')

    expect(host.querySelector('h1').textContent).toBe('Exercises')
    expect(host.querySelector('.wplan-seg')).toBeTruthy()
  })
})
