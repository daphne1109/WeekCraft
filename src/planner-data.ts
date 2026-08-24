export type BlockType = 'fixed' | 'allocation' | 'personal' | 'buffer'

export type Commitment = { id: string; name: string; targetMinutes: number; color: string; priority: 'high' | 'medium' | 'low'; deadline?: string; remarks?: string }
export type CalendarBlock = { id: string; title: string; commitmentId?: string; type: BlockType; day: number; start: number; end: number; locked?: boolean }
export type PlannerData = { commitments: Commitment[]; blocks: CalendarBlock[] }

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
  blocks: [
    { id: 'b1', title: 'FIT3143 lecture', commitmentId: 'fit3143', type: 'fixed', day: 0, start: 9, end: 11, locked: true },
    { id: 'b2', title: 'FIT3161 meeting', commitmentId: 'fyp', type: 'fixed', day: 0, start: 14, end: 15, locked: true },
    { id: 'b3', title: 'FIT3154 tutorial', commitmentId: 'fit3154', type: 'fixed', day: 1, start: 10, end: 12, locked: true },
    { id: 'b4', title: 'FIT3181 workshop', commitmentId: 'fit3181', type: 'fixed', day: 2, start: 10, end: 12, locked: true },
    { id: 'b5', title: 'FIT3143 studio', commitmentId: 'fit3143', type: 'fixed', day: 3, start: 13, end: 15, locked: true },
    { id: 'b6', title: 'FYP research', commitmentId: 'fyp', type: 'allocation', day: 1, start: 14, end: 16 },
    { id: 'b7', title: 'FIT3181 revision', commitmentId: 'fit3181', type: 'allocation', day: 2, start: 18, end: 21 },
    { id: 'b8', title: 'Internship applications', commitmentId: 'internship', type: 'allocation', day: 4, start: 10, end: 12 },
    { id: 'b9', title: 'Lunch', type: 'personal', day: 0, start: 12, end: 13 },
    { id: 'b10', title: 'Lunch', type: 'personal', day: 1, start: 12, end: 13 },
    { id: 'b11', title: 'Lunch', type: 'personal', day: 2, start: 12, end: 13 },
    { id: 'b12', title: 'Lunch', type: 'personal', day: 3, start: 12, end: 13 },
    { id: 'b13', title: 'Lunch', type: 'personal', day: 4, start: 12, end: 13 },
    { id: 'b14', title: 'Open buffer', commitmentId: 'buffer', type: 'buffer', day: 5, start: 10, end: 12 },
  ],
}

export const STORAGE_KEY = 'time-weaver-planner-v1'
