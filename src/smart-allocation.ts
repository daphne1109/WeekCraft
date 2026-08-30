import type { CalendarBlock, Commitment } from './planner-data'

export type AllocationRequest = { focusCommitmentId?: string; reserveMinutes?: number; preferredDay?: number }
export type ReallocationDraft = { additions: CalendarBlock[]; moves: Array<{ before: CalendarBlock; after: CalendarBlock }> }
type AllocationInput = { blocks: CalendarBlock[]; commitments: Commitment[]; weekStart: string; startHour?: number; endHour?: number; maxDailyMinutes?: number; request?: AllocationRequest; explicitMinutesByCommitment?: Record<string, number>; allowedDays?: number[] }

const priorityValue = { high: 3, medium: 2, low: 1 }
const duration = (block: CalendarBlock) => (block.end - block.start) * 60
const addDays = (week: string, days: number) => { const date = new Date(`${week}T00:00:00Z`); date.setUTCDate(date.getUTCDate() + days); return date.toISOString().slice(0, 10) }
const singaporeCutoff = () => {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Singapore', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).reduce<Record<string, string>>((all, part) => ({ ...all, [part.type]: part.value }), {})
  const today = `${parts.year}-${parts.month}-${parts.day}`
  const weekday = new Date(`${today}T00:00:00Z`).getUTCDay()
  const day = (weekday + 6) % 7
  return { weekStart: addDays(today, -day), day, time: Math.ceil((Number(parts.hour) + Number(parts.minute) / 60) * 4) / 4 }
}
const isFutureWeek = (weekStart: string) => weekStart >= singaporeCutoff().weekStart
const eligibleDays = (weekStart: string, days: number[]) => { const cutoff = singaporeCutoff(); if (weekStart < cutoff.weekStart) return []; return weekStart > cutoff.weekStart ? days : days.filter((day) => day >= cutoff.day) }
const startForDay = (weekStart: string, day: number, startHour: number) => { const cutoff = singaporeCutoff(); return weekStart === cutoff.weekStart && day === cutoff.day ? Math.max(startHour, cutoff.time) : startHour }

