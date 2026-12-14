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

// Shrinks the photo (saves storage and upload time) and drops EXIF data such as location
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
  // the leading quote stops spreadsheet apps from running a cell as a formula
  const cell = (v: unknown) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"` }
  const lines = [header, ...rows.map((e) => [e.spent_on, e.merchant, catName(e.category), e.amount, e.note])]
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob(['﻿' + lines.map((l) => l.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }))
  a.download = `expenses-${today()}.csv`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
