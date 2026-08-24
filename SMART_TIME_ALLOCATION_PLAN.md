# Weekcraft — Smart Time Allocation & Execution Plan

## Purpose

Evolve Weekcraft from a weekly calendar planner into a personal system that:

1. sets weekly effort targets;
2. turns those targets into calendar blocks;
3. records actual completed time;
4. adjusts allocations when workload changes; and
5. recommends sensible next blocks without taking control away from the user.

The app remains student-centred, calm, local-first at the beginning, and explicitly separates **planned**, **actual**, and **remaining** work.

## Product principles

- Fixed commitments are constraints, not suggestions.
- Flexible targets represent self-directed study/work time only; fixed classes and meetings remain separate.
- A planned block does not count as completed work until actual time is recorded.
- Suggestions must explain *why* they were proposed.
- Automation should be opt-in: Weekcraft proposes; the user accepts, edits, or rejects.
- Reality wins. New meetings, workload changes, skipped blocks, and fatigue should trigger replanning rather than invalidate the plan.

## Current planner model

The current product already supports:

- week-specific calendar blocks;
- recurring blocks and a recurring fixed timetable;
- weekly commitment targets;
- fixed, flexible, personal, and buffer block types;
- bulk target editing;
- overlap handling, drag, resize, and recurrence-scope controls;
- weekly LocalStorage persistence; and
- JSON export/import.

The next changes should build on this model rather than replace it.

## New user experiences

### 1. Allocation workspace

Create an **Allocation** page for adjusting the entire week in one place.

For each commitment, show:

| Measure | Meaning |
| --- | --- |
| Flexible target | Desired self-directed hours for this week. |
| Fixed time | Classes, labs, and meetings linked to the item. |
| Scheduled time | Flexible calendar time currently reserved. |
| Actual time | Completed time reported by the user. |
| Unscheduled gap | Flexible target minus scheduled time. |
| Remaining work | Flexible target minus actual time. |
| Execution deficit | Scheduled time minus actual time for blocks already finished/partially completed. |

The page must allow bulk editing of targets, priorities, deadlines, and workload adjustments. Changes should immediately update the Dashboard and Calendar.

Example: if FYP becomes heavier than expected, increase FIT3161/FYP from 6h to 9h. Weekcraft should immediately show the extra 3h to schedule and identify realistic open slots.

### 2. Execution tracking

Flexible blocks should have an execution state:

- Planned
- In progress
- Completed
- Partially completed
- Skipped

When closing a block, the user records actual minutes and an optional note.

For a 2h FYP block where only 1.5h was completed:

- planned = 2h;
- actual = 1.5h;
- shortfall = 0.5h;
- status = Partially completed.

Weekcraft then presents a choice:

1. create a 0.5h catch-up block this week;
2. move it to next week;
3. defer it intentionally; or
4. dismiss it because the work was completed faster than expected.

The system must **not automatically create calendar time** for a shortfall without approval.

### 3. Dashboard

Create a **Dashboard** page for the selected week.

Primary visualisations:

- Donut: weekly time spread by fixed, flexible, personal, buffer, and free time.
- Horizontal bars: target vs scheduled vs actual hours for every commitment.
- Stacked daily bars: fixed, flexible, personal, and free time per day.
- Planned-vs-actual completion rate.
- Replanning queue: unscheduled target gaps, execution deficits, deadlines, and workload risks.

The Dashboard should answer:

- Where is my time going?
- Which items are under-planned?
- Which planned blocks were not fully completed?
- What should I reconsider before the week ends?

## Smart time allocation system

### Goal

Provide useful, explainable scheduling proposals based on the actual context of the week.

Examples:

- If FIT3181 has a class or workshop tomorrow morning, suggest a FIT3181 revision block tonight.
- If a MUMTEC secretary meeting is later today, suggest secretary work before that meeting.
- If FYP has a growing workload and a morning library preference, preserve a high-quality morning FYP research block.
- If a 2h block was only 1.5h completed, suggest a 30-minute catch-up block in an appropriate open window.