/** Pure scheduling core: it never mutates existing blocks and only returns a draft. */
export function makeAllocationDrafts({ blocks, commitments, weekStart, startHour = 6, endHour = 23, maxDailyMinutes = 8 * 60, request, explicitMinutesByCommitment, allowedDays }: AllocationInput): CalendarBlock[] {
  if (!isFutureWeek(weekStart)) return []
  const remaining = new Map(commitments.map((item) => [item.id, explicitMinutesByCommitment ? Math.max(0, explicitMinutesByCommitment[item.id] ?? 0) : Math.max(0, item.targetMinutes - blocks.filter((block) => block.commitmentId === item.id && (block.type === 'allocation' || block.type === 'buffer')).reduce((sum, block) => sum + duration(block), 0))]))
  if (request?.focusCommitmentId && request.reserveMinutes) remaining.set(request.focusCommitmentId, (remaining.get(request.focusCommitmentId) ?? 0) + request.reserveMinutes)
  const ordered = [...commitments].filter((item) => (remaining.get(item.id) ?? 0) > 0).sort((a, b) => Number(b.id === request?.focusCommitmentId) - Number(a.id === request?.focusCommitmentId) || priorityValue[b.priority] - priorityValue[a.priority] || (a.deadline ?? '9999').localeCompare(b.deadline ?? '9999'))
  const proposed: CalendarBlock[] = []
  const dailyMinutes = new Map<string, number>()
  const dailyTotals = new Map<number, number>([0, 1, 2, 3, 4, 5, 6].map((day) => [day, blocks.filter((block) => block.day === day && (block.type === 'allocation' || block.type === 'buffer')).reduce((sum, block) => sum + duration(block), 0)]))
  const dailyCap = 4 * 60
  for (const item of ordered) {
    let minutesLeft = remaining.get(item.id) ?? 0
    const baseDays = allowedDays ?? [0, 1, 2, 3, 4, 5, 6]
    const days = eligibleDays(weekStart, request?.focusCommitmentId === item.id && request.preferredDay !== undefined ? [request.preferredDay, ...baseDays.filter((day) => day !== request.preferredDay)] : baseDays)
    for (const day of days) {
      if (minutesLeft <= 0) break
      const dayKey = `${item.id}:${day}`
      const roomToday = Math.max(0, dailyCap - (dailyMinutes.get(dayKey) ?? 0))
      const totalRoomToday = Math.max(0, maxDailyMinutes - (dailyTotals.get(day) ?? 0))
      if (!roomToday || !totalRoomToday) continue
      for (let start = startForDay(weekStart, day, startHour); start < endHour && minutesLeft > 0; start += .25) {
        const remainingToday = Math.max(0, roomToday - (dailyMinutes.get(dayKey) ?? 0))
        const remainingTotalToday = Math.max(0, maxDailyMinutes - (dailyTotals.get(day) ?? 0))
        if (!remainingToday || !remainingTotalToday) break
        if ([...blocks, ...proposed].some((block) => block.day === day && start < block.end && start + .25 > block.start)) continue
        let end = start
        const maxEnd = Math.min(endHour, start + Math.min(2, minutesLeft / 60, remainingToday / 60, remainingTotalToday / 60))
        while (end < maxEnd && ![...blocks, ...proposed].some((block) => block.day === day && end < block.end && end + .25 > block.start)) end += .25
        if (end <= start) continue
        proposed.push({ id: crypto.randomUUID(), title: `${item.name} focus`, commitmentId: item.id, type: item.id === 'buffer' ? 'buffer' : 'allocation', day, start, end, weekStart })
        const scheduledMinutes = (end - start) * 60
        minutesLeft -= scheduledMinutes
        dailyMinutes.set(dayKey, (dailyMinutes.get(dayKey) ?? 0) + scheduledMinutes)
        dailyTotals.set(day, (dailyTotals.get(day) ?? 0) + scheduledMinutes)
        start = end - .25
      }
    }
  }
  return proposed
}

export type ReplanDraft = { additions: CalendarBlock[]; removals: CalendarBlock[]; unresolvedMinutesByItem: Record<string, number> }
const executionStatus = (block: CalendarBlock) => block.execution?.status ?? (block.completed ? 'completed' : (block.actualMinutes ?? 0) > 0 ? 'partial' : 'planned')
const movableForReplan = (block: CalendarBlock, allowedDays: number[]) => allowedDays.includes(block.day) && (block.type === 'allocation' || block.type === 'buffer') && !block.locked && !block.pinned && !block.recurrenceTemplateId && executionStatus(block) === 'planned'

/** Replaces only movable future flexible blocks and schedules toward exact range totals. */
export function makeReplanDraft(input: Omit<AllocationInput, 'request' | 'explicitMinutesByCommitment'> & { allowedDays: number[]; requestedMinutesByItem: Record<string, number> }): ReplanDraft {
  const removals = input.blocks.filter((block) => movableForReplan(block, input.allowedDays))
  const protectedBlocks = input.blocks.filter((block) => !removals.includes(block))
  const alreadyPlanned: Record<string, number> = {}
  protectedBlocks.filter((block) => input.allowedDays.includes(block.day) && block.commitmentId && (block.type === 'allocation' || block.type === 'buffer')).forEach((block) => { if (block.commitmentId) alreadyPlanned[block.commitmentId] = (alreadyPlanned[block.commitmentId] ?? 0) + duration(block) })
  const remaining = Object.fromEntries(Object.entries(input.requestedMinutesByItem).map(([id, minutes]) => [id, Math.max(0, minutes - (alreadyPlanned[id] ?? 0))]))
  const additions = makeAllocationDrafts({ ...input, blocks: protectedBlocks, explicitMinutesByCommitment: remaining })
  const addedByItem: Record<string, number> = {}
  additions.forEach((block) => { if (block.commitmentId) addedByItem[block.commitmentId] = (addedByItem[block.commitmentId] ?? 0) + duration(block) })
  const unresolvedMinutesByItem = Object.fromEntries(Object.entries(remaining).map(([id, minutes]) => [id, Math.max(0, Number(minutes) - (addedByItem[id] ?? 0))]).filter(([, minutes]) => Number(minutes) > 0)) as Record<string, number>
  return { additions, removals, unresolvedMinutesByItem }
}

