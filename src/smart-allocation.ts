import type { CalendarBlock, Commitment } from './planner-data'

export type AllocationRequest = { focusCommitmentId?: string; reserveMinutes?: number; preferredDay?: number }
type AllocationInput = { blocks: CalendarBlock[]; commitments: Commitment[]; weekStart: string; startHour?: number; endHour?: number; request?: AllocationRequest }

const priorityValue = { high: 3, medium: 2, low: 1 }
const duration = (block: CalendarBlock) => (block.end - block.start) * 60

/** Pure scheduling core: it never mutates existing blocks and only returns a draft. */
export function makeAllocationDrafts({ blocks, commitments, weekStart, startHour = 6, endHour = 23, request }: AllocationInput): CalendarBlock[] {
  const remaining = new Map(commitments.map((item) => [item.id, Math.max(0, item.targetMinutes - blocks.filter((block) => block.commitmentId === item.id && (block.type === 'allocation' || block.type === 'buffer')).reduce((sum, block) => sum + duration(block), 0))]))
  if (request?.focusCommitmentId && request.reserveMinutes) remaining.set(request.focusCommitmentId, (remaining.get(request.focusCommitmentId) ?? 0) + request.reserveMinutes)
  const ordered = [...commitments].filter((item) => (remaining.get(item.id) ?? 0) > 0).sort((a, b) => Number(b.id === request?.focusCommitmentId) - Number(a.id === request?.focusCommitmentId) || priorityValue[b.priority] - priorityValue[a.priority] || (a.deadline ?? '9999').localeCompare(b.deadline ?? '9999'))
  const proposed: CalendarBlock[] = []
  const dailyMinutes = new Map<string, number>()
  const dailyCap = 4 * 60
  for (const item of ordered) {
    let minutesLeft = remaining.get(item.id) ?? 0
    const days = request?.focusCommitmentId === item.id && request.preferredDay !== undefined ? [request.preferredDay, ...[0, 1, 2, 3, 4, 5, 6].filter((day) => day !== request.preferredDay)] : [0, 1, 2, 3, 4, 5, 6]
    for (const day of days) {
      if (minutesLeft <= 0) break
      const dayKey = `${item.id}:${day}`
      const roomToday = Math.max(0, dailyCap - (dailyMinutes.get(dayKey) ?? 0))
      if (!roomToday) continue
      for (let start = startHour; start < endHour && minutesLeft > 0; start += .25) {
        const remainingToday = Math.max(0, roomToday - (dailyMinutes.get(dayKey) ?? 0))
        if (!remainingToday) break
        if ([...blocks, ...proposed].some((block) => block.day === day && start < block.end && start + .25 > block.start)) continue
        let end = start
        const maxEnd = Math.min(endHour, start + Math.min(2, minutesLeft / 60, remainingToday / 60))
        while (end < maxEnd && ![...blocks, ...proposed].some((block) => block.day === day && end < block.end && end + .25 > block.start)) end += .25
        if (end <= start) continue
        proposed.push({ id: crypto.randomUUID(), title: `${item.name} focus`, commitmentId: item.id, type: item.id === 'buffer' ? 'buffer' : 'allocation', day, start, end, weekStart })
        const scheduledMinutes = (end - start) * 60
        minutesLeft -= scheduledMinutes
        dailyMinutes.set(dayKey, (dailyMinutes.get(dayKey) ?? 0) + scheduledMinutes)
        start = end - .25
      }
    }
  }
  return proposed
}
