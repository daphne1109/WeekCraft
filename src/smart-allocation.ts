import type { CalendarBlock, Commitment } from './planner-data'

type AllocationInput = { blocks: CalendarBlock[]; commitments: Commitment[]; weekStart: string; startHour?: number; endHour?: number }

const priorityValue = { high: 3, medium: 2, low: 1 }
const duration = (block: CalendarBlock) => (block.end - block.start) * 60

/** Pure scheduling core: it never mutates existing blocks and only returns a draft. */
export function makeAllocationDrafts({ blocks, commitments, weekStart, startHour = 6, endHour = 23 }: AllocationInput): CalendarBlock[] {
  const remaining = new Map(commitments.map((item) => [item.id, Math.max(0, item.targetMinutes - blocks.filter((block) => block.commitmentId === item.id && (block.type === 'allocation' || block.type === 'buffer')).reduce((sum, block) => sum + duration(block), 0))]))
  const ordered = [...commitments].filter((item) => (remaining.get(item.id) ?? 0) > 0).sort((a, b) => priorityValue[b.priority] - priorityValue[a.priority] || (a.deadline ?? '9999').localeCompare(b.deadline ?? '9999'))
  const proposed: CalendarBlock[] = []
  for (const item of ordered) {
    let minutesLeft = remaining.get(item.id) ?? 0
    for (let day = 0; day < 7 && minutesLeft > 0; day += 1) {
      for (let start = startHour; start < endHour && minutesLeft > 0; start += .25) {
        if ([...blocks, ...proposed].some((block) => block.day === day && start < block.end && start + .25 > block.start)) continue
        let end = start
        const maxEnd = Math.min(endHour, start + Math.min(2, minutesLeft / 60))
        while (end < maxEnd && ![...blocks, ...proposed].some((block) => block.day === day && end < block.end && end + .25 > block.start)) end += .25
        if (end <= start) continue
        proposed.push({ id: crypto.randomUUID(), title: `${item.name} focus`, commitmentId: item.id, type: item.id === 'buffer' ? 'buffer' : 'allocation', day, start, end, weekStart })
        minutesLeft -= (end - start) * 60
        start = end - .25
      }
    }
  }
  return proposed
}