export function makeCatchUpDrafts(input: Omit<AllocationInput, 'explicitMinutesByCommitment' | 'request'>): CalendarBlock[] {
  const missed: Record<string, number> = {}
  input.blocks.filter((block) => (block.type === 'allocation' || block.type === 'buffer') && block.commitmentId).forEach((block) => { const shortfall = Math.max(0, duration(block) - (block.actualMinutes ?? 0)); if (shortfall && block.commitmentId) missed[block.commitmentId] = (missed[block.commitmentId] ?? 0) + shortfall })
  return makeAllocationDrafts({ ...input, explicitMinutesByCommitment: missed })
}

const overlaps = (blocks: CalendarBlock[], day: number, start: number, end: number) => blocks.some((block) => block.day === day && start < block.end && end > block.start)
const findFreeSlot = (blocks: CalendarBlock[], durationHours: number, days: number[], startHour: number, endHour: number, weekStart: string) => {
  for (const day of days) for (let start = startForDay(weekStart, day, startHour); start + durationHours <= endHour; start += .25) if (!overlaps(blocks, day, start, start + durationHours)) return { day, start, end: start + durationHours }
  return undefined
}

/** Moves only unlocked, unpinned flexible blocks when a preferred day needs room. */
export function makeReallocationDraft({ blocks, commitments, weekStart, request, startHour = 6, endHour = 23 }: Required<Pick<AllocationInput, 'blocks' | 'commitments' | 'weekStart' | 'request'>> & Pick<AllocationInput, 'startHour' | 'endHour'>): ReallocationDraft {
  if (!request.focusCommitmentId || !request.reserveMinutes || !isFutureWeek(weekStart)) return { additions: [], moves: [] }
  const focus = commitments.find((item) => item.id === request.focusCommitmentId)
  if (!focus) return { additions: [], moves: [] }
  const preferredDays = eligibleDays(weekStart, request.preferredDay === undefined ? [0, 1, 2, 3, 4, 5, 6] : [request.preferredDay])
  const otherDays = eligibleDays(weekStart, [0, 1, 2, 3, 4, 5, 6].filter((day) => !preferredDays.includes(day)))
  const score = (block: CalendarBlock) => priorityValue[commitments.find((item) => item.id === block.commitmentId)?.priority ?? 'low']
  let candidates = blocks.filter((block) => preferredDays.includes(block.day) && (block.type === 'allocation' || block.type === 'buffer') && !block.locked && !block.pinned && !block.recurrenceTemplateId && block.commitmentId !== focus.id).sort((a, b) => score(a) - score(b))
  const additions: CalendarBlock[] = [], moves: ReallocationDraft['moves'] = []
  let working = [...blocks], remaining = request.reserveMinutes
  while (remaining > 0) {
    const chunk = Math.min(120, remaining) / 60
    const slot = findFreeSlot([...working, ...additions], chunk, preferredDays, startHour, endHour, weekStart)
    if (slot) { additions.push({ id: crypto.randomUUID(), title: `${focus.name} focus`, commitmentId: focus.id, type: focus.id === 'buffer' ? 'buffer' : 'allocation', ...slot, weekStart }); remaining -= chunk * 60; continue }
    const candidate = candidates.shift()
    if (!candidate) break
    const durationHours = (candidate.end - candidate.start)
    const withoutCandidate = working.filter((block) => block.id !== candidate.id)
    const destination = findFreeSlot([...withoutCandidate, ...additions], durationHours, otherDays, startHour, endHour, weekStart)
    if (!destination) continue
    const after = { ...candidate, ...destination }
    moves.push({ before: candidate, after })
    working = [...withoutCandidate, after]
  }
  return { additions, moves }
}
