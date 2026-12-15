import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY
export const configured = Boolean(url && key)
export const supabase = createClient(url || 'http://localhost', key || 'missing')

export const CATS = ['groceries','dining','transport','bills','shopping','health','education','other'] as const
export type Cat = (typeof CATS)[number]
export const COLORS: Record<Cat, string> = { groceries: '#10b981', dining: '#f59e0b', transport: '#0ea5e9', bills: '#8b5cf6', shopping: '#ec4899', health: '#f43f5e', education: '#6366f1', other: '#94a3b8' }
export const ICONS: Record<Cat, string> = { groceries: '🛒', dining: '☕', transport: '🚗', bills: '⚡', shopping: '🛍️', health: '❤️', education: '🎓', other: '📦' }

export type Expense = { id: string; merchant: string; amount: number; spent_on: string; category: Cat; note: string | null; receipt_path: string | null }
export type MonthlyBudget = { id: string; month_key: string; amount: number }

export type QuickShift = { label: string; start: string; end: string }
export type Job = {
  id: string; name: string; hourly_rate: number; overtime_after: number
  special_rate_pct: number; break_minutes: number; paid_break: boolean
  travel_per_shift: number; cycle_start_day: number; quick_shifts: QuickShift[]
}
export type ShiftType = 'regular' | 'special' | 'sick_1' | 'sick_2_3' | 'sick_4_plus'
export type Shift = {
  id: string; job_id: string; shift_date: string; start_time: string; end_time: string
  shift_type: ShiftType; break_minutes: number; hours: number; earned: number; note: string | null
}

export const today = () => new Date().toLocaleDateString('en-CA')

export async function loadExpenses(): Promise<Expense[]> {
  const out: Expense[] = []
  for (let i = 0; ; i += 1000) {
    const { data, error } = await supabase.from('expenses').select('*').order('spent_on', { ascending: false }).order('created_at', { ascending: false }).range(i, i + 999)
    if (error) throw error
    out.push(...(data as Expense[]))
    if (data.length < 1000) return out
  }
}

export async function loadBudgets(): Promise<MonthlyBudget[]> {
  const { data, error } = await supabase.from('monthly_budgets').select('*').order('month_key', { ascending: false })
  if (error) throw error
  return (data || []) as MonthlyBudget[]
}

export function resolveMonthBudget(budgets: MonthlyBudget[], monthKey: string): number | null {
  const exact = budgets.find((b) => b.month_key === monthKey)
  if (exact) return Number(exact.amount)
  const prior = budgets.find((b) => b.month_key < monthKey)
  return prior ? Number(prior.amount) : null
}

export async function saveMonthBudget(monthKey: string, amount: number): Promise<void> {
  const { error } = await supabase
    .from('monthly_budgets')
    .upsert({ month_key: monthKey, amount, updated_at: new Date().toISOString() }, { onConflict: 'user_id,month_key' })
  if (error) throw error
}

export async function loadJobsAndShifts(): Promise<{ jobs: Job[]; shifts: Shift[] }> {
  let { data: jobs, error: jErr } = await supabase.from('jobs').select('*').order('created_at', { ascending: true })
  if (jErr) throw jErr
  if (!jobs || jobs.length === 0) {
    const { data: created, error: cErr } = await supabase
      .from('jobs')
      .insert({ name: 'עבודה 1', hourly_rate: 35.9 })
      .select('*')
      .single()
    if (cErr) throw cErr
    jobs = [created]
  }
  const { data: shifts, error: sErr } = await supabase
    .from('shifts')
    .select('*')
    .order('shift_date', { ascending: false })
    .order('start_time', { ascending: false })
  if (sErr) throw sErr
  return { jobs: jobs as Job[], shifts: (shifts || []) as Shift[] }
}

export function calculateShiftPay(
  job: Job,
  startTime: string,
  endTime: string,
  shiftType: ShiftType,
  breakMinutes: number
): { hours: number; earned: number } {
  const [sh, sm] = startTime.split(':').map(Number)
  const [eh, em] = endTime.split(':').map(Number)
  let mins = eh * 60 + em - (sh * 60 + sm)
  if (mins <= 0) mins += 24 * 60
  if (!job.paid_break) mins = Math.max(0, mins - breakMinutes)
  const hours = Math.round((mins / 60) * 100) / 100
  const rate = Number(job.hourly_rate)
  const travel = shiftType.startsWith('sick_') ? 0 : Number(job.travel_per_shift || 0)

  if (shiftType === 'sick_1') return { hours, earned: 0 }
  if (shiftType === 'sick_2_3') return { hours, earned: Math.round(hours * rate * 0.5 * 100) / 100 }
  if (shiftType === 'sick_4_plus') return { hours, earned: Math.round(hours * rate * 100) / 100 }

  if (shiftType === 'special') {
    const mult = Number(job.special_rate_pct || 150) / 100
    return { hours, earned: Math.round((hours * rate * mult + travel) * 100) / 100 }
  }

  const baseLimit = Number(job.overtime_after || 8)
  const regularH = Math.min(hours, baseLimit)
  const ot125H = Math.max(0, Math.min(hours - baseLimit, 2))
  const ot150H = Math.max(0, hours - baseLimit - 2)
  const wage = regularH * rate + ot125H * rate * 1.25 + ot150H * rate * 1.5 + travel
  return { hours, earned: Math.round(wage * 100) / 100 }
}

export async function compress(file: File): Promise<Blob> {
  const src = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = src
    await img.decode()
    const scale = Math.min(1, 1800 / Math.max(img.width, img.height))
    const c = document.createElement('canvas')
    c.width = Math.round(img.width * scale)
    c.height = Math.round(img.height * scale)
    const ctx = c.getContext('2d')!
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, c.width, c.height)
    ctx.drawImage(img, 0, 0, c.width, c.height)
    return await new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('image'))), 'image/jpeg', 0.82))
  } finally {
    URL.revokeObjectURL(src)
  }
}

export const toBase64 = (b: Blob) => new Promise<string>((ok, no) => {
  const r = new FileReader()
  r.onload = () => ok(String(r.result).split(',')[1])
  r.onerror = no
  r.readAsDataURL(b)
})

export function downloadCsv(rows: Expense[], header: string[], catName: (c: Cat) => string) {
  const cell = (v: unknown) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"` }
  const lines = [header, ...rows.map((e) => [e.spent_on, e.merchant, catName(e.category), e.amount, e.note])]
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob(['\ufeff' + lines.map((l) => l.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }))
  a.download = `expenses-${today()}.csv`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
