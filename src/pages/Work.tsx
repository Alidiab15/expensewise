import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useApp } from '../app-context'
import { calculateShiftPay, loadJobsAndShifts, supabase, today, type Job, type Shift, type ShiftType } from '../lib'
import { Status } from '../ui'

type ActiveClock = { jobId: string; startIso: string; startTime: string; date: string }

const CLOCK_KEY = 'expensewise_active_clock'
const pad2 = (n: number) => String(n).padStart(2, '0')
const nowHHMM = () => { const d = new Date(); return `${pad2(d.getHours())}:${pad2(d.getMinutes())}` }

export default function Work() {
  const { t, money } = useApp()
  const [tab, setTab] = useState<'now' | 'shifts' | 'settings'>('now')
  const [jobs, setJobs] = useState<Job[] | null>(null)
  const [shifts, setShifts] = useState<Shift[]>([])
  const [jobId, setJobId] = useState<string>('')
  const [failed, setFailed] = useState(false)

  // Live clock-in state
  const [clock, setClock] = useState<ActiveClock | null>(() => {
    try { const raw = localStorage.getItem(CLOCK_KEY); return raw ? JSON.parse(raw) : null } catch { return null }
  })
  const [elapsedSec, setElapsedSec] = useState(0)
  const [holdProgress, setHoldProgress] = useState(0)
  const holdTimer = useRef<number | null>(null)

  // Shifts month filter & manual shift modal
  const [monthKey, setMonthKey] = useState(() => today().slice(0, 7))
  const [showAddShift, setShowAddShift] = useState(false)
  const [sDate, setSDate] = useState(today())
  const [sStart, setSStart] = useState('08:00')
  const [sEnd, setSEnd] = useState('16:00')
  const [sType, setSType] = useState<ShiftType>('regular')
  const [sNote, setSNote] = useState('')

  // Job settings editor
  const [editCard, setEditCard] = useState<'rate' | 'overtime' | 'breaks' | 'travel' | 'special' | 'cycle' | null>(null)
  const [newJobName, setNewJobName] = useState('')
  const [showNewJob, setShowNewJob] = useState(false)

  const load = () => {
    setFailed(false)
    loadJobsAndShifts()
      .then(({ jobs: jList, shifts: sList }) => {
        setJobs(jList)
        setShifts(sList)
        setJobId((prev) => (prev && jList.some((x) => x.id === prev) ? prev : jList[0].id))
      })
      .catch(() => setFailed(true))
  }

  useEffect(load, [])

  useEffect(() => {
    if (!clock) { setElapsedSec(0); return }
    const tick = () => setElapsedSec(Math.max(0, Math.floor((Date.now() - new Date(clock.startIso).getTime()) / 1000)))
    tick()
    const i = setInterval(tick, 1000)
    return () => clearInterval(i)
  }, [clock])

  if (!jobs) return <Status failed={failed} retry={load} />
  const job = jobs.find((j) => j.id === jobId) || jobs[0]

  // Long-press logic (1.1s) to prevent accidental clock in/out
  function startHold() {
    if (holdTimer.current) return
    const started = Date.now()
    holdTimer.current = window.setInterval(() => {
      const p = Math.min(100, ((Date.now() - started) / 1100) * 100)
      setHoldProgress(p)
      if (p >= 100) {
        stopHold()
        toggleClock()
      }
    }, 30)
  }

  function stopHold() {
    if (holdTimer.current) {
      clearInterval(holdTimer.current)
      holdTimer.current = null
    }
    setHoldProgress(0)
  }

  async function toggleClock() {
    if (!clock) {
      const next: ActiveClock = { jobId: job.id, startIso: new Date().toISOString(), startTime: nowHHMM(), date: today() }
      setClock(next)
      try { localStorage.setItem(CLOCK_KEY, JSON.stringify(next)) } catch { /* ignore */ }
    } else {
      const endT = nowHHMM()
      const activeJob = jobs?.find((j) => j.id === clock.jobId) || job
      const calc = calculateShiftPay(activeJob, clock.startTime, endT, 'regular', activeJob.break_minutes)
      const { error } = await supabase.from('shifts').insert({
        job_id: activeJob.id,
        shift_date: clock.date,
        start_time: clock.startTime,
        end_time: endT,
        shift_type: 'regular',
        break_minutes: activeJob.break_minutes,
        hours: Math.max(0.05, calc.hours),
        earned: calc.earned,
      })
      if (error) return alert(`${t('error')}:${error.message}`)
      setClock(null)
      try { localStorage.removeItem(CLOCK_KEY) } catch { /* ignore */ }
      load()
      setTab('shifts')
    }
  }

  async function addQuickShift(start: string, end: string, label: string) {
    const calc = calculateShiftPay(job, start, end, 'regular', job.break_minutes)
    const { error } = await supabase.from('shifts').insert({
      job_id: job.id,
      shift_date: today(),
      start_time: start,
      end_time: end,
      shift_type: 'regular',
      break_minutes: job.break_minutes,
      hours: calc.hours,
      earned: calc.earned,
      note: label,
    })
    if (error) return alert(`${t('error')}:${error.message}`)
    load()
    setTab('shifts')
  }

  async function handleSaveManualShift(e: FormEvent) {
    e.preventDefault()
    const calc = calculateShiftPay(job, sStart, sEnd, sType, job.break_minutes)
    const { error } = await supabase.from('shifts').insert({
      job_id: job.id,
      shift_date: sDate,
      start_time: sStart,
      end_time: sEnd,
      shift_type: sType,
      break_minutes: job.break_minutes,
      hours: calc.hours,
      earned: calc.earned,
      note: sNote || null,
    })
    if (error) return alert(`${t('error')}:${error.message}`)
    setShowAddShift(false)
    setSNote('')
    load()
  }

  async function deleteShift(id: string) {
    if (!confirm(t('confirmDel'))) return
    const { error } = await supabase.from('shifts').delete().eq('id', id)
    if (error) return alert(`${t('error')}:${error.message}`)
    load()
  }

  async function updateJobField(patch: Partial<Job>) {
    const { error } = await supabase.from('jobs').update(patch).eq('id', job.id)
    if (error) return alert(`${t('error')}:${error.message}`)
    setEditCard(null)
    load()
  }

  async function createNewJob(e: FormEvent) {
    e.preventDefault()
    if (!newJobName.trim()) return
    const { data, error } = await supabase.from('jobs').insert({ name: newJobName.trim(), hourly_rate: 35.9 }).select('*').single()
    if (error) return alert(`${t('error')}:${error.message}`)
    setNewJobName('')
    setShowNewJob(false)
    await load()
    if (data) setJobId(data.id)
  }

  const shiftMonthList = shifts.filter((s) => s.job_id === job.id && s.shift_date.startsWith(monthKey))
  const totalHours = shiftMonthList.reduce((sum, s) => sum + Number(s.hours), 0)
  const totalSalary = shiftMonthList.reduce((sum, s) => sum + Number(s.earned), 0)

  const hh = pad2(Math.floor(elapsedSec / 3600))
  const mm = pad2(Math.floor((elapsedSec % 3600) / 60))
  const ss = pad2(elapsedSec % 60)

  const stepMonth = (delta: number) => {
    const [y, m] = monthKey.split('-').map(Number)
    const d = new Date(y, m - 1 + delta, 1)
    setMonthKey(`${d.getFullYear()}-${pad2(d.getMonth() + 1)}`)
  }

  return (
    <>
      <div className="between">
        <h1>{t('work') || 'Work'}</h1>
        <select value={job.id} onChange={(e) => setJobId(e.target.value)} style={{ width: 'auto' }}>
          {jobs.map((j) => <option key={j.id} value={j.id}>{j.name}</option>)}
        </select>
      </div>

      <div className="actions">
        <button type="button" className={`btn ${tab === 'now' ? 'primary' : ''}`} onClick={() => setTab('now')}>⏱ Now</button>
        <button type="button" className={`btn ${tab === 'shifts' ? 'primary' : ''}`} onClick={() => setTab('shifts')}>📅 Shifts</button>
        <button type="button" className={`btn ${tab === 'settings' ? 'primary' : ''}`} onClick={() => setTab('settings')}>⚙️ Settings</button>
      </div>

      {tab === 'now' && (
        <section className="card form" style={{ textAlign: 'center' }}>
          <strong style={{ fontSize: 32, letterSpacing: 2 }}>{hh}:{mm}:{ss}</strong>
          <small className="muted">
            {clock ? `Started at ${clock.startTime}` : `${job.name} · ${money(Number(job.hourly_rate))}/h`}
          </small>

          <button
            type="button"
            className="btn primary"
            onMouseDown={startHold}
            onMouseUp={stopHold}
            onMouseLeave={stopHold}
            onTouchStart={startHold}
            onTouchEnd={stopHold}
            style={{ padding: '16px 24px', fontSize: 16 }}
          >
            {clock ? 'Hold to Clock Out' : 'Hold to Clock In'}
            {holdProgress > 0 ? ` (${Math.round(holdProgress)}%)` : ''}
          </button>

          <div className="actions" style={{ justifyContent: 'center' }}>
            <button type="button" className="btn small-btn" onClick={() => addQuickShift('08:00', '16:00', 'Morning')}>+ 08:00–16:00</button>
            <button type="button" className="btn small-btn" onClick={() => addQuickShift('16:00', '23:00', 'Evening')}>+ 16:00–23:00</button>
          </div>
        </section>
      )}

      {tab === 'shifts' && (
        <>
          <section className="card form">
            <div className="between">
              <button type="button" className="btn small-btn" onClick={() => stepMonth(-1)}>◀</button>
              <b>{monthKey}</b>
              <button type="button" className="btn small-btn" onClick={() => stepMonth(1)}>▶</button>
            </div>
            <div className="between">
              <span className="muted">{totalHours.toFixed(2)} h</span>
              <b>{money(totalSalary)}</b>
            </div>
            <button type="button" className="btn primary" onClick={() => setShowAddShift(!showAddShift)}>
              + Add Shift
            </button>
          </section>

          {showAddShift && (
            <form className="card form" onSubmit={handleSaveManualShift}>
              <input type="date" value={sDate} onChange={(e) => setSDate(e.target.value)} required />
              <div className="actions">
                <input type="time" value={sStart} onChange={(e) => setSStart(e.target.value)} required />
                <input type="time" value={sEnd} onChange={(e) => setSEnd(e.target.value)} required />
              </div>
              <select value={sType} onChange={(e) => setSType(e.target.value as ShiftType)}>
                <option value="regular">Regular</option>
                <option value="friday">Friday</option>
                <option value="shabbat">Shabbat</option>
                <option value="holiday">Holiday</option>
              </select>
              <input type="text" placeholder="Note (optional)" value={sNote} onChange={(e) => setSNote(e.target.value)} />
              <button className="btn primary">{t('save')}</button>
            </form>
          )}

          <section className="card">
            {shiftMonthList.length ? (
              <div className="list">
                {shiftMonthList.map((s) => (
                  <div key={s.id} className="row between">
                    <div>
                      <b>{s.shift_date} ({s.start_time}–{s.end_time})</b>
                      <small className="muted">{Number(s.hours).toFixed(2)} h · {s.shift_type}{s.note ? ` · ${s.note}` : ''}</small>
                    </div>
                    <div className="actions">
                      <b>{money(Number(s.earned))}</b>
                      <button type="button" className="btn small-btn" onClick={() => deleteShift(s.id)}>🗑</button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="muted">{t('No shifts yet')}</p>
            )}
          </section>
        </>
      )}

      {tab === 'settings' && (
        <section className="card form">
          <div className="between">
            <b>{job.name}</b>
            <button type="button" className="btn small-btn" onClick={() => setShowNewJob(!showNewJob)}>+ New Job</button>
          </div>

          {showNewJob && (
            <form className="actions" onSubmit={createNewJob}>
              <input type="text" placeholder="Job name" value={newJobName} onChange={(e) => setNewJobName(e.target.value)} required />
              <button className="btn primary">{t('save')}</button>
            </form>
          )}

          <div className="between">
            <span>Hourly rate: <b>{money(Number(job.hourly_rate))}</b></span>
            <button type="button" className="btn small-btn" onClick={() => setEditCard(editCard === 'rate' ? null : 'rate')}>✏️</button>
          </div>
          {editCard === 'rate' && (
            <form
              className="actions"
              onSubmit={(e) => {
                e.preventDefault()
                const val = Number(new FormData(e.currentTarget).get('rate'))
                if (Number.isFinite(val) && val > 0) updateJobField({ hourly_rate: val })
              }}
            >
              <input name="rate" type="number" step="0.1" defaultValue={job.hourly_rate} required />
              <button className="btn primary">{t('save')}</button>
            </form>
          )}

          <div className="between">
            <span>Break minutes: <b>{job.break_minutes}</b></span>
            <button type="button" className="btn small-btn" onClick={() => setEditCard(editCard === 'breaks' ? null : 'breaks')}>✏️</button>
          </div>
          {editCard === 'breaks' && (
            <form
              className="actions"
              onSubmit={(e) => {
                e.preventDefault()
                const val = Number(new FormData(e.currentTarget).get('brk'))
                if (Number.isFinite(val) && val >= 0) updateJobField({ break_minutes: val })
              }}
            >
              <input name="brk" type="number" step="1" defaultValue={job.break_minutes} required />
              <button className="btn primary">{t('save')}</button>
            </form>
          )}
        </section>
      )}
    </>
  )
}
