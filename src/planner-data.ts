export type BlockType = 'fixed' | 'allocation' | 'personal' | 'buffer'
export type RepeatType = 'none' | 'daily' | 'weekdays' | 'weekly'
export type RoutineDefaults = { lunchStart: number; lunchEnd: number; dinnerStart: number; dinnerEnd: number; commuteMorningStart: number; commuteMorningEnd: number; commuteEveningStart: number; commuteEveningEnd: number }
export const defaultRoutineDefaults: RoutineDefaults = { lunchStart: 12, lunchEnd: 13, dinnerStart: 19, dinnerEnd: 20, commuteMorningStart: 8, commuteMorningEnd: 8.5, commuteEveningStart: 17, commuteEveningEnd: 17.5 }
export type SchedulingPreferences = { focusStart: number; focusEnd: number; dailyFlexibleMinutes: number }
export const defaultSchedulingPreferences: SchedulingPreferences = { focusStart: 8, focusEnd: 22, dailyFlexibleMinutes: 8 * 60 }

export type Commitment = { id: string; name: string; targetMinutes: number; color: string; priority: 'high' | 'medium' | 'low'; deadline?: string; remarks?: string }
export type ExecutionStatus = 'planned' | 'in-progress' | 'completed' | 'partial' | 'skipped'
export type BlockExecution = { status: ExecutionStatus; actualStart?: string; actualEnd?: string; actualMinutes?: number; productivity?: 1 | 2 | 3 | 4 | 5; remark?: string }
export type CalendarBlock = { id: string; title: string; commitmentId?: string; type: BlockType; day: number; start: number; end: number; locked?: boolean; pinned?: boolean; actualMinutes?: number; completed?: boolean; execution?: BlockExecution; weekStart?: string; untilWeek?: string; excludedOccurrences?: string[]; repeat?: RepeatType; recurrenceTemplateId?: string }
export type PlanChangeSummary = { id: string; title: string; commitmentId?: string; day: number; start: number; end: number }
export type PlanSnapshot = { id: string; createdAt: string; rangeStart: string; rangeEnd: string; reason?: string; requestedMinutesByItem: Record<string, number>; beforeBlocks: CalendarBlock[]; afterBlocks: CalendarBlock[]; added: PlanChangeSummary[]; removed: PlanChangeSummary[]; moved: Array<{ before: PlanChangeSummary; after: PlanChangeSummary }>; unresolvedMinutesByItem: Record<string, number> }
export type PlannerData = { commitments: Commitment[]; blocks: CalendarBlock[]; recurringBlocks?: CalendarBlock[]; routineDefaults?: RoutineDefaults; schedulingPreferences?: SchedulingPreferences; planSnapshots?: PlanSnapshot[] }

export const timetableBlocks: CalendarBlock[] = [
  { id: 'tt-fit3181-workshop', title: 'FIT3181 Workshop', commitmentId: 'fit3181', type: 'fixed', day: 0, start: 8, end: 10, locked: true },
  { id: 'tt-fit3181-tutorial', title: 'FIT3181 Tutorial', commitmentId: 'fit3181', type: 'fixed', day: 1, start: 10, end: 12, locked: true },
  { id: 'tt-fit3161-studio', title: 'FIT3161 Studio', commitmentId: 'fyp', type: 'fixed', day: 1, start: 15, end: 18, locked: true },
  { id: 'tt-fit3143-workshop', title: 'FIT3143 Workshop', commitmentId: 'fit3143', type: 'fixed', day: 1, start: 18, end: 20, locked: true },
  { id: 'tt-fit3154-workshop', title: 'FIT3154 Workshop', commitmentId: 'fit3154', type: 'fixed', day: 2, start: 9, end: 11, locked: true },
  { id: 'tt-mumtec', title: 'MUMTEC Weekly Secretary Meeting', commitmentId: 'clubs', type: 'fixed', day: 2, start: 13, end: 14, locked: true },
  { id: 'tt-fit3143-tutorial', title: 'FIT3143 Tutorial', commitmentId: 'fit3143', type: 'fixed', day: 3, start: 10, end: 12, locked: true },
  { id: 'tt-fit3154-lab', title: 'FIT3154 Lab', commitmentId: 'fit3154', type: 'fixed', day: 3, start: 12, end: 14, locked: true },
  { id: 'tt-fyp-meeting', title: 'FYP Weekly Meeting', commitmentId: 'fyp', type: 'fixed', day: 3, start: 20, end: 22, locked: true },
]

export const timetableForWeek = (weekStart: string): CalendarBlock[] => timetableBlocks.map((block) => ({ ...block, id: `${weekStart}-${block.id}`, weekStart }))

export const seededData: PlannerData = {
  commitments: [
    { id: 'fit3143', name: 'FIT3143', targetMinutes: 13 * 60, color: '#d87554', priority: 'high', remarks: 'Applied Assessment' },
    { id: 'fit3154', name: 'FIT3154', targetMinutes: 6 * 60, color: '#7596c9', priority: 'high', remarks: 'Assignment 1' },
    { id: 'fyp', name: 'FIT3161 / FYP', targetMinutes: 6 * 60, color: '#728b70', priority: 'high', remarks: 'Research, individual vlog' },
    { id: 'fit3181', name: 'FIT3181', targetMinutes: 12 * 60, color: '#ad7aa5', priority: 'high', remarks: 'Assignment 1, W7 exam' },
    { id: 'internship', name: 'Internship applications', targetMinutes: 2 * 60, color: '#c69943', priority: 'medium' },
    { id: 'work', name: 'Startup / work', targetMinutes: 7 * 60, color: '#5e9b9d', priority: 'medium' },
    { id: 'clubs', name: 'Clubs', targetMinutes: 2 * 60, color: '#d08c9a', priority: 'low' },
    { id: 'personal', name: 'Personal project', targetMinutes: 5 * 60, color: '#8b86b7', priority: 'low' },
    { id: 'buffer', name: 'Buffer', targetMinutes: 4 * 60, color: '#9d9b87', priority: 'medium' },
  ],
  blocks: ([
    ...timetableForWeek('2026-08-31'),
    { id: 'b6', title: 'FYP research', commitmentId: 'fyp', type: 'allocation', day: 1, start: 14, end: 16 },
    { id: 'b7', title: 'FIT3181 revision', commitmentId: 'fit3181', type: 'allocation', day: 2, start: 18, end: 21 },
    { id: 'b8', title: 'Internship applications', commitmentId: 'internship', type: 'allocation', day: 4, start: 10, end: 12 },
    { id: 'b9', title: 'Lunch', type: 'personal', day: 0, start: 12, end: 13 },
    { id: 'b10', title: 'Lunch', type: 'personal', day: 1, start: 12, end: 13 },
    { id: 'b11', title: 'Lunch', type: 'personal', day: 2, start: 12, end: 13 },
    { id: 'b12', title: 'Lunch', type: 'personal', day: 3, start: 12, end: 13 },
    { id: 'b13', title: 'Lunch', type: 'personal', day: 4, start: 12, end: 13 },
    { id: 'b14', title: 'Open buffer', commitmentId: 'buffer', type: 'buffer', day: 5, start: 10, end: 12 },
  ] as CalendarBlock[]).map((block) => block.weekStart ? block : { ...block, weekStart: '2026-08-31' }),
}

export const STORAGE_KEY = 'time-weaver-planner-v1'
