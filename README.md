# Weekcraft

> A calm, local-first weekly time planner for students who want to turn targets into an achievable calendar.

![Weekcraft weekly planner — replace with `docs/screenshots/weekly-planner.png`](docs/screenshots/weekly-planner.png)

Weekcraft helps you set weekly study and work targets, protect non-negotiable timetable commitments, and see what remains to be planned at a glance. It is designed around a Monday–Sunday week in `Asia/Singapore` time and keeps all MVP data in your browser.

## Why Weekcraft?

Planning a semester often means keeping two things in sync: a list of intended hours for each commitment and a calendar containing the actual blocks. Weekcraft combines those views so you can plan deliberately without recalculating allocations by hand.

## Key capabilities

| Area | What it does |
| --- | --- |
| Weekly calendar | Shows Monday–Sunday from 06:00 to 23:00, with an overnight strip for blocks that continue later. |
| Time targets | Tracks weekly flexible study/work targets independently from fixed classes and meetings. |
| Calendar blocks | Create, edit, delete, drag, resize, lock, and assign blocks in 15-minute increments. |
| Overlap safety | Prompts before saving an operation that overlaps an existing block. |
| Fixed timetable | Imports the supplied Week 36 timetable as visually distinct, locked blocks. |
| Commitment dashboard | Shows target, scheduled flexible time, remaining time, fixed-time subtotal, and over-target warnings. |
| Insights dashboard | Compares target, planned, and recorded actual time for every commitment. |
| Execution tracking | Log actual hours against flexible blocks and mark work complete without changing the original plan. |
| Smart allocation draft | Safely proposes focus blocks in free 15-minute slots; fixed, locked, and existing blocks are never moved. |
| Weekly totals | Separates fixed, flexible, and personal time; remaining capacity is measured against a 12-hour-per-day allowance. |
| Routines | Adds sleep, lunch, and weekday commute basics quickly. |
| Week navigation | Keeps a separate calendar plan for each navigated week, while targets stay shared. |
| Local-first | Persists data with LocalStorage. No account, cloud sync, or server is required. |

## Screenshots

![Bulk weekly target editor — placeholder](docs/screenshots/bulk-target-editor.png)

![Calendar block editor — placeholder](docs/screenshots/block-editor.png)

## Quick start

### Prerequisites

- Node.js 22 or later
- npm 10 or later

### Install and run

```bash
npm install
npm run dev
```

Open the local URL printed by Vite, normally `http://localhost:5173`.

### Production build

```bash
npm run build
```

The production files are written to `dist/`.

## How to use it

1. Select **Load timetable** to place the supplied Week 36 classes and meetings as locked fixed blocks.
2. Select **Set all** in the Commitments panel to set every flexible weekly target in one place.
3. Add study, work, personal, or buffer blocks using **Add block**. Times snap to 15 minutes.
4. Drag or resize unlocked blocks directly on the calendar. If an action overlaps another block, confirm whether to keep it.
5. Use **Recurring basics** for sleep, lunch, dinner, and weekday commuting.
6. Use the week arrows to move between weeks. Each week retains its own calendar blocks.
7. Open **Dashboard** to log actual hours, adjust all targets, or generate a full-week allocation draft. Review the proposed blocks before adding them to the calendar.

## Planning model

### Targets and scheduled time

Each commitment has a weekly **flexible work target**. Its progress calculation includes only blocks of type **Study / Work allocation** or **Buffer** linked to that commitment.

Fixed classes and meetings are deliberately separate. They appear as a `fixed` subtotal for the relevant commitment and contribute to weekly fixed time, but do not reduce the flexible study/work target. This supports subjects such as FIT3161/FYP having both a meeting timetable and distinct research blocks.

### Block types

| Type | Intended use | Counts toward flexible target? |
| --- | --- | --- |
| Fixed timetable | Lectures, tutorials, labs, meetings | No |
| Study / Work allocation | Study, research, applications, work | Yes, when linked to an item |
| Meal / Personal | Meals, sleep, personal care | No |
| Buffer | Reserved contingency time | Yes, when linked to an item |

### Weekly totals

- **Fixed time:** Sum of all fixed timetable blocks.
- **Flexible time:** Sum of allocation and buffer blocks.
- **Personal time:** Sum of meal and personal blocks.
- **Planned time:** Calendar coverage, with overlapping time counted once.
- **Remaining capacity:** 84 hours (12 hours × 7 days) minus planned calendar coverage. A negative value indicates the plan exceeds the chosen weekly allowance.

### Actual time and suggested allocation

The calendar remains the source of truth for the plan; logging actual hours never silently reschedules it. Use the Dashboard to compare actual time against the plan, then choose **Draft a full-week plan** when you want to fill outstanding flexible targets. The current allocator is deterministic and local: it fills available 15-minute slots between 06:00 and 23:00, prioritising high-priority commitments and earlier deadlines, while capping a single item at four hours per day. It produces a reviewable draft and does not overwrite existing, fixed, or locked events.

For a personal adjustment, use **Give one thing more room**: choose an item, reserve extra hours, and optionally prefer a day. This covers requests such as “more FYP research today” and “reserve four hours for my assignment”; the proposed additions are still shown for approval before the calendar changes.

When the preferred day is full, **Draft reallocation** may move an eligible one-off flexible block to another free day. It will never move fixed, personal, locked, pinned, or recurring blocks. Every move and new block is shown in the draft before it is applied, and the most recent applied reallocation can be undone from the Dashboard.

Use **Focus preferences** to set your earliest and latest focus times and a daily flexible-work limit. Both allocation and reallocation drafts respect the focus window; full-week allocation also respects the daily limit.

All automated drafts are future-only in `Asia/Singapore`: they do not create blocks in past weeks, past days of the current week, or earlier time slots today.

The execution log compares the planned duration of each flexible block with its recorded actual hours. When there is a shortfall, **Draft catch-up** proposes only the missing time (not every outstanding weekly target), using the same focus preferences and approval flow.

Natural-language requests and AI-assisted reallocation are intentionally a future layer over this guarded scheduling core; see [SMART_TIME_ALLOCATION_PLAN.md](SMART_TIME_ALLOCATION_PLAN.md).

## Data and privacy

Weekcraft stores planner data locally in the browser under LocalStorage. This MVP does not transmit data, require authentication, or provide cloud sync.

Use **Clear blocks** to clear only the active week’s blocks while retaining commitments. Use **Reset example** to restore the seeded Week 36 example.

## Project structure

```text
src/
├── App.tsx           # Planner UI, interactions, modals, and calculations
├── Dashboard.tsx     # Allocation and execution-tracking dashboard
├── planner-data.ts   # Domain types, seed data, and timetable template
├── smart-allocation.ts # Pure deterministic draft allocation engine
├── main.tsx          # React entry point
└── style.css         # Responsive visual system
docs/
└── screenshots/      # README screenshot assets
```

## Technology

- React 19 + TypeScript
- Vite
- Motion for interface and layout transitions
- Browser LocalStorage for persistence

## Quality checks

Run the production build before committing:

```bash
npm run build
```

## Roadmap

The app is intentionally structured to allow a future AI scheduling assistant. A future release can introduce a suggestion layer that reads timetable blocks, target gaps, priority, deadlines, and preferred focus windows, then proposes blocks for the user to accept or reject. It should never overwrite manual planning automatically.

## Contributing

This is currently a personal local-first project. Keep changes focused, preserve the target-versus-fixed-time distinction, and run `npm run build` before opening a change.

## License

No license has been selected yet. Add one before distributing the project publicly.
