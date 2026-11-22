// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEF, useStore } from '../store/useStore.js'
import { useNutrition } from '../store/useNutrition.js'
import { useUI } from '../store/useUI.js'
import { FORMS } from '../lib/gamification/forms.js'
import { CharacterSheetModal } from './CharacterSheetModal.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

let host, root, originalS, originalNutrition

const clickBtn = async text => {
  const btn = [...host.querySelectorAll('button')].find(b => b.textContent.trim().includes(text))
  expect(btn, `button: ${text}`).toBeTruthy()
  await act(async () => btn.click())
}

beforeEach(() => {
  originalS = useStore.getState().S
  originalNutrition = { days: useNutrition.getState().days, recipes: useNutrition.getState().recipes }
  const S = structuredClone(DEF)
  S.workouts = [
    {
      id: 'w1',
      d: '2026-11-22',
      entries: [{ id: '0025', sets: [{ w: 80, r: 8, done: true }] }],
      vol: 640,
      dur: 2400
    }
  ]
  useStore.setState({ S, user: { id: 'u1', name: 'Alex' }, ready: true })
  useNutrition.setState({ days: {}, recipes: [] })
  useUI.setState({ sheets: [], toasts: [] })
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  useStore.setState({ S: originalS })
  useNutrition.setState(originalNutrition)
})

describe('CharacterSheetModal', () => {
  it('renders SpiderRadarChart inside .character-radar-box without .center positioning class and shows all 5 attributes', () => {
    act(() => root.render(<CharacterSheetModal close={vi.fn()} />))

    const radarBox = host.querySelector('.character-radar-box')
    expect(radarBox).toBeTruthy()
    expect(radarBox.classList.contains('center')).toBe(false)
    expect(radarBox.closest('.center')).toBeNull()
    expect(radarBox.querySelector('.spider-chart-svg')).toBeTruthy()

    const text = host.textContent
    for (const label of ['Strength', 'Endurance', 'Agility', 'Vitality', 'Discipline', 'Overall:']) {
      expect(text).toContain(label)
    }
    for (const axis of ['STR', 'END', 'AGI', 'VIT', 'DIS']) {
      expect(radarBox.textContent).toContain(axis)
    }
  })

  it('renders canonical form names on the Forms tab instead of Tier N fallbacks', async () => {
    act(() => root.render(<CharacterSheetModal close={vi.fn()} />))

    await clickBtn('Forms')
    const text = host.textContent
    for (const form of FORMS) {
      expect(text).toContain(form.name)
      expect(text).toContain(`Unlocks at Level ${form.minLevel}`)
    }
    expect(text).not.toContain('Tier 2')
  })
})
