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
      if (error) return alert(t('error'))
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
    if (error) return alert(t('error'))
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
    if (error) return alert(t('error'))
    setShowAddShift(false)
    setSNote('')
    load()
  }

  async function deleteShift(id: string) {
    if (!confirm(t('confirmDel'))) return
    const { error } = await supabase.from('shifts').delete().eq('id', id)
    if (error) return alert(t('error'))
    load()
  }

  async function updateJobField(patch: Partial<Job>) {
    const { error } = await supabase.from('jobs').update(patch).eq('id', job.id)
    if (error) return alert(t('error'))
    setEditCard(null)
    load()
  }

  async function createNewJob(e: FormEvent) {
    e.preventDefault()
    if (!newJobName.trim()) return
    const { data, error } = await supabase.from('jobs').insert({ name: newJobName.trim(), hourly_rate: 35.9 }).select('*').single()
    if (error) return alert(t('error'))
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
        <h1>💼 {t('work')}</h1>
        <div className="actions">
          <select value={job.id} onChange={(e) => setJobId(e.target.value)} style={{ minHeight: 40, width: 'auto' }}>
            {jobs.map((j) => <option key={j.id} value={j.id}>{j.name}</option>)}
          </select>
          <button type="button" className="btn" style={{ minHeight: 40, padding: '4px 10px' }} onClick={() => setShowNewJob(!showNewJob)}>+</button>
        </div>
      </div>

      {showNewJob && (
        <form className="card actions" onSubmit={createNewJob}>
          <input required placeholder={t('jobName')} value={newJobName} onChange={(e) => setNewJobName(e.target.value)} />
          <button className="btn primary">{t('save')}</button>
        </form>
      )}

      {/* Sub-navigation matching אחראי משמרת */}
      <div className="work-tabs">
        <button type="button" className={tab === 'now' ? 'active' : ''} onClick={() => setTab('now')}>🎯 {t('nowTab')}</button>
        <button type="button" className={tab === 'shifts' ? 'active' : ''} onClick={() => setTab('shifts')}>📋 {t('shiftsTab')}</button>
        <button type="button" className={tab === 'settings' ? 'active' : ''} onClick={() => setTab('settings')}>⚙️ {t('jobSettingsTab')}</button>
      </div>

      {/* TAB 1: NOW (Clock In / Out with Long Press + Quick Shifts) */}
      {tab === 'now' && (
        <div className="card center form" style={{ padding: '28px 16px' }}>
          <div className="clock-ring">
            <strong dir="ltr" style={{ fontSize: '2rem' }}>{clock ? `${hh}:${mm}:${ss}` : '00:00:00'}</strong>
            <small>{clock ? `${t('inShiftNow')} (${clock.startTime})` : t('notInShift')}</small>
          </div>

          <p className="muted small">{clock ? t('holdToClockOut') : t('holdToClockIn')}</p>

          <button
            type="button"
            className={`hold-btn ${clock ? 'active' : ''}`}
            onMouseDown={startHold}
            onMouseUp={stopHold}
            onMouseLeave={stopHold}
            onTouchStart={startHold}
            onTouchEnd={stopHold}
          >
            <span className="hold-fill" style={{ width: `${holdProgress}%` }} />
            <span className="hold-label">{clock ? '⏹️' : '▶️'}</span>
          </button>

          {job.quick_shifts?.length > 0 && (
            <div style={{ marginTop: 12, textAlign: 'start' }}>
              <small className="muted">{t('quickShifts')}</small>
              <div className="actions" style={{ flexWrap: 'wrap', marginTop: 6 }}>
                {job.quick_shifts.map((qs, i) => (
                  <button key={i} type="button" className="btn grow" onClick={() => addQuickShift(qs.start, qs.end, qs.label)}>
                    ⚡ {qs.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: SHIFTS & MONTHLY SALARY CARD */}
      {tab === 'shifts' && (
        <>
          <section className="hero">
            <div className="between" style={{ width: '100%' }}>
              <button type="button" className="btn" style={{ minHeight: 36, padding: '4px 12px' }} onClick={() => stepMonth(-1)}>‹</button>
              <strong style={{ fontSize: '1.3rem' }}>{monthKey}</strong>
              <button type="button" className="btn" style={{ minHeight: 36, padding: '4px 12px' }} onClick={() => stepMonth(1)}>›</button>
            </div>
            <div className="between" style={{ width: '100%', marginTop: 12 }}>
              <div>
                <small>{t('salaryLabel')}</small>
                <div style={{ fontSize: '1.9rem', fontWeight: 700 }}>{money(totalSalary)}</div>
              </div>
              <div style={{ textAlign: 'end' }}>
                <small>{t('hoursLabel')}</small>
                <div style={{ fontSize: '1.5rem', fontWeight: 700 }}>{totalHours.toFixed(1)}</div>
              </div>
            </div>
            <button type="button" className="btn" onClick={() => setShowAddShift(!showAddShift)}>+ {t('addShift')}</button>
          </section>

          {showAddShift && (
            <form className="card form" onSubmit={handleSaveManualShift}>
              <label>{t('date')}<input type="date" required value={sDate} onChange={(e) => setSDate(e.target.value)} /></label>
              <div className="actions">
                <label className="grow">{t('startTime')}<input type="time" required value={sStart} onChange={(e) => setSStart(e.target.value)} /></label>
                <label className="grow">{t('endTime')}<input type="time" required value={sEnd} onChange={(e) => setSEnd(e.target.value)} /></label>
              </div>
              <label>{t('shiftType')}
                <select value={sType} onChange={(e) => setSType(e.target.value as ShiftType)}>
                  <option value="regular">{t('regularShift')}</option>
                  <option value="special">{t('specialShift')} ({job.special_rate_pct}%)</option>
                  <option value="sick_1">{t('sickDay1')}</option>
                  <option value="sick_2_3">{t('sickDay23')}</option>
                  <option value="sick_4_plus">{t('sickDay4')}</option>
                </select>
              </label>
              <label>{t('note')}<input type="text" maxLength={200} value={sNote} onChange={(e) => setSNote(e.target.value)} /></label>
              <div className="actions">
                <button className="btn primary grow">{t('save')}</button>
                <button type="button" className="btn" onClick={() => setShowAddShift(false)}>{t('cancel')}</button>
              </div>
            </form>
          )}

          <div className="card list">
            {shiftMonthList.length === 0 ? (
              <p className="muted pad center">{t('noShiftsMonth')}</p>
            ) : (
              shiftMonthList.map((s) => (
                <div key={s.id} className="row">
                  <span className="ico" style={{ background: '#0ea5e926' }}>🕒</span>
                  <div className="grow">
                    <b>{s.shift_date} · <span dir="ltr">{s.start_time}–{s.end_time}</span></b>
                    <small>{Number(s.hours).toFixed(2)} {t('hoursLabel')} {s.note ? `· ${s.note}` : ''}</small>
                  </div>
                  <b>{money(Number(s.earned))}</b>
                  <button type="button" className="link" style={{ color: '#f43f5e' }} onClick={() => deleteShift(s.id)}>🗑</button>
                </div>
              ))
            )}
          </div>
        </>
      )}

      {/* TAB 3: JOB SETTINGS (Every tile is functional and updates payroll rules) */}
      {tab === 'settings' && (
        <>
          <div className="tiles">
            <button type="button" className="card tile center" onClick={() => setEditCard('rate')}>
              <span style={{ fontSize: '1.6rem' }}>💵</span>
              <b>{t('hourlyRate')}</b>
              <small>{money(Number(job.hourly_rate))}</small>
            </button>

            <button type="button" className="card tile center" onClick={() => setEditCard('overtime')}>
              <span style={{ fontSize: '1.6rem' }}>⏱️</span>
              <b>{t('overtimeRule')}</b>
              <small>{t('afterHours')} {job.overtime_after}</small>
            </button>

            <button type="button" className="card tile center" onClick={() => setEditCard('breaks')}>
              <span style={{ fontSize: '1.6rem' }}>🍲</span>
              <b>{t('breaksRule')}</b>
              <small>{job.break_minutes}m · {job.paid_break ? t('paidBreak') : t('unpaidBreak')}</small>
            </button>

            <button type="button" className="card tile center" onClick={() => setEditCard('travel')}>
              <span style={{ fontSize: '1.6rem' }}>🚌</span>
              <b>{t('travelRule')}</b>
              <small>{money(Number(job.travel_per_shift))}</small>
            </button>

            <button type="button" className="card tile center" onClick={() => setEditCard('special')}>
              <span style={{ fontSize: '1.6rem' }}>%</span>
              <b>{t('specialRateRule')}</b>
              <small>{job.special_rate_pct}%</small>
            </button>

            <button type="button" className="card tile center" onClick={() => setEditCard('cycle')}>
              <span style={{ fontSize: '1.6rem' }}>📅</span>
              <b>{t('cycleStartRule')}</b>
              <small>{job.cycle_start_day}</small>
            </button>
          </div>

          {editCard && (
            <JobRuleEditor
              job={job}
              field={editCard}
              onSave={updateJobField}
              onClose={() => setEditCard(null)}
            />
          )}
        </>
      )}
    </>
  )
}

function JobRuleEditor({
  job,
  field,
  onSave,
  onClose,
}: {
  job: Job
  field: 'rate' | 'overtime' | 'breaks' | 'travel' | 'special' | 'cycle'
  onSave: (patch: Partial<Job>) => Promise<void>
  onClose: () => void
}) {
  const { t } = useApp()
  const [val, setVal] = useState(() => {
    if (field === 'rate') return String(job.hourly_rate)
    if (field === 'overtime') return String(job.overtime_after)
    if (field === 'breaks') return String(job.break_minutes)
    if (field === 'travel') return String(job.travel_per_shift)
    if (field === 'special') return String(job.special_rate_pct)
    return String(job.cycle_start_day)
  })
  const [paidBreak, setPaidBreak] = useState(job.paid_break)

  function submit(e: FormEvent) {
    e.preventDefault()
    const num = Number(val)
    if (!Number.isFinite(num)) return
    if (field === 'rate') onSave({ hourly_rate: num })
    else if (field === 'overtime') onSave({ overtime_after: num })
    else if (field === 'breaks') onSave({ break_minutes: Math.round(num), paid_break: paidBreak })
    else if (field === 'travel') onSave({ travel_per_shift: num })
    else if (field === 'special') onSave({ special_rate_pct: Math.round(num) })
    else onSave({ cycle_start_day: Math.min(28, Math.max(1, Math.round(num))) })
  }

  return (
    <form className="card form" onSubmit={submit}>
      <b>
        {field === 'rate' ? t('hourlyRate')
          : field === 'overtime' ? t('overtimeRule')
          : field === 'breaks' ? t('breaksRule')
          : field === 'travel' ? t('travelRule')
          : field === 'special' ? t('specialRateRule')
          : t('cycleStartRule')}
      </b>
      <input type="number" step="0.1" min="0" required value={val} onChange={(e) => setVal(e.target.value)} />
      {field === 'breaks' && (
        <label className="check">
          <input type="checkbox" checked={paidBreak} onChange={(e) => setPaidBreak(e.target.checked)} />
          {t('paidBreak')}
        </label>
      )}
      <div className="actions">
        <button className="btn primary grow">{t('save')}</button>
        <button type="button" className="btn" onClick={onClose}>{t('cancel')}</button>
      </div>
    </form>
  )
}
