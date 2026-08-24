import { motion } from 'motion/react'
import { useEffect, useMemo, useState } from 'react'
import { seededData, STORAGE_KEY, type CalendarBlock, type Commitment, type PlannerData } from './planner-data'

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const HOURS = Array.from({ length: 14 }, (_, index) => index + 8)
const DAY_MINUTES = 24 * 60

function loadData(): PlannerData {
  try { const saved = localStorage.getItem(STORAGE_KEY); return saved ? JSON.parse(saved) as PlannerData : seededData } catch { return seededData }
}
const hours = (minutes: number) => `${minutes / 60}h`
const blockMinutes = (block: CalendarBlock) => (block.end - block.start) * 60

function App() {
  const [data, setData] = useState<PlannerData>(loadData)
  const [activeDay, setActiveDay] = useState(0)
  useEffect(() => { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)) }, [data])
  const summary = useMemo(() => {
    const sum = (types: string[]) => data.blocks.filter((block) => types.includes(block.type)).reduce((total, block) => total + blockMinutes(block), 0)
    const fixed = sum(['fixed']), flexible = sum(['allocation', 'buffer']), personal = sum(['personal'])
    return { fixed, flexible, personal, planned: fixed + flexible + personal, free: 7 * DAY_MINUTES - fixed - flexible - personal }
  }, [data.blocks])
  const commitmentFor = (id?: string) => data.commitments.find((commitment) => commitment.id === id)
  const scheduled = (commitment: Commitment) => data.blocks.filter((block) => block.commitmentId === commitment.id && (block.type === 'allocation' || block.type === 'buffer')).reduce((total, block) => total + blockMinutes(block), 0)
  const fixedFor = (commitment: Commitment) => data.blocks.filter((block) => block.commitmentId === commitment.id && block.type === 'fixed').reduce((total, block) => total + blockMinutes(block), 0)
  const resetPlanner = () => { if (window.confirm('Reset the planner to the seeded Week 36 example?')) setData(seededData) }

  return <main className="app-shell">
    <header className="topbar">
      <div className="brand"><span className="brand-mark">◒</span><span>Weekcraft</span></div>
      <div className="week-switcher"><button aria-label="Previous week">‹</button><strong>Week 36</strong><span>31 Aug — 6 Sep 2026</span><button aria-label="Next week">›</button></div>
      <div className="topbar-actions"><button className="ghost-button">Today</button><button className="avatar" aria-label="Profile">Y</button></div>
    </header>
    <section className="intro-row">
      <div><p className="eyebrow">YOUR WEEK, AT A GLANCE</p><h1>Make room for what matters.</h1><p className="subtitle">Your fixed commitments are in. Now place your energy with intention.</p></div>
      <div className="intro-actions"><button className="ghost-button" onClick={resetPlanner}>↻ Reset example</button><button className="primary-button">＋ Add block</button></div>
    </section>
    <section className="stat-row" aria-label="Weekly totals">
      <Stat label="Fixed time" value={hours(summary.fixed)} detail="Classes & meetings" tone="blue" /><Stat label="Flexible time" value={hours(summary.flexible)} detail="Study, work & buffer" tone="coral" /><Stat label="Personal time" value={hours(summary.personal)} detail="Meals & routines" tone="lavender" /><Stat label="Free time" value={hours(summary.free)} detail="Still open this week" tone="sage" />
    </section>
    <section className="planner-layout">
      <div className="calendar-card">
        <div className="calendar-toolbar"><div><h2>Weekly plan</h2><span>Asia/Singapore · 15-minute blocks</span></div><div className="legend"><i className="fixed-dot" /> Fixed <i className="flex-dot" /> Flexible <i className="personal-dot" /> Personal</div></div>
        <div className="calendar-wrap"><div className="calendar-head"><div className="time-spacer" />{DAYS.map((day, index) => <button className={`day-head ${activeDay === index ? 'active' : ''}`} onClick={() => setActiveDay(index)} key={day}><span>{day}</span><b>{31 + index}</b></button>)}</div>
          <div className="calendar-body"><div className="time-axis">{HOURS.map((hour) => <span key={hour}>{String(hour).padStart(2, '0')}:00</span>)}</div><div className="day-columns">{DAYS.map((day, dayIndex) => <div className="day-column" key={day}>{HOURS.map((hour) => <div className="hour-line" key={hour} />)}{data.blocks.filter((block) => block.day === dayIndex).map((block) => {
            const commitment = commitmentFor(block.commitmentId), top = ((block.start - 8) / HOURS.length) * 100, height = ((block.end - block.start) / HOURS.length) * 100
            return <motion.article layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ type: 'spring', stiffness: 320, damping: 26 }} className={`calendar-block ${block.type}`} style={{ top: `${top}%`, height: `${height}%`, '--block-color': commitment?.color ?? '#8d8a79' } as React.CSSProperties} key={block.id}><strong>{block.title}</strong><span>{block.start}:00 – {block.end}:00 {block.locked ? '· 🔒' : ''}</span></motion.article>
          })}</div>)}</div></div>
        </div>
      </div>
      <aside className="sidebar">
        <section className="focus-card"><div className="focus-icon">✦</div><div><p className="eyebrow">WEEKLY RHYTHM</p><h2>{hours(summary.planned)} planned</h2><p>{hours(summary.free)} remains open. You have room to breathe.</p></div></section>
        <section className="commitments-card"><div className="card-title"><div><p className="eyebrow">COMMITMENTS</p><h2>Target progress</h2></div><button className="icon-button" aria-label="Add commitment">＋</button></div><div className="commitment-list">{data.commitments.map((commitment) => {
          const allocated = scheduled(commitment), fixed = fixedFor(commitment), remaining = commitment.targetMinutes - allocated, progress = Math.min(100, (allocated / commitment.targetMinutes) * 100)
          return <motion.div layout className="commitment" key={commitment.id}><div className="commitment-line"><span className="color-dot" style={{ background: commitment.color }} /><strong>{commitment.name}</strong><span className="target-label">{hours(allocated)} / {hours(commitment.targetMinutes)}</span></div><div className="progress-track"><span style={{ width: `${progress}%`, background: commitment.color }} /></div><div className="commitment-meta"><span>{remaining >= 0 ? `${hours(remaining)} to allocate` : `${hours(Math.abs(remaining))} over target`}</span>{fixed > 0 && <span>{hours(fixed)} fixed</span>}</div></motion.div>
        })}</div></section>
        <section className="tip-card"><span>⌁</span><p><strong>Start small.</strong> Add your recurring basics first, then protect the work that needs deep focus.</p></section>
      </aside>
    </section>
  </main>
}
function Stat({ label, value, detail, tone }: { label: string; value: string; detail: string; tone: string }) { return <article className={`stat ${tone}`}><p>{label}</p><strong>{value}</strong><span>{detail}</span></article> }
export default App