### Inputs

#### Hard constraints

The system must never schedule through:

- locked fixed timetable blocks;
- accepted external calendar events;
- sleep, meals, commuting, and personal routines unless the user explicitly marks them movable;
- unavailable hours; and
- user-defined minimum rest/buffer requirements.

#### Planning inputs

- Weekly flexible targets and current target gaps.
- Fixed classes, meetings, labs, workshops, and deadlines.
- Block execution history: planned, actual, skipped, partial.
- Priority and workload adjustments.
- Existing scheduled flexible blocks.
- Preferred study times and locations.
- Minimum and preferred session lengths.
- Travel/commute needs between events.
- Remaining free time and available contiguous slots.

#### Optional future inputs

- Assessment due dates and estimated effort.
- Energy level / focus preference by time of day.
- Task-level workload and prerequisites.
- Google Calendar events.

### Suggestion logic

Start with a deterministic, explainable rule-and-score system rather than an opaque AI model.

For every suitable free slot, score a candidate commitment using:

| Signal | Example effect |
| --- | --- |
| Event preparation | FIT3181 workshop tomorrow increases FIT3181 revision score tonight. |
| Meeting preparation | MUMTEC secretary meeting later today increases secretary-work score before it. |
| Deadline urgency | A near deadline increases the item score. |
| Target gap | Items with more remaining target time score higher. |
| Execution deficit | Partially completed work receives a catch-up boost. |
| Priority | High priority receives a stronger baseline. |
| Preferred window | FYP research scores higher during preferred morning/library hours. |
| Session suitability | Deep work is preferred for longer open slots; admin work fits short gaps. |
| Context switching | Prefer batching related work rather than scattering it. |
| Recovery/buffer | Penalise suggestions that remove all rest or transition time. |

Every suggestion must include an explanation, for example:

> **FIT3181 revision · Tonight, 19:30–21:00**  
> Suggested because your FIT3181 workshop is tomorrow at 08:00, 9h remains in this week’s target, and this is your nearest 90-minute free focus window.

### Suggestion lifecycle

1. User opens **Smart suggestions** from the Dashboard, Allocation page, or Calendar.
2. Weekcraft analyses the selected week and generates draft blocks only.
3. User can accept, edit, reject, or pin each suggestion.
4. Accepted suggestions become ordinary calendar blocks with provenance `smart_suggestion`.
5. Rejected suggestions are remembered for the current week to avoid repetition.
6. New events, target changes, or execution updates refresh the suggestion queue.

### Guardrails

- Never overwrite manual blocks.
- Never move locked blocks.
- Never silently schedule across another event.
- Never schedule more than the user’s available free time.
- Never treat scheduled time as actual completed time.
- Keep a human-readable reason for every suggestion.
- Allow suggestions to be switched off entirely.

## Data model additions

### Weekly allocation

```ts
type WeeklyAllocation = {
  weekStart: string;
  commitmentId: string;
  targetMinutes: number;
  adjustmentMinutes: number;
  adjustmentReason?: string;
};
```

### Execution tracking

```ts
type BlockExecution = {
  status: "planned" | "in_progress" | "completed" | "partial" | "skipped";
  actualMinutes?: number;
  completedAt?: string;
  note?: string;
  carryForwardStatus?: "none" | "suggested" | "scheduled" | "deferred";
};
```

### Scheduling preferences

```ts
type SchedulingPreferences = {
  preferredWindows: Array<{
    commitmentId?: string;
    daysOfWeek: number[];
    start: number;
    end: number;
    label?: string;
  }>;
  minimumFocusMinutes: number;
  preferredFocusMinutes: number;
  requiredDailyBufferMinutes: number;
};
```

### Smart suggestion

```ts
type SmartSuggestion = {
  id: string;
  weekStart: string;
  commitmentId: string;
  start: string;
  end: string;
  score: number;
  reasons: string[];
  status: "draft" | "accepted" | "rejected" | "expired";
};
```

