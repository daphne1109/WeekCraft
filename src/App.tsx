import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { defaultRoutineDefaults, defaultSchedulingPreferences, seededData, STORAGE_KEY, timetableForWeek, type CalendarBlock, type Commitment, type PlannerData, type RepeatType, type RoutineDefaults, type SchedulingPreferences, type PlanSnapshot } from './planner-data'
import { Dashboard } from './Dashboard'
import { DayOverview } from './DayOverview'
import { PlanHistory, ReplanDialog, ReplanReview } from './PlanHistory'
import { makeAllocationDrafts, makeCatchUpDrafts, makeReallocationDraft, makeReplanDraft } from './smart-allocation'
import type { AllocationRequest, ReallocationDraft, ReplanDraft } from './smart-allocation'

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const CALENDAR_START = 6
const CALENDAR_END = 23
const HOURS = Array.from({ length: CALENDAR_END - CALENDAR_START }, (_, index) => index + CALENDAR_START)
const DEFAULT_WEEK = '2026-08-31'
const ACTIVE_WEEK_KEY = 'weekcraft-active-week'
const TIME_OPTIONS = Array.from({ length: 129 }, (_, index) => index / 4)
type BlockDraft = Omit<CalendarBlock, 'id'> & { id?: string }
type CommitmentDraft = Omit<Commitment, 'id'> & { id?: string }
type SeriesScope = 'one' | 'following' | 'all'
type SeriesAction = { block: CalendarBlock; operation: 'edit' | 'move' | 'resize' | 'delete' }

