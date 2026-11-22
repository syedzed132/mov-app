import { useEffect, useRef, useState } from 'react'
import { fmtVol, isoOf, todayISO, MONTHS, weekStartOf, weekDayOffset } from '../lib/format.js'
import { workoutDay, workoutDuration, sessionVolume } from '../lib/history.js'
import { t, tn } from '../lib/i18n.js'
import { tappable } from '../lib/use-sheet-keyboard.js'
import { Segmented } from './ui.jsx'
import { dayNoteOf, dayNoteLine } from '../lib/day-notes.js'
import { computeDayTotals } from '../lib/nutrition/totals.js'

const normalizeMetric = value => value === 'vol' ? 'vol' : 'time'

// GitHub-style activity heatmap, shaded by the selected time/volume metric or nutrition kcal per day.
export default function Heatmap({ S, onDay, metric: selectedMetric, onMetricChange, mode = 'activity', nutritionDays = null }) {
  const wrapRef = useRef(null)
  const isNutrition = mode === 'nutrition'
  const [localMetric, setLocalMetric] = useState(() => normalizeMetric(selectedMetric ?? S?.heatmapMetric))
  useEffect(() => { if (wrapRef.current) wrapRef.current.scrollLeft = wrapRef.current.scrollWidth }, [])

  const metric = normalizeMetric(selectedMetric ?? localMetric)
  const metricValue = isNutrition ? 'kcal' : metric === 'vol' ? 'vol' : 'min'
  const changeMetric = value => {
    const next = normalizeMetric(value)
    if (selectedMetric == null) setLocalMetric(next)
    onMetricChange?.(next)
  }

  const agg = {}
  if (isNutrition) {
    Object.entries(nutritionDays || {}).forEach(([day, data]) => {
      const entries = data?.entries
      if (!Array.isArray(entries) || entries.length === 0) return
      const kcal = Math.round(computeDayTotals(entries).calories || 0)
      agg[day] = { n: entries.length, kcal }
    })
  } else {
    ;(S.workouts || []).forEach(w => {
      const day = workoutDay(w)
      if (!day) return
      const a = agg[day] = agg[day] || { n: 0, actN: 0, vol: 0, min: 0 }
      a.n++
      // Recounted from the sets (sessionVolume), so units, per-side and the warm-up switch apply.
      a.vol += sessionVolume(w, S)
      a.min += Math.max(0, Math.round(workoutDuration(w) / 60000))
    })
    ;(S.activities || []).forEach(act => {
      const day = act?.d || act?.date || (act?.createdAt ? isoOf(new Date(act.createdAt)) : null)
      if (!day) return
      const a = agg[day] = agg[day] || { n: 0, actN: 0, vol: 0, min: 0 }
      a.actN++
      a.min += Math.max(0, Number(act.durationMin) || 0)
    })
  }
  const values = Object.values(agg).map(a => a[metricValue]).filter(v => v > 0).sort((a, b) => a - b)
  const q = p => (values.length ? values[Math.min(values.length - 1, Math.floor(p * values.length))] : 0)
  const t1 = q(0.25), t2 = q(0.5), t3 = q(0.75)
  const level = a => !a ? 0 : !a[metricValue] ? 1 : a[metricValue] >= t3 ? 4 : a[metricValue] >= t2 ? 3 : a[metricValue] >= t1 ? 2 : 1

  const today = new Date(); today.setHours(12, 0, 0, 0)
  const ws = weekStartOf(S)
  const end = new Date(today); end.setDate(today.getDate() - weekDayOffset(today.getDay(), ws))
  const start = new Date(end); start.setDate(end.getDate() - 52 * 7)

  const dayLabels = Array(7).fill(null)
  dayLabels[weekDayOffset(1, ws)] = 'Mon'
  dayLabels[weekDayOffset(3, ws)] = 'Wed'
  dayLabels[weekDayOffset(5, ws)] = 'Fri'

  const months = [], cols = []
  let lastMonth = -1
  for (let wk = 0; wk <= 52; wk++) {
    const colStart = new Date(start); colStart.setDate(start.getDate() + wk * 7)
    const mo = colStart.getMonth()
    const showM = mo !== lastMonth && colStart.getDate() <= 7 && wk < 51
    months.push(<span key={wk}>{showM ? t(MONTHS[mo]) : ''}</span>)
    if (colStart.getDate() <= 7) lastMonth = mo
    const cells = []
    for (let d = 0; d < 7; d++) {
      const day = new Date(colStart); day.setDate(colStart.getDate() + d)
      const key = isoOf(day)
      const a = agg[key]
      // A day off with a note (#261): outlined, its note in the tooltip, and tappable like a
      // trained day so the note can be read (and changed) on a phone too.
      const note = !a && dayNoteOf(S, key)
      const cls = 'hm-c l' + level(a) + (note ? ' noted' : '') + (key === todayISO() ? ' today' : '') + (day > today ? ' future' : '')
      let tip = ''
      if (a) {
        if (isNutrition) {
          tip = ` · ${tn('{0} item', '{0} items', a.n)} · ${a.kcal} kcal`
        } else {
          const parts = []
          if (a.n) parts.push(tn('{0} workout', '{0} workouts', a.n))
          if (a.actN) parts.push(tn('{0} activity', '{0} activities', a.actN))
          parts.push(t('{0} min', a.min))
          if (a.vol > 0 || a.n > 0) parts.push(fmtVol(a.vol, S.unit))
          tip = ' · ' + parts.join(' · ')
        }
      } else if (note) {
        tip = ` · ${dayNoteLine(note, t)}`
      }
      cells.push(<div key={d} className={cls}
        title={key + tip}
        {...tappable(a || note ? () => onDay?.(key) : undefined)} />)
    }
    cols.push(<div key={wk} className="hm-col">{cells}</div>)
  }

  return <>
    {!isNutrition && (
      <Segmented value={metric} onChange={changeMetric}
        options={[{ value: 'time', label: t('Time') }, { value: 'vol', label: t('Volume') }]} />
    )}
    <div className="hm-wrap" ref={wrapRef}>
      <div className="hm-months" style={{ marginInlineStart: 30 }}>{months}</div>
      <div className="hm-body">
        <div className="hm-days">{dayLabels.map((lbl, i) => <span key={i}>{lbl ? t(lbl) : ''}</span>)}</div>
        <div className="hm-grid">{cols}</div>
      </div>
    </div>
    <div className="hm-legend">{t(isNutrition ? 'Less logged' : metric === 'vol' ? 'Less volume' : 'Less time')} <div className="hm-c l0" /><div className="hm-c l1" /><div className="hm-c l2" /><div className="hm-c l3" /><div className="hm-c l4" /> {t(isNutrition ? 'More logged' : metric === 'vol' ? 'More volume' : 'More time')}</div>
  </>
}