### Calendar block additions

```ts
type CalendarBlock = {
  // existing fields
  execution?: BlockExecution;
  source?: "manual" | "routine" | "timetable" | "calendar_import" | "smart_suggestion";
};
```

## Calculation rules

- Fixed time = all fixed timetable blocks.
- Scheduled flexible time = allocation/buffer blocks linked to an item.
- Actual time = actual minutes logged against flexible blocks.
- Remaining target = adjusted weekly target − actual time.
- Unscheduled target gap = adjusted weekly target − scheduled flexible time.
- Execution deficit = scheduled duration − actual duration for completed/partial/expired blocks.
- Total planned and free time must use unioned intervals, so overlaps are not double-counted.
- Fixed classes must remain visually and mathematically distinct from flexible targets.

## External calendar and deployment roadmap

### Calendar file import

First support `.ics` import.

- Preview events before saving.
- Map them to fixed, personal, or unassigned blocks.
- Detect duplicates.
- Preserve an import source identifier.

### Google Calendar integration

Use a staged approach:

1. Read-only Google Calendar import.
2. Explicit one-way export of chosen Weekcraft blocks.
3. Optional two-way sync only after event IDs, sync tokens, deletion rules, and conflict handling are mature.

### Deployment and cloud persistence

Deployment alone does not make LocalStorage plans available on every device. For a persistent hosted app, add:

- frontend hosting: Vercel, Netlify, or Cloudflare Pages;
- authentication: Google sign-in is a natural future option;
- cloud database: Supabase, Firebase, or equivalent;
- LocalStorage-to-cloud migration/import;
- secure storage of Google Calendar authorisation tokens.

JSON export/import should remain available as a personal backup mechanism.

## Implementation phases

### Phase 1 — Allocation and execution foundation

Build weekly target overrides, workload adjustments, execution states, actual-time logging, and planned-vs-actual calculations.

**Acceptance criteria**

- Weekly targets can be overridden without changing future weeks.
- A block records planned and actual duration separately.
- Partial completion produces a visible but user-controlled catch-up suggestion.
- Existing LocalStorage data migrates safely.

### Phase 2 — Dashboard and allocation workspace

Build the Dashboard and Allocation pages, including visualisations and bulk adjustments.

**Acceptance criteria**

- Target, scheduled, actual, and remaining values reconcile correctly.
- Workload changes immediately update scheduling gaps.
- The user can schedule remaining target time from Allocation.

### Phase 3 — Smart suggestions

Build the explainable rule-and-score engine, preferences, and suggestion approval workflow.

**Acceptance criteria**

- A next-day class can influence an evening revision suggestion.
- A later meeting can influence earlier preparation-work suggestions.
- Suggestions respect constraints and explain their reasons.
- No suggestion changes the calendar without user approval.

### Phase 4 — Import and Google Calendar

Implement `.ics` import, then Google Calendar read-only import and explicit export.

**Acceptance criteria**

- Imported events are previewed, mapped, and deduplicated.
- Google events become identifiable fixed/personal blocks.
- Sync errors are visible and recoverable.

### Phase 5 — Deployment and cross-device persistence

Deploy the application and add authentication/cloud persistence.

**Acceptance criteria**

- The same signed-in user sees the same plan on another device.
- Existing local data can be backed up and migrated.
- Calendar credentials and user data are handled securely.

## Decisions before implementation

1. New weeks should inherit the previous week’s targets by default, with weekly overrides. **Recommended.**
2. Start actual-time tracking with manual entry and quick presets; add a timer later. **Recommended.**
3. Catch-up time should be suggested, never automatically scheduled. **Recommended.**
4. Begin Google Calendar as read-only import, then add explicit export; defer two-way sync. **Recommended.**
5. Decide whether cross-device persistence is needed before the Dashboard/Allocation work, or can wait until the integration/deployment phase.