function loadData(): PlannerData {
  try { const saved = localStorage.getItem(STORAGE_KEY); if (!saved) return seededData; const loaded = JSON.parse(saved) as PlannerData; return { ...loaded, planSnapshots: loaded.planSnapshots ?? [], blocks: loaded.blocks.map((block) => block.execution ? block : { ...block, execution: block.completed ? { status: 'completed', actualMinutes: block.actualMinutes ?? (block.end - block.start) * 60 } : (block.actualMinutes ?? 0) > 0 ? { status: 'partial', actualMinutes: block.actualMinutes } : undefined }) } } catch { return seededData }
}
const hours = (minutes: number) => `${minutes / 60}h`
const blockMinutes = (block: CalendarBlock) => (block.end - block.start) * 60
const formatTime = (value: number) => `${String(Math.floor(value)).padStart(2, '0')}:${String(Math.round((value % 1) * 60)).padStart(2, '0')}`
const newDraft = (day: number): BlockDraft => ({ title: '', type: 'allocation', day, start: 9, end: 10, repeat: 'none' })
const newCommitment = (): CommitmentDraft => ({ name: '', targetMinutes: 4 * 60, color: '#728b70', priority: 'medium' })
const addDays = (week: string, days: number) => { const date = new Date(`${week}T00:00:00Z`); date.setUTCDate(date.getUTCDate() + days); return date.toISOString().slice(0, 10) }
const singaporeNow = () => { const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Singapore', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).reduce<Record<string, string>>((all, part) => ({ ...all, [part.type]: part.value }), {}); const date = `${parts.year}-${parts.month}-${parts.day}`, day = (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7; return { weekStart: addDays(date, -day), day, time: Number(parts.hour) + Number(parts.minute) / 60 } }
const weekDates = (week: string) => Array.from({ length: 7 }, (_, index) => new Date(`${addDays(week, index)}T00:00:00Z`))
const shortDate = (date: Date) => date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const dayNumber = (date: Date) => date.getUTCDate()
const isoWeek = (week: string) => { const date = new Date(`${week}T00:00:00Z`); const day = date.getUTCDay() || 7; date.setUTCDate(date.getUTCDate() + 4 - day); const year = new Date(Date.UTC(date.getUTCFullYear(), 0, 1)); return Math.ceil((((date.getTime() - year.getTime()) / 86400000) + 1) / 7) }
const arrangeOverlaps = (blocks: CalendarBlock[]) => {
  const laneEnds: number[] = []
  const positioned = [...blocks].sort((a, b) => a.start - b.start || a.end - b.end).map((block) => {
    let lane = laneEnds.findIndex((end) => end <= block.start)
    if (lane === -1) { lane = laneEnds.length; laneEnds.push(block.end) } else laneEnds[lane] = block.end
    return { block, lane }
  })
  return positioned.map((item) => ({ ...item, lanes: laneEnds.length }))
}

function App() {
  const [data, setData] = useState<PlannerData>(loadData)
  const [activeDay, setActiveDay] = useState(0)
  const [activeWeek, setActiveWeek] = useState(() => localStorage.getItem(ACTIVE_WEEK_KEY) ?? DEFAULT_WEEK)
  const [currentTime, setCurrentTime] = useState(singaporeNow)
  const [draft, setDraft] = useState<BlockDraft | null>(null)
  const [draggedId, setDraggedId] = useState<string | null>(null)
  const [draggedCommitmentId, setDraggedCommitmentId] = useState<string | null>(null)
  const [dragPreview, setDragPreview] = useState<CalendarBlock | null>(null)
  const [contextMenu, setContextMenu] = useState<{ block: CalendarBlock; x: number; y: number } | null>(null)
  const [seriesAction, setSeriesAction] = useState<SeriesAction | null>(null)
  const [recurrenceEditScope, setRecurrenceEditScope] = useState<SeriesScope | null>(null)
  const suppressPostDragClick = useRef(false)
  const importInput = useRef<HTMLInputElement>(null)
  const [calendarFilterId, setCalendarFilterId] = useState('all')
  const [resize, setResize] = useState<{ id: string; top: number; height: number; edge: 'start' | 'end' } | null>(null)
  const [resizePreview, setResizePreview] = useState<CalendarBlock | null>(null)
  const [commitmentDraft, setCommitmentDraft] = useState<CommitmentDraft | null>(null)
  const [targetEditorOpen, setTargetEditorOpen] = useState(false)
  const [routineDraft, setRoutineDraft] = useState<RoutineDefaults | null>(null)
  const [preferencesDraft, setPreferencesDraft] = useState<SchedulingPreferences | null>(null)
  const [view, setView] = useState<'planner' | 'dashboard' | 'day' | 'plans'>('planner')
  const [allocationDraft, setAllocationDraft] = useState<CalendarBlock[] | null>(null)
  const [reallocationDraft, setReallocationDraft] = useState<ReallocationDraft | null>(null)
  const [lastReallocation, setLastReallocation] = useState<CalendarBlock[] | null>(null)
  const [replanOpen, setReplanOpen] = useState(false)
  const [replanInput, setReplanInput] = useState<{ days: number; reason: string; targets: Record<string, number> } | null>(null)
  const [replanDraft, setReplanDraft] = useState<ReplanDraft | null>(null)
  useEffect(() => { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)) }, [data])
  useEffect(() => { localStorage.setItem(ACTIVE_WEEK_KEY, activeWeek) }, [activeWeek])
  useEffect(() => { const interval = window.setInterval(() => setCurrentTime(singaporeNow()), 60000); return () => window.clearInterval(interval) }, [])
  const isCurrentWeek = (block: CalendarBlock) => (block.weekStart ?? DEFAULT_WEEK) === activeWeek
  useEffect(() => {
    setData((current) => current.blocks.some((block) => (block.weekStart ?? DEFAULT_WEEK) === activeWeek && block.type === 'fixed') ? current : { ...current, blocks: [...current.blocks, ...timetableForWeek(activeWeek)] })
  }, [activeWeek])
  const blocksForWeek = (week: string) => {
    const oneOffBlocks = data.blocks.filter((block) => (block.weekStart ?? DEFAULT_WEEK) === week)
    const recurring = (data.recurringBlocks ?? []).filter((block) => (block.weekStart ?? DEFAULT_WEEK) <= week && (!block.untilWeek || week <= block.untilWeek)).flatMap((block) => {
      const days = block.repeat === 'daily' ? [0, 1, 2, 3, 4, 5, 6] : block.repeat === 'weekdays' ? [0, 1, 2, 3, 4] : [block.day]
      return days.filter((day) => !block.excludedOccurrences?.includes(`${week}:${day}`)).map((day) => ({ ...block, id: `${block.id}:${week}:${day}`, day, recurrenceTemplateId: block.id }))
    })
    return oneOffBlocks.some((block) => block.type === 'fixed') ? [...oneOffBlocks, ...recurring] : [...oneOffBlocks, ...timetableForWeek(week), ...recurring]
  }
  const currentBlocks = useMemo(() => blocksForWeek(activeWeek), [data.blocks, data.recurringBlocks, activeWeek])
  const currentWeekDates = useMemo(() => weekDates(activeWeek), [activeWeek])
  const calendarBlocks = useMemo(() => currentBlocks.filter((block) => calendarFilterId === 'all' || block.commitmentId === calendarFilterId), [currentBlocks, calendarFilterId])
  const routineDefaults = data.routineDefaults ?? defaultRoutineDefaults
  const schedulingPreferences = data.schedulingPreferences ?? defaultSchedulingPreferences
  const summary = useMemo(() => {
    const sum = (types: string[]) => currentBlocks.filter((block) => types.includes(block.type)).reduce((total, block) => total + blockMinutes(block), 0)
    const fixed = sum(['fixed']), flexible = sum(['allocation', 'buffer']), personal = sum(['personal'])
    const planned = Array.from({ length: 7 }, (_, day) => currentBlocks.filter((block) => block.day === day).sort((a, b) => a.start - b.start).reduce<{ end: number; minutes: number }>((acc, block) => block.start >= acc.end ? { end: block.end, minutes: acc.minutes + (block.end - block.start) * 60 } : { end: Math.max(acc.end, block.end), minutes: acc.minutes + Math.max(0, block.end - acc.end) * 60 }, { end: 0, minutes: 0 }).minutes).reduce((total, minutes) => total + minutes, 0)
    return { fixed, flexible, personal, planned, free: 12 * 7 * 60 - planned }
  }, [currentBlocks])
  const commitmentFor = (id?: string) => data.commitments.find((commitment) => commitment.id === id)
  const scheduled = (commitment: Commitment) => currentBlocks.filter((block) => block.commitmentId === commitment.id && (block.type === 'allocation' || block.type === 'buffer')).reduce((total, block) => total + blockMinutes(block), 0)
  const fixedFor = (commitment: Commitment) => currentBlocks.filter((block) => block.commitmentId === commitment.id && block.type === 'fixed').reduce((total, block) => total + blockMinutes(block), 0)
  const resetPlanner = () => { if (window.confirm('Reset the planner to the seeded Week 36 example?')) { setData(seededData); setActiveWeek(DEFAULT_WEEK) } }
  const clearSchedule = () => { if (window.confirm('Clear this week’s calendar blocks while keeping your commitment items?')) setData((current) => ({ ...current, blocks: current.blocks.filter((block) => !isCurrentWeek(block)) })) }
  const loadTimetable = () => {
    if (!window.confirm('Replace current fixed timetable blocks with the timetable from your Week 36 screenshot? Flexible blocks will be kept.')) return
    setData((current) => ({ ...current, blocks: [...current.blocks.filter((block) => !isCurrentWeek(block) || block.type !== 'fixed'), ...timetableForWeek(activeWeek)] }))
  }
  const exportPlanner = () => {
    const payload = JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), activeWeek, planner: data }, null, 2)
    const url = URL.createObjectURL(new Blob([payload], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `weekcraft-backup-${activeWeek}.json`
    link.click()
    URL.revokeObjectURL(url)
  }
  const importPlanner = (file?: File) => {
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as unknown
        const envelope = parsed as { activeWeek?: string; planner?: PlannerData }
        const imported = envelope.planner ?? parsed as PlannerData
        if (!Array.isArray(imported.commitments) || !Array.isArray(imported.blocks)) throw new Error('Invalid Weekcraft backup')
        if (window.confirm('Replace the current local planner with this imported backup?')) {
          setData(imported)
          setActiveWeek(envelope.activeWeek ?? DEFAULT_WEEK)
          setCalendarFilterId('all')
        }
      } catch { window.alert('That file is not a valid Weekcraft JSON backup.') }
    }
    reader.readAsText(file)
  }
  const addRoutine = (kind: 'sleep' | 'lunch' | 'dinner' | 'commute') => {
    const templates: Record<typeof kind, Omit<CalendarBlock, 'id'>[]> = {
      sleep: [{ title: 'Sleep', type: 'personal', day: 0, start: 23, end: 31, repeat: 'daily' }],
      lunch: [{ title: 'Lunch', type: 'personal', day: 0, start: routineDefaults.lunchStart, end: routineDefaults.lunchEnd, repeat: 'daily' }],
      dinner: [{ title: 'Dinner', type: 'personal', day: 0, start: routineDefaults.dinnerStart, end: routineDefaults.dinnerEnd, repeat: 'daily' }],
      commute: [{ title: 'Commute', type: 'personal', day: 0, start: routineDefaults.commuteMorningStart, end: routineDefaults.commuteMorningEnd, repeat: 'weekdays' }, { title: 'Commute', type: 'personal', day: 0, start: routineDefaults.commuteEveningStart, end: routineDefaults.commuteEveningEnd, repeat: 'weekdays' }],
    }
    setData((current) => ({ ...current, recurringBlocks: [...(current.recurringBlocks ?? []), ...templates[kind].filter((template) => !(current.recurringBlocks ?? []).some((block) => block.title === template.title && block.start === template.start && block.end === template.end && block.repeat === template.repeat)).map((template) => ({ ...template, id: crypto.randomUUID(), weekStart: activeWeek }))] }))
  }
  const openBlock = (block?: CalendarBlock, day = activeDay) => block?.recurrenceTemplateId ? setSeriesAction({ block, operation: 'edit' }) : setDraft(block ? { ...block } : newDraft(day))
  const overlaps = (candidate: CalendarBlock) => currentBlocks.some((block) => block.id !== candidate.id && block.day === candidate.day && candidate.start < block.end && candidate.end > block.start)
  const persistCandidate = (candidate: CalendarBlock, allowOverlap = false) => {
    if (!allowOverlap && overlaps(candidate) && !window.confirm('This block overlaps an existing event. Keep the overlap?')) return false
    setData((current) => candidate.recurrenceTemplateId ? { ...current, recurringBlocks: (current.recurringBlocks ?? []).map((block) => block.id === candidate.recurrenceTemplateId ? { ...candidate, id: block.id, weekStart: block.weekStart, recurrenceTemplateId: undefined } : block) } : { ...current, blocks: current.blocks.some((block) => block.id === candidate.id) ? current.blocks.map((block) => block.id === candidate.id ? candidate : block) : [...current.blocks, candidate] })
    return true
  }
  const saveBlock = () => {
    if (!draft || !draft.title.trim() || draft.end <= draft.start) return
    const next = { ...draft, id: draft.id ?? crypto.randomUUID(), title: draft.title.trim(), weekStart: activeWeek } as CalendarBlock
    if (next.recurrenceTemplateId && recurrenceEditScope) {
      const templateId = next.recurrenceTemplateId
      const occurrenceKey = `${activeWeek}:${next.day}`
      setData((current) => {
        const templates = current.recurringBlocks ?? []
        const template = templates.find((block) => block.id === templateId)
        if (!template) return current
        if (recurrenceEditScope === 'all') return { ...current, recurringBlocks: templates.map((block) => block.id === templateId ? { ...next, id: templateId, weekStart: template.weekStart, untilWeek: template.untilWeek, excludedOccurrences: template.excludedOccurrences, recurrenceTemplateId: undefined } : block) }
        if (recurrenceEditScope === 'following') return { ...current, recurringBlocks: [...templates.map((block) => block.id === templateId ? { ...block, untilWeek: addDays(activeWeek, -7) } : block), { ...next, id: crypto.randomUUID(), weekStart: activeWeek, recurrenceTemplateId: undefined, excludedOccurrences: [] }] }
        return { ...current, recurringBlocks: templates.map((block) => block.id === templateId ? { ...block, excludedOccurrences: [...(block.excludedOccurrences ?? []), occurrenceKey] } : block), blocks: [...current.blocks, { ...next, id: crypto.randomUUID(), weekStart: activeWeek, repeat: 'none', recurrenceTemplateId: undefined }] }
      })
      setDraft(null)
      setRecurrenceEditScope(null)
      return
    }
    if (next.repeat && next.repeat !== 'none' && !next.recurrenceTemplateId) {
      if (overlaps(next) && !window.confirm('This block overlaps an existing event. Keep the overlap?')) return
      setData((current) => ({ ...current, recurringBlocks: [...(current.recurringBlocks ?? []), next] }))
      setDraft(null)
    } else if (persistCandidate(next)) setDraft(null)
  }
  const deleteBlock = () => {
    if (draft?.recurrenceTemplateId && !draft.locked && window.confirm(`Delete the entire recurring series “${draft.title}”?`)) setData((current) => ({ ...current, recurringBlocks: (current.recurringBlocks ?? []).filter((block) => block.id !== draft.recurrenceTemplateId) }))
    else if (draft?.id && !draft.locked && window.confirm(`Delete “${draft.title}”?`)) setData((current) => ({ ...current, blocks: current.blocks.filter((block) => block.id !== draft.id) }))
    setDraft(null)
  }
  const deleteContextBlock = () => {
    const block = contextMenu?.block
    if (!block || block.locked) return
    if (block.recurrenceTemplateId) {
      if (window.confirm(`Delete the entire recurring series “${block.title}”?`)) setData((current) => ({ ...current, recurringBlocks: (current.recurringBlocks ?? []).filter((item) => item.id !== block.recurrenceTemplateId) }))
    } else if (window.confirm(`Delete “${block.title}”?`)) setData((current) => ({ ...current, blocks: current.blocks.filter((item) => item.id !== block.id) }))
    setContextMenu(null)
  }
  const chooseSeriesAction = (scope: SeriesScope) => {
    const action = seriesAction
    if (!action?.block.recurrenceTemplateId) return
    const templateId = action.block.recurrenceTemplateId
    if (action.operation === 'edit') {
      setRecurrenceEditScope(scope)
      setDraft({ ...action.block })
      setSeriesAction(null)
      return
    }
    const occurrenceKey = `${activeWeek}:${action.block.day}`
    setData((current) => {
      const templates = current.recurringBlocks ?? []
      if (action.operation === 'delete') {
        if (scope === 'all') return { ...current, recurringBlocks: templates.filter((block) => block.id !== templateId) }
        if (scope === 'following') return { ...current, recurringBlocks: templates.map((block) => block.id === templateId ? { ...block, untilWeek: addDays(activeWeek, -7) } : block) }
        return { ...current, recurringBlocks: templates.map((block) => block.id === templateId ? { ...block, excludedOccurrences: [...(block.excludedOccurrences ?? []), occurrenceKey] } : block) }
      }
      const template = templates.find((block) => block.id === templateId)
      if (!template) return current
      if (scope === 'all') return { ...current, recurringBlocks: templates.map((block) => block.id === templateId ? { ...action.block, id: templateId, weekStart: template.weekStart, untilWeek: template.untilWeek, excludedOccurrences: template.excludedOccurrences, recurrenceTemplateId: undefined } : block) }
      if (scope === 'following') return { ...current, recurringBlocks: [...templates.map((block) => block.id === templateId ? { ...block, untilWeek: addDays(activeWeek, -7) } : block), { ...action.block, id: crypto.randomUUID(), weekStart: activeWeek, recurrenceTemplateId: undefined, excludedOccurrences: [] }] }
      return { ...current, recurringBlocks: templates.map((block) => block.id === templateId ? { ...block, excludedOccurrences: [...(block.excludedOccurrences ?? []), occurrenceKey] } : block), blocks: [...current.blocks, { ...action.block, id: crypto.randomUUID(), weekStart: activeWeek, repeat: 'none', recurrenceTemplateId: undefined }] }
    })
    setSeriesAction(null)
  }
  const saveCommitment = () => {
    if (!commitmentDraft?.name.trim() || commitmentDraft.targetMinutes < 0) return
    const next = { ...commitmentDraft, id: commitmentDraft.id ?? crypto.randomUUID(), name: commitmentDraft.name.trim() } as Commitment
    setData((current) => ({ ...current, commitments: commitmentDraft.id ? current.commitments.map((item) => item.id === next.id ? next : item) : [...current.commitments, next] }))
    setCommitmentDraft(null)
  }
  const deleteCommitment = () => {
    if (!commitmentDraft?.id || !window.confirm(`Delete “${commitmentDraft.name}” and unlink its blocks?`)) return
    setData((current) => ({ commitments: current.commitments.filter((item) => item.id !== commitmentDraft.id), blocks: current.blocks.map((block) => block.commitmentId === commitmentDraft.id ? { ...block, commitmentId: undefined } : block) }))
    setCommitmentDraft(null)
  }
  const updateTarget = (id: string, targetMinutes: number) => setData((current) => ({ ...current, commitments: current.commitments.map((item) => item.id === id ? { ...item, targetMinutes: Math.max(0, targetMinutes) } : item) }))
  const previewDrop = (event: React.DragEvent<HTMLDivElement>, day: number) => {
    event.preventDefault()
    const block = currentBlocks.find((item) => item.id === draggedId)
    const commitment = data.commitments.find((item) => item.id === draggedCommitmentId)
    if ((!block || block.locked) && !commitment) return
    const rect = event.currentTarget.getBoundingClientRect(), duration = block ? block.end - block.start : 1
    const raw = CALENDAR_START + ((event.clientY - rect.top) / rect.height) * HOURS.length
    const start = Math.max(CALENDAR_START, Math.min(CALENDAR_END - duration, Math.round(raw * 4) / 4))
    setDragPreview({ id: 'drag-preview', title: block?.title ?? `${commitment?.name} focus`, commitmentId: block?.commitmentId ?? commitment?.id, type: block?.type ?? 'allocation', day, start, end: start + duration })
  }
  const completeDrop = (event: React.DragEvent<HTMLDivElement>, day: number) => {
    event.preventDefault()
    const block = currentBlocks.find((item) => item.id === draggedId)
    const commitment = data.commitments.find((item) => item.id === draggedCommitmentId)
    const preview = dragPreview
    if (preview && block && !block.locked) {
      suppressPostDragClick.current = true
      const candidate = { ...block, day, start: preview.start, end: preview.end }
      if (candidate.recurrenceTemplateId) setSeriesAction({ block: candidate, operation: 'move' })
      else persistCandidate(candidate, true)
    }
    if (preview && !block && commitment) persistCandidate({ id: crypto.randomUUID(), title: `${commitment.name} focus`, commitmentId: commitment.id, type: 'allocation', day, start: preview.start, end: preview.end, weekStart: activeWeek })
    setDraggedId(null)
    setDraggedCommitmentId(null)
    setDragPreview(null)
  }
  const resizeCandidate = (block: CalendarBlock, event: PointerEvent, currentResize: NonNullable<typeof resize>) => {
    const raw = CALENDAR_START + ((event.clientY - currentResize.top) / currentResize.height) * HOURS.length
    const snapped = Math.round(raw * 4) / 4
    return currentResize.edge === 'start' ? { ...block, start: Math.max(CALENDAR_START, Math.min(block.end - .25, snapped)) } : { ...block, end: Math.max(block.start + .25, Math.min(CALENDAR_END, snapped)) }
  }
  useEffect(() => {
    if (!resize) return
    const previewResize = (event: PointerEvent) => {
      const block = currentBlocks.find((item) => item.id === resize.id)
      if (block) setResizePreview(resizeCandidate(block, event, resize))
    }
    const completeResize = (event: PointerEvent) => {
      const block = currentBlocks.find((item) => item.id === resize.id)
      if (block) {
        const candidate = resizeCandidate(block, event, resize)
        if (candidate.recurrenceTemplateId) setSeriesAction({ block: candidate, operation: 'resize' })
        else persistCandidate(candidate, true)
      }
      setResize(null)
      setResizePreview(null)
    }
    window.addEventListener('pointermove', previewResize)
    window.addEventListener('pointerup', completeResize)
    return () => { window.removeEventListener('pointermove', previewResize); window.removeEventListener('pointerup', completeResize) }
  }, [resize, currentBlocks])
  const placementPreview = dragPreview ?? resizePreview
  const goToday = () => { const now = singaporeNow(); setCurrentTime(now); setActiveWeek(now.weekStart); setActiveDay(now.day) }
  const updateActual = (block: CalendarBlock, actualMinutes: number, completed: boolean) => {
    if (block.recurrenceTemplateId) return
    setData((current) => ({ ...current, blocks: current.blocks.map((item) => item.id === block.id ? { ...item, actualMinutes, completed } : item) }))
  }
  const createAllocationDraft = (request?: AllocationRequest) => setAllocationDraft(makeAllocationDrafts({ blocks: currentBlocks, commitments: data.commitments, weekStart: activeWeek, startHour: schedulingPreferences.focusStart, endHour: schedulingPreferences.focusEnd, maxDailyMinutes: schedulingPreferences.dailyFlexibleMinutes, request }))
  const createCatchUpDraft = () => setAllocationDraft(makeCatchUpDrafts({ blocks: currentBlocks, commitments: data.commitments, weekStart: activeWeek, startHour: schedulingPreferences.focusStart, endHour: schedulingPreferences.focusEnd, maxDailyMinutes: schedulingPreferences.dailyFlexibleMinutes }))
  const applyAllocationDraft = () => {
    if (!allocationDraft?.length) return
    setData((current) => ({ ...current, blocks: [...current.blocks, ...allocationDraft] }))
    setAllocationDraft(null)
    setView('planner')
  }
  const createReallocationDraft = (request: AllocationRequest) => setReallocationDraft(makeReallocationDraft({ blocks: currentBlocks, commitments: data.commitments, weekStart: activeWeek, startHour: schedulingPreferences.focusStart, endHour: schedulingPreferences.focusEnd, request }))
  const applyReallocationDraft = () => {
    if (!reallocationDraft || (!reallocationDraft.additions.length && !reallocationDraft.moves.length)) return
    setLastReallocation([...data.blocks])
    setData((current) => ({ ...current, blocks: [...current.blocks.map((block) => reallocationDraft.moves.find((move) => move.before.id === block.id)?.after ?? block), ...reallocationDraft.additions] }))
    setReallocationDraft(null)
    setView('planner')
  }
  const undoReallocation = () => { if (lastReallocation) { setData((current) => ({ ...current, blocks: lastReallocation })); setLastReallocation(null) } }
  const openReplan = () => { const now = singaporeNow(); setCurrentTime(now); setActiveWeek(now.weekStart); setActiveDay(now.day); setReplanOpen(true) }
  const reviewReplan = (days: number, reason: string, targets: Record<string, number>) => {
    const now = singaporeNow(), thisWeekDays = Array.from({ length: Math.min(days, 7 - now.day) }, (_, index) => now.day + index), nextWeekDays = Array.from({ length: Math.max(0, days - thisWeekDays.length) }, (_, index) => index)
    const first = makeReplanDraft({ blocks: blocksForWeek(now.weekStart), commitments: data.commitments, weekStart: now.weekStart, startHour: schedulingPreferences.focusStart, endHour: schedulingPreferences.focusEnd, maxDailyMinutes: schedulingPreferences.dailyFlexibleMinutes, allowedDays: thisWeekDays, requestedMinutesByItem: targets })
    const nextWeek = addDays(now.weekStart, 7)
    const second = nextWeekDays.length ? makeReplanDraft({ blocks: blocksForWeek(nextWeek), commitments: data.commitments, weekStart: nextWeek, startHour: schedulingPreferences.focusStart, endHour: schedulingPreferences.focusEnd, maxDailyMinutes: schedulingPreferences.dailyFlexibleMinutes, allowedDays: nextWeekDays, requestedMinutesByItem: first.unresolvedMinutesByItem }) : { additions: [], removals: [], unresolvedMinutesByItem: first.unresolvedMinutesByItem }
    setReplanInput({ days, reason, targets }); setReplanDraft({ additions: [...first.additions, ...second.additions], removals: [...first.removals, ...second.removals], unresolvedMinutesByItem: second.unresolvedMinutesByItem }); setReplanOpen(false)
  }
  const applyReplan = () => {
    if (!replanDraft || !replanInput) return
    const now = singaporeNow(), rangeStart = addDays(now.weekStart, now.day), rangeEnd = addDays(rangeStart, replanInput.days - 1)
    setLastReallocation([...data.blocks])
    setData((current) => {
      const inRange = (block: CalendarBlock) => { const date = addDays(block.weekStart ?? DEFAULT_WEEK, block.day); return date >= rangeStart && date <= rangeEnd }
      const before = current.blocks.filter(inRange)
      const virtualFixed = [now.weekStart, addDays(now.weekStart, 7)].flatMap((week) => current.blocks.some((block) => (block.weekStart ?? DEFAULT_WEEK) === week && block.type === 'fixed') ? [] : timetableForWeek(week))
      const nextBlocks = [...current.blocks.filter((block) => !replanDraft.removals.some((removed) => removed.id === block.id)), ...virtualFixed, ...replanDraft.additions]
      const after = nextBlocks.filter(inRange)
      const summarize = (block: CalendarBlock) => ({ id: block.id, title: block.title, commitmentId: block.commitmentId, day: block.day, start: block.start, end: block.end })
      const snapshot: PlanSnapshot = { id: crypto.randomUUID(), createdAt: new Date().toISOString(), rangeStart, rangeEnd, reason: replanInput.reason || undefined, requestedMinutesByItem: replanInput.targets, beforeBlocks: before, afterBlocks: after, added: replanDraft.additions.map(summarize), removed: replanDraft.removals.map(summarize), moved: [], unresolvedMinutesByItem: replanDraft.unresolvedMinutesByItem }
      return { ...current, blocks: nextBlocks, planSnapshots: [snapshot, ...(current.planSnapshots ?? [])] }
    })
    setReplanDraft(null); setReplanInput(null); setView('planner')
  }
  const updateExecution = (block: CalendarBlock, update: Partial<NonNullable<CalendarBlock['execution']>>) => {
    if (block.recurrenceTemplateId) return
    setData((current) => ({ ...current, blocks: current.blocks.map((item) => item.id === block.id ? (() => { const execution = { status: item.completed ? 'completed' as const : (item.actualMinutes ?? 0) ? 'partial' as const : 'planned' as const, actualMinutes: item.actualMinutes, ...item.execution, ...update }; return { ...item, execution, actualMinutes: execution.actualMinutes ?? 0, completed: execution.status === 'completed' } })() : item) }))
  }
  const selectDayDate = (date: string) => { const day = (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7; setActiveWeek(addDays(date, -day)); setActiveDay(day) }
  const activeDate = addDays(activeWeek, activeDay)
  const replanProtectedByDay = Array.from({ length: 7 }, (_, index) => { const now = singaporeNow(), offset = now.day + index, week = addDays(now.weekStart, Math.floor(offset / 7) * 7), day = offset % 7; return blocksForWeek(week).filter((block) => block.day === day && (block.type === 'fixed' || block.type === 'personal' || block.locked || block.pinned || block.recurrenceTemplateId || ['completed', 'partial'].includes(block.execution?.status ?? (block.completed ? 'completed' : (block.actualMinutes ?? 0) ? 'partial' : 'planned')))).reduce((sum, block) => sum + blockMinutes(block), 0) })

  const navigation = <div className="topbar-actions"><button className={`ghost-button ${view === 'planner' ? 'nav-active' : ''}`} onClick={() => setView('planner')}>Calendar</button><button className={`ghost-button ${view === 'day' ? 'nav-active' : ''}`} onClick={() => { goToday(); setView('day') }}>Today</button><button className={`ghost-button ${view === 'dashboard' ? 'nav-active' : ''}`} onClick={() => setView('dashboard')}>Dashboard</button><button className={`ghost-button ${view === 'plans' ? 'nav-active' : ''}`} onClick={() => setView('plans')}>Plans</button><button className="avatar" aria-label="Profile">Y</button></div>
  if (view === 'day') return <main className="app-shell"><header className="topbar"><div className="brand"><span className="brand-mark">◒</span><span>Weekcraft</span></div><div className="week-switcher"><strong>{shortDate(new Date(`${activeDate}T00:00:00Z`))}</strong><span>Asia/Singapore</span></div>{navigation}</header><DayOverview date={activeDate} blocks={currentBlocks.filter((block) => block.day === activeDay)} commitments={data.commitments} isPast={activeDate < addDays(currentTime.weekStart, currentTime.day)} onDate={selectDayDate} onReplan={openReplan} onExecution={updateExecution} /><AnimatePresence>{replanOpen && <ReplanDialog commitments={data.commitments} protectedByDay={replanProtectedByDay} maxDays={7} onClose={() => setReplanOpen(false)} onReview={reviewReplan} />}{replanDraft && <ReplanReview removals={replanDraft.removals} additions={replanDraft.additions} unresolved={replanDraft.unresolvedMinutesByItem} onBack={() => { setReplanDraft(null); setReplanOpen(true) }} onApply={applyReplan} />}</AnimatePresence></main>
  if (view === 'plans') return <main className="app-shell"><header className="topbar"><div className="brand"><span className="brand-mark">◒</span><span>Weekcraft</span></div><div className="week-switcher"><strong>Plan archive</strong><span>Local-first history</span></div>{navigation}</header><PlanHistory snapshots={data.planSnapshots ?? []} commitments={data.commitments} /></main>
  if (view === 'dashboard') return <main className="app-shell">
    <header className="topbar">
      <div className="brand"><span className="brand-mark">◒</span><span>Weekcraft</span></div>
      <div className="week-switcher"><button onClick={() => setActiveWeek((week) => addDays(week, -7))} aria-label="Previous week">‹</button><strong>Week {isoWeek(activeWeek)}</strong><span>{shortDate(currentWeekDates[0])} — {shortDate(currentWeekDates[6])}</span><button className="today-button" onClick={goToday}>Today</button><button onClick={() => setActiveWeek((week) => addDays(week, 7))} aria-label="Next week">›</button></div>
      {navigation}
    </header>
    <Dashboard commitments={data.commitments} blocks={currentBlocks} preferences={schedulingPreferences} onPreferences={() => setPreferencesDraft({ ...schedulingPreferences })} onAdjustTargets={() => setTargetEditorOpen(true)} onActualChange={updateActual} onAllocate={() => createAllocationDraft()} onCatchUp={createCatchUpDraft} onReallocate={createReallocationDraft} onUndo={undoReallocation} canUndo={Boolean(lastReallocation)} onReplan={openReplan} />
    <AnimatePresence>{targetEditorOpen && <TargetEditor commitments={data.commitments} onChange={updateTarget} onClose={() => setTargetEditorOpen(false)} />}{preferencesDraft && <SchedulingPreferencesEditor draft={preferencesDraft} onChange={setPreferencesDraft} onClose={() => setPreferencesDraft(null)} onSave={() => { setData((current) => ({ ...current, schedulingPreferences: preferencesDraft })); setPreferencesDraft(null) }} />}{allocationDraft && <AllocationDraftDialog blocks={allocationDraft} commitments={data.commitments} onClose={() => setAllocationDraft(null)} onApply={applyAllocationDraft} />}{reallocationDraft && <ReallocationDialog draft={reallocationDraft} commitments={data.commitments} onClose={() => setReallocationDraft(null)} onApply={applyReallocationDraft} />}{replanOpen && <ReplanDialog commitments={data.commitments} protectedByDay={replanProtectedByDay} maxDays={7} onClose={() => setReplanOpen(false)} onReview={reviewReplan} />}{replanDraft && <ReplanReview removals={replanDraft.removals} additions={replanDraft.additions} unresolved={replanDraft.unresolvedMinutesByItem} onBack={() => { setReplanDraft(null); setReplanOpen(true) }} onApply={applyReplan} />}</AnimatePresence>
  </main>

  return <main className="app-shell">
    <header className="topbar">
      <div className="brand"><span className="brand-mark">◒</span><span>Weekcraft</span></div>
      <div className="week-switcher"><button onClick={() => setActiveWeek((week) => addDays(week, -7))} aria-label="Previous week">‹</button><strong>Week {isoWeek(activeWeek)}</strong><span>{shortDate(currentWeekDates[0])} — {shortDate(currentWeekDates[6])}</span><button className="today-button" onClick={goToday}>Today</button><button onClick={() => setActiveWeek((week) => addDays(week, 7))} aria-label="Next week">›</button></div>
      {navigation}
    </header>
    <section className="intro-row">
      <div><p className="eyebrow">YOUR WEEK, AT A GLANCE</p><h1>Make room for what matters.</h1><p className="subtitle">Your fixed commitments are in. Now place your energy with intention.</p></div>
      <div className="intro-actions"><button className="ghost-button" onClick={openReplan}>↻ New plan from today</button><button className="ghost-button" onClick={exportPlanner}>Export JSON</button><button className="ghost-button" onClick={() => importInput.current?.click()}>Import JSON</button><input ref={importInput} className="visually-hidden" type="file" accept="application/json,.json" onChange={(event) => { importPlanner(event.target.files?.[0]); event.target.value = '' }} /><button className="ghost-button" onClick={clearSchedule}>Clear blocks</button><button className="ghost-button" onClick={resetPlanner}>↻ Reset example</button><button className="ghost-button" onClick={loadTimetable}>↓ Load timetable</button><button className="primary-button" onClick={() => openBlock()}>＋ Add block</button></div>
    </section>
    <section className="stat-row" aria-label="Weekly totals">
      <Stat label="Fixed time" value={hours(summary.fixed)} detail="Classes & meetings" tone="blue" /><Stat label="Flexible time" value={hours(summary.flexible)} detail="Study, work & buffer" tone="coral" /><Stat label="Personal time" value={hours(summary.personal)} detail="Meals & routines" tone="lavender" /><Stat label="Remaining capacity" value={hours(summary.free)} detail="Of your 84h weekly allowance" tone="sage" />
    </section>
    <section className="planner-layout">
      <div className="calendar-card">
        <div className="calendar-toolbar"><div><h2>Weekly plan</h2><span>Asia/Singapore · 15-minute blocks</span></div><div className="calendar-tools"><label className="filter-control">Show<select value={calendarFilterId} onChange={(event) => setCalendarFilterId(event.target.value)}><option value="all">All items</option>{data.commitments.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label><div className="legend"><i className="fixed-dot" /> Fixed <i className="flex-dot" /> Flexible <i className="personal-dot" /> Personal</div></div></div>
        <button className="floating-add" onClick={() => openBlock()} aria-label="Add a calendar block">＋ <span>Add time</span></button>
        <div className="calendar-wrap"><div className="calendar-head"><div className="time-spacer" />{DAYS.map((day, index) => <button className={`day-head ${activeDay === index ? 'active' : ''}`} onClick={() => setActiveDay(index)} key={day}><span>{day}</span><b>{dayNumber(currentWeekDates[index])}</b></button>)}</div><div className="overnight-row"><span>Overnight</span>{DAYS.map((day, index) => <div key={day}>{calendarBlocks.filter((block) => block.day === index && block.end > CALENDAR_END).map((block) => <button key={block.id} onClick={() => openBlock(block)}>{block.title} · {hours(blockMinutes(block))}</button>)}</div>)}</div>
          <div className="calendar-body"><div className="time-axis">{HOURS.map((hour) => <span key={hour}>{String(hour).padStart(2, '0')}:00</span>)}</div><div className="day-columns">{DAYS.map((day, dayIndex) => <div className={`day-column ${draggedId || draggedCommitmentId ? 'drop-target' : ''}`} onDoubleClick={() => openBlock(undefined, dayIndex)} onDragOver={(event) => previewDrop(event, dayIndex)} onDrop={(event) => completeDrop(event, dayIndex)} key={day}>{HOURS.map((hour) => <div className="hour-line" key={hour} />)}{activeWeek === currentTime.weekStart && dayIndex === currentTime.day && currentTime.time >= CALENDAR_START && currentTime.time <= CALENDAR_END && <div className="current-time-line" style={{ top: `${((currentTime.time - CALENDAR_START) / HOURS.length) * 100}%` }}><i /></div>}{placementPreview?.day === dayIndex && (() => { const commitment = commitmentFor(placementPreview.commitmentId), top = ((placementPreview.start - CALENDAR_START) / HOURS.length) * 100, height = ((placementPreview.end - placementPreview.start) / HOURS.length) * 100; return <motion.div initial={{ opacity: 0, scale: .98 }} animate={{ opacity: 1, scale: 1 }} className="calendar-block drag-preview" style={{ top: `${top}%`, height: `${height}%`, '--block-color': commitment?.color ?? '#8d8a79' } as React.CSSProperties}><strong>{placementPreview.title}</strong><span>{formatTime(placementPreview.start)} – {formatTime(placementPreview.end)}</span></motion.div> })()}{arrangeOverlaps(calendarBlocks.filter((block) => block.day === dayIndex && block.start < CALENDAR_END)).map(({ block, lane, lanes }) => {
            const commitment = commitmentFor(block.commitmentId), top = ((block.start - CALENDAR_START) / HOURS.length) * 100, height = ((block.end - block.start) / HOURS.length) * 100
            return <motion.article layout draggable={!block.locked && resize?.id !== block.id} onDragStart={(event) => { if (resize?.id === block.id) { event.preventDefault(); return }; suppressPostDragClick.current = true; setDraggedCommitmentId(null); setDraggedId(block.id) }} onDragEnd={() => { setDraggedId(null); setDragPreview(null); window.setTimeout(() => { suppressPostDragClick.current = false }, 350) }} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ type: 'spring', stiffness: 320, damping: 26 }} className={`calendar-block ${block.type} ${block.locked ? 'is-locked' : ''} ${draggedId === block.id ? 'is-dragging' : ''}`} onClick={(event) => { event.stopPropagation(); if (suppressPostDragClick.current) return; openBlock(block) }} onContextMenu={(event) => { event.preventDefault(); event.stopPropagation(); setContextMenu({ block, x: event.clientX, y: event.clientY }) }} style={{ top: `${top}%`, height: `${height}%`, left: `calc(${lane * (100 / lanes)}% + 4px)`, width: `calc(${100 / lanes}% - 8px)`, right: 'auto', '--block-color': commitment?.color ?? '#8d8a79' } as React.CSSProperties} key={block.id}><strong>{block.title}</strong><span>{formatTime(block.start)} – {formatTime(block.end)} {block.locked ? '· 🔒' : ''}</span>{!block.locked && <><button draggable={false} className="resize-handle resize-start" aria-label={`Extend ${block.title} earlier`} onDragStart={(event) => event.preventDefault()} onPointerDown={(event) => { event.preventDefault(); event.stopPropagation(); event.currentTarget.setPointerCapture(event.pointerId); const parent = event.currentTarget.parentElement?.parentElement; if (parent) setResize({ id: block.id, top: parent.getBoundingClientRect().top, height: parent.getBoundingClientRect().height, edge: 'start' }) }} /><button draggable={false} className="resize-handle resize-end" aria-label={`Extend ${block.title} later`} onDragStart={(event) => event.preventDefault()} onPointerDown={(event) => { event.preventDefault(); event.stopPropagation(); event.currentTarget.setPointerCapture(event.pointerId); const parent = event.currentTarget.parentElement?.parentElement; if (parent) setResize({ id: block.id, top: parent.getBoundingClientRect().top, height: parent.getBoundingClientRect().height, edge: 'end' }) }} /></>}</motion.article>
          })}</div>)}</div></div>
        </div>
      </div>
      <aside className="sidebar">
        <section className="focus-card"><div className="focus-icon">✦</div><div><p className="eyebrow">WEEKLY RHYTHM</p><h2>{hours(summary.planned)} planned</h2><p>{summary.free >= 0 ? `${hours(summary.free)} remains within your 84h planning allowance.` : `${hours(Math.abs(summary.free))} over your 84h planning allowance.`}</p></div></section>
        <section className="routine-card"><div className="routine-head"><div><p className="eyebrow">RECURRING BASICS</p><h2>Set the frame of your week</h2></div><button className="configure-button" onClick={() => setRoutineDraft({ ...routineDefaults })}>Configure</button></div><div><button onClick={() => addRoutine('sleep')}>☾ Sleep</button><button onClick={() => addRoutine('lunch')}>⌁ Lunch</button><button onClick={() => addRoutine('dinner')}>☼ Dinner</button><button onClick={() => addRoutine('commute')}>↔ Commute</button></div></section>
        <section className="commitments-card"><div className="card-title"><div><p className="eyebrow">COMMITMENTS</p><h2>Target progress</h2></div><div className="commitment-actions"><button className="small-button" onClick={() => setTargetEditorOpen(true)}>Set all</button><button className="icon-button" onClick={() => setCommitmentDraft(newCommitment())} aria-label="Add commitment">＋</button></div></div><div className="commitment-list">{data.commitments.map((commitment) => {
          const allocated = scheduled(commitment), fixed = fixedFor(commitment), remaining = commitment.targetMinutes - allocated, progress = Math.min(100, (allocated / commitment.targetMinutes) * 100)
          return <motion.button layout draggable onDragStart={() => { setDraggedId(null); setDraggedCommitmentId(commitment.id) }} onDragEnd={() => { setDraggedCommitmentId(null); setDragPreview(null) }} className={`commitment ${remaining < 0 ? 'over-target' : ''} ${draggedCommitmentId === commitment.id ? 'is-dragging' : ''}`} onClick={() => setCommitmentDraft({ ...commitment })} key={commitment.id}><div className="commitment-line"><span className="color-dot" style={{ background: commitment.color }} /><strong>{commitment.name}</strong><span className="drag-hint" title="Drag to calendar">⋮⋮</span><span className="target-label">{hours(allocated)} / {hours(commitment.targetMinutes)}</span></div><div className="progress-track"><span style={{ width: `${progress}%`, background: commitment.color }} /></div><div className="commitment-meta"><span>{remaining >= 0 ? `${hours(remaining)} to allocate` : `⚠ ${hours(Math.abs(remaining))} over target`}</span>{fixed > 0 && <span>{hours(fixed)} fixed</span>}</div></motion.button>
        })}</div></section>
        <section className="tip-card"><span>⌁</span><p><strong>Start small.</strong> Add your recurring basics first, then protect the work that needs deep focus.</p></section>
      </aside>
    </section>
    <AnimatePresence>{draft && <BlockEditor draft={draft} commitments={data.commitments} onChange={setDraft} onClose={() => setDraft(null)} onSave={saveBlock} onDelete={deleteBlock} />}{commitmentDraft && <CommitmentEditor draft={commitmentDraft} onChange={setCommitmentDraft} onClose={() => setCommitmentDraft(null)} onSave={saveCommitment} onDelete={deleteCommitment} />}{targetEditorOpen && <TargetEditor commitments={data.commitments} onChange={updateTarget} onClose={() => setTargetEditorOpen(false)} />}{routineDraft && <RoutineEditor draft={routineDraft} onChange={setRoutineDraft} onClose={() => setRoutineDraft(null)} onSave={() => { setData((current) => ({ ...current, routineDefaults: routineDraft })); setRoutineDraft(null) }} />}{seriesAction && <SeriesActionDialog action={seriesAction} onChoose={chooseSeriesAction} onClose={() => setSeriesAction(null)} />}{allocationDraft && <AllocationDraftDialog blocks={allocationDraft} commitments={data.commitments} onClose={() => setAllocationDraft(null)} onApply={applyAllocationDraft} />}{replanOpen && <ReplanDialog commitments={data.commitments} protectedByDay={replanProtectedByDay} maxDays={7} onClose={() => setReplanOpen(false)} onReview={reviewReplan} />}{replanDraft && <ReplanReview removals={replanDraft.removals} additions={replanDraft.additions} unresolved={replanDraft.unresolvedMinutesByItem} onBack={() => { setReplanDraft(null); setReplanOpen(true) }} onApply={applyReplan} />}{contextMenu && <motion.menu className="context-menu" initial={{ opacity: 0, scale: .96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: .96 }} style={{ left: Math.min(contextMenu.x, window.innerWidth - 190), top: Math.min(contextMenu.y, window.innerHeight - 155) }}><button onClick={() => { openBlock(contextMenu.block); setContextMenu(null) }}>Edit block</button><button onClick={() => { persistCandidate({ ...contextMenu.block, locked: !contextMenu.block.locked }); setContextMenu(null) }}>{contextMenu.block.locked ? 'Unlock block' : 'Lock block'}</button><button className="context-delete" disabled={contextMenu.block.locked} onClick={() => { if (contextMenu.block.recurrenceTemplateId) { setSeriesAction({ block: contextMenu.block, operation: 'delete' }); setContextMenu(null) } else deleteContextBlock() }}>Delete {contextMenu.block.recurrenceTemplateId ? 'series' : 'block'}</button></motion.menu>}</AnimatePresence>
  </main>
}
function Stat({ label, value, detail, tone }: { label: string; value: string; detail: string; tone: string }) { return <article className={`stat ${tone}`}><p>{label}</p><strong>{value}</strong><span>{detail}</span></article> }
function BlockEditor({ draft, commitments, onChange, onClose, onSave, onDelete }: { draft: BlockDraft; commitments: Commitment[]; onChange: (draft: BlockDraft) => void; onClose: () => void; onSave: () => void; onDelete: () => void }) {
  const update = <K extends keyof BlockDraft>(key: K, value: BlockDraft[K]) => onChange({ ...draft, [key]: value })
  return <motion.div className="modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={onClose}><motion.form className="block-editor" initial={{ opacity: 0, y: 18, scale: .98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 12, scale: .98 }} onMouseDown={(event) => event.stopPropagation()} onSubmit={(event) => { event.preventDefault(); onSave() }}>
    <div className="editor-head"><div><p className="eyebrow">{draft.id ? 'EDIT BLOCK' : 'NEW BLOCK'}</p><h2>{draft.id ? 'Refine this time' : 'Place a new block'}</h2></div><button type="button" className="close-button" onClick={onClose}>×</button></div>
    <label>Title<input autoFocus value={draft.title} placeholder="e.g. FIT3181 revision" onChange={(event) => update('title', event.target.value)} /></label>
    <div className="field-grid"><label>Day<select value={draft.day} onChange={(event) => update('day', Number(event.target.value))}>{DAYS.map((day, index) => <option value={index} key={day}>{day}</option>)}</select></label><label>Type<select value={draft.type} onChange={(event) => update('type', event.target.value as CalendarBlock['type'])}><option value="fixed">Fixed timetable</option><option value="allocation">Study / Work allocation</option><option value="personal">Meal / Personal</option><option value="buffer">Buffer</option></select></label></div>
    <label>Repeat<select value={draft.repeat ?? 'none'} onChange={(event) => update('repeat', event.target.value as RepeatType)}><option value="none">Does not repeat</option><option value="daily">Every day</option><option value="weekdays">Every weekday (Mon–Fri)</option><option value="weekly">Weekly on this day</option></select></label>
    <label>Commitment item<select value={draft.commitmentId ?? ''} onChange={(event) => update('commitmentId', event.target.value || undefined)}><option value="">No target / personal time</option>{commitments.map((commitment) => <option key={commitment.id} value={commitment.id}>{commitment.name}</option>)}</select></label>
    <div className="field-grid"><label>Start<select value={draft.start} onChange={(event) => update('start', Number(event.target.value))}>{TIME_OPTIONS.filter((time) => time < 24).map((time) => <option value={time} key={time}>{formatTime(time)}</option>)}</select></label><label>End<select value={draft.end} onChange={(event) => update('end', Number(event.target.value))}>{TIME_OPTIONS.filter((time) => time > draft.start && time <= draft.start + 16).map((time) => <option value={time} key={time}>{formatTime(time % 24)}{time >= 24 ? ' (+1)' : ''}</option>)}</select></label></div>
    <label className="lock-row"><input type="checkbox" checked={Boolean(draft.locked)} onChange={(event) => update('locked', event.target.checked)} /> Lock this block</label><label className="lock-row"><input type="checkbox" checked={Boolean(draft.pinned)} onChange={(event) => update('pinned', event.target.checked)} /> Keep this block in place during reallocation</label>
    <p className="editor-note">Duration: <strong>{draft.end > draft.start ? hours((draft.end - draft.start) * 60) : 'Choose a valid time range'}</strong> · Times snap to 15 minutes.</p>
    <div className="editor-actions">{draft.id && <button type="button" className="delete-button" disabled={draft.locked} onClick={onDelete}>Delete</button>}<span /><button type="button" className="ghost-button" onClick={onClose}>Cancel</button><button className="primary-button" disabled={!draft.title.trim() || draft.end <= draft.start}>Save block</button></div>
  </motion.form></motion.div>
}
function CommitmentEditor({ draft, onChange, onClose, onSave, onDelete }: { draft: CommitmentDraft; onChange: (draft: CommitmentDraft) => void; onClose: () => void; onSave: () => void; onDelete: () => void }) {
  const update = <K extends keyof CommitmentDraft>(key: K, value: CommitmentDraft[K]) => onChange({ ...draft, [key]: value })
  return <motion.div className="modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={onClose}><motion.form className="block-editor" initial={{ opacity: 0, y: 18, scale: .98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 12, scale: .98 }} onMouseDown={(event) => event.stopPropagation()} onSubmit={(event) => { event.preventDefault(); onSave() }}>
    <div className="editor-head"><div><p className="eyebrow">{draft.id ? 'EDIT COMMITMENT' : 'NEW COMMITMENT'}</p><h2>{draft.id ? 'Shape your target' : 'Add a commitment'}</h2></div><button type="button" className="close-button" onClick={onClose}>×</button></div>
    <label>Name<input autoFocus value={draft.name} placeholder="e.g. FIT3143" onChange={(event) => update('name', event.target.value)} /></label><div className="field-grid"><label>Weekly study/work target<input type="number" min="0" step="0.25" value={draft.targetMinutes / 60} onChange={(event) => update('targetMinutes', Number(event.target.value) * 60)} /></label><label>Priority<select value={draft.priority} onChange={(event) => update('priority', event.target.value as Commitment['priority'])}><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option></select></label></div>
    <div className="field-grid"><label>Colour<input type="color" value={draft.color} onChange={(event) => update('color', event.target.value)} /></label><label>Deadline (optional)<input type="date" value={draft.deadline ?? ''} onChange={(event) => update('deadline', event.target.value || undefined)} /></label></div><label>Remarks (optional)<input value={draft.remarks ?? ''} placeholder="Assessment, interview, focus area…" onChange={(event) => update('remarks', event.target.value || undefined)} /></label>
    <p className="editor-note">Targets measure <strong>flexible study/work time only</strong>. Fixed classes are shown separately.</p><div className="editor-actions">{draft.id && <button type="button" className="delete-button" onClick={onDelete}>Delete</button>}<span /><button type="button" className="ghost-button" onClick={onClose}>Cancel</button><button className="primary-button" disabled={!draft.name.trim()}>Save commitment</button></div>
  </motion.form></motion.div>
}
function TargetEditor({ commitments, onChange, onClose }: { commitments: Commitment[]; onChange: (id: string, targetMinutes: number) => void; onClose: () => void }) {
  return <motion.div className="modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={onClose}><motion.section className="block-editor target-editor" initial={{ opacity: 0, y: 18, scale: .98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 12, scale: .98 }} onMouseDown={(event) => event.stopPropagation()}>
    <div className="editor-head"><div><p className="eyebrow">WEEKLY WORK TARGETS</p><h2>Set everything at once</h2></div><button type="button" className="close-button" onClick={onClose}>×</button></div><p className="target-intro">These are flexible study/work targets. Fixed classes and meetings remain tracked separately.</p>
    <div className="target-table"><div className="target-table-head"><span>Commitment</span><span>Hours / week</span></div>{commitments.map((commitment) => <div className="target-row" key={commitment.id}><div><span className="color-dot" style={{ background: commitment.color }} /><strong>{commitment.name}</strong><small>{commitment.priority} priority</small></div><label><input aria-label={`${commitment.name} weekly target`} type="number" min="0" step="0.25" value={commitment.targetMinutes / 60} onChange={(event) => onChange(commitment.id, Number(event.target.value) * 60)} /><span>h</span></label></div>)}</div>
    <div className="editor-actions"><span /><button className="primary-button" onClick={onClose}>Done</button></div>
  </motion.section></motion.div>
}
function RoutineEditor({ draft, onChange, onClose, onSave }: { draft: RoutineDefaults; onChange: (draft: RoutineDefaults) => void; onClose: () => void; onSave: () => void }) {
  const update = (key: keyof RoutineDefaults, value: number) => onChange({ ...draft, [key]: value })
  const choices = TIME_OPTIONS.filter((time) => time <= 24)
  const timeSelect = (label: string, key: keyof RoutineDefaults) => <label>{label}<select value={draft[key]} onChange={(event) => update(key, Number(event.target.value))}>{choices.map((time) => <option value={time} key={time}>{formatTime(time % 24)}</option>)}</select></label>
  return <motion.div className="modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={onClose}><motion.section className="block-editor" initial={{ opacity: 0, y: 18, scale: .98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 12, scale: .98 }} onMouseDown={(event) => event.stopPropagation()}>
    <div className="editor-head"><div><p className="eyebrow">ROUTINE DEFAULTS</p><h2>Set routine times</h2></div><button type="button" className="close-button" onClick={onClose}>×</button></div><p className="target-intro">These defaults are used the next time you add a Lunch, Dinner, or Commute recurring series.</p>
    <div className="routine-settings"><h3>Lunch</h3><div className="field-grid">{timeSelect('Start', 'lunchStart')}{timeSelect('End', 'lunchEnd')}</div><h3>Dinner</h3><div className="field-grid">{timeSelect('Start', 'dinnerStart')}{timeSelect('End', 'dinnerEnd')}</div><h3>Weekday commute</h3><div className="field-grid">{timeSelect('Morning start', 'commuteMorningStart')}{timeSelect('Morning end', 'commuteMorningEnd')}{timeSelect('Evening start', 'commuteEveningStart')}{timeSelect('Evening end', 'commuteEveningEnd')}</div></div>
    <div className="editor-actions"><span /><button type="button" className="ghost-button" onClick={onClose}>Cancel</button><button className="primary-button" onClick={onSave}>Save defaults</button></div>
  </motion.section></motion.div>
}
function SchedulingPreferencesEditor({ draft, onChange, onClose, onSave }: { draft: SchedulingPreferences; onChange: (draft: SchedulingPreferences) => void; onClose: () => void; onSave: () => void }) {
  const update = <K extends keyof SchedulingPreferences>(key: K, value: SchedulingPreferences[K]) => onChange({ ...draft, [key]: value })
  const times = TIME_OPTIONS.filter((time) => time >= CALENDAR_START && time <= CALENDAR_END)
  return <motion.div className="modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={onClose}><motion.section className="block-editor" initial={{ opacity: 0, y: 18, scale: .98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 12, scale: .98 }} onMouseDown={(event) => event.stopPropagation()}>
    <div className="editor-head"><div><p className="eyebrow">FOCUS PREFERENCES</p><h2>Set a sustainable rhythm</h2></div><button type="button" className="close-button" onClick={onClose}>×</button></div><p className="target-intro">The draft allocator will only place new focus blocks inside this window and will stop once the daily flexible-work limit is reached. Existing blocks remain unchanged.</p>
    <div className="field-grid"><label>Earliest focus time<select value={draft.focusStart} onChange={(event) => update('focusStart', Number(event.target.value))}>{times.filter((time) => time < draft.focusEnd).map((time) => <option value={time} key={time}>{formatTime(time)}</option>)}</select></label><label>Latest focus end<select value={draft.focusEnd} onChange={(event) => update('focusEnd', Number(event.target.value))}>{times.filter((time) => time > draft.focusStart).map((time) => <option value={time} key={time}>{formatTime(time)}</option>)}</select></label></div><label>Daily flexible-work limit<input type="number" min="1" max="16" step="0.25" value={draft.dailyFlexibleMinutes / 60} onChange={(event) => update('dailyFlexibleMinutes', Math.max(60, Number(event.target.value) * 60))} /></label><p className="editor-note">Current limit: <strong>{hours(draft.dailyFlexibleMinutes)} of flexible work a day</strong>.</p><div className="editor-actions"><span /><button type="button" className="ghost-button" onClick={onClose}>Cancel</button><button className="primary-button" onClick={onSave}>Save preferences</button></div>
  </motion.section></motion.div>
}
function SeriesActionDialog({ action, onChoose, onClose }: { action: SeriesAction; onChoose: (scope: SeriesScope) => void; onClose: () => void }) {
  const verb = action.operation === 'delete' ? 'Delete' : action.operation === 'move' ? 'Move' : action.operation === 'resize' ? 'Resize' : 'Edit'
  return <motion.div className="modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={onClose}><motion.section className="block-editor series-dialog" initial={{ opacity: 0, y: 18, scale: .98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 12, scale: .98 }} onMouseDown={(event) => event.stopPropagation()}>
    <div className="editor-head"><div><p className="eyebrow">RECURRING EVENT</p><h2>{verb} recurring block</h2></div><button type="button" className="close-button" onClick={onClose}>×</button></div><p className="target-intro">Choose how broadly to apply this change to <strong>{action.block.title}</strong>.</p><div className="series-options"><button onClick={() => onChoose('one')}><strong>{verb} this event only</strong><span>Keep every other occurrence unchanged.</span></button><button onClick={() => onChoose('following')}><strong>{verb} this and following</strong><span>Apply the change from this week onward.</span></button><button onClick={() => onChoose('all')}><strong>{verb} all events</strong><span>Apply the change to the complete series.</span></button></div><div className="editor-actions"><span /><button type="button" className="ghost-button" onClick={onClose}>Cancel</button></div>
  </motion.section></motion.div>
}
function AllocationDraftDialog({ blocks, commitments, onClose, onApply }: { blocks: CalendarBlock[]; commitments: Commitment[]; onClose: () => void; onApply: () => void }) {
  const total = blocks.reduce((sum, block) => sum + blockMinutes(block), 0)
  return <motion.div className="modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={onClose}><motion.section className="block-editor allocation-draft" initial={{ opacity: 0, y: 18, scale: .98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 12, scale: .98 }} onMouseDown={(event) => event.stopPropagation()}>
    <div className="editor-head"><div><p className="eyebrow">SMART ALLOCATION · DRAFT</p><h2>{blocks.length ? 'Review your suggested plan' : 'No free slots found'}</h2></div><button type="button" className="close-button" onClick={onClose}>×</button></div>
    <p className="target-intro">This draft fills free 15-minute slots from 06:00–23:00, prioritising high-priority items and earlier deadlines. It never moves fixed, locked, or existing blocks.</p>
    {blocks.length > 0 && <><p className="editor-note"><strong>{hours(total)}</strong> across {blocks.length} suggested focus blocks. You can cancel, then adjust targets or blocks before generating another draft.</p><div className="draft-list">{blocks.map((block) => <div key={block.id}><span className="color-dot" style={{ background: commitments.find((item) => item.id === block.commitmentId)?.color ?? '#728b70' }} /><strong>{block.title}</strong><span> · {DAYS[block.day]} {formatTime(block.start)}–{formatTime(block.end)}</span></div>)}</div></>}
    <div className="editor-actions"><span /><button type="button" className="ghost-button" onClick={onClose}>Discard draft</button>{blocks.length > 0 && <button className="primary-button" onClick={onApply}>Add {blocks.length} blocks</button>}</div>
  </motion.section></motion.div>
}
function ReallocationDialog({ draft, commitments, onClose, onApply }: { draft: ReallocationDraft; commitments: Commitment[]; onClose: () => void; onApply: () => void }) {
  const totalAdded = draft.additions.reduce((sum, block) => sum + blockMinutes(block), 0)
  const hasChanges = draft.additions.length || draft.moves.length
  const colourFor = (id?: string) => commitments.find((item) => item.id === id)?.color ?? '#728b70'
  return <motion.div className="modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={onClose}><motion.section className="block-editor allocation-draft" initial={{ opacity: 0, y: 18, scale: .98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 12, scale: .98 }} onMouseDown={(event) => event.stopPropagation()}>
    <div className="editor-head"><div><p className="eyebrow">REALLOCATION · DRAFT</p><h2>{hasChanges ? 'Review proposed changes' : 'No safe reallocation found'}</h2></div><button type="button" className="close-button" onClick={onClose}>×</button></div>
    <p className="target-intro">Only unlocked, unpinned, one-off flexible blocks can move. Fixed classes, personal routines, locked blocks, and recurring events stay exactly where they are.</p>
    {hasChanges && <><p className="editor-note"><strong>{hours(totalAdded)}</strong> reserved in {draft.additions.length} new block{draft.additions.length === 1 ? '' : 's'}{draft.moves.length ? ` · ${draft.moves.length} flexible block${draft.moves.length === 1 ? '' : 's'} moved` : ''}.</p><div className="draft-list change-list">{draft.moves.map((move) => <div key={move.before.id}><span className="color-dot" style={{ background: colourFor(move.before.commitmentId) }} /><strong>Move {move.before.title}</strong><span> · {DAYS[move.before.day]} {formatTime(move.before.start)} → {DAYS[move.after.day]} {formatTime(move.after.start)}</span></div>)}{draft.additions.map((block) => <div key={block.id}><span className="color-dot" style={{ background: colourFor(block.commitmentId) }} /><strong>Add {block.title}</strong><span> · {DAYS[block.day]} {formatTime(block.start)}–{formatTime(block.end)}</span></div>)}</div></>}
    <div className="editor-actions"><span /><button type="button" className="ghost-button" onClick={onClose}>Discard draft</button>{hasChanges && <button className="primary-button" onClick={onApply}>Apply changes</button>}</div>
  </motion.section></motion.div>
}
export default App
