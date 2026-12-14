import { useState, type FormEvent } from 'react'
import { useApp } from './app-context'
import { CATS, today, type Cat } from './lib'

export type Draft = { merchant: string; amount: string; spent_on: string; category: Cat; note: string }
export const blank = (): Draft => ({ merchant: '', amount: '', spent_on: today(), category: 'other', note: '' })

export function ExpenseForm({ initial, onSave, onCancel }: { initial: Draft; onSave: (d: Draft) => Promise<void>; onCancel: () => void }) {
  const { t } = useApp()
  const [d, setD] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const set = (k: keyof Draft) => (e: { target: { value: string } }) => setD({ ...d, [k]: e.target.value })
  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true); setFailed(false)
    try { await onSave(d) } catch { setFailed(true); setBusy(false) }
  }
  return (
    <form className="card form" onSubmit={submit}>
      <label>{t('merchant')}<input required maxLength={120} dir="auto" value={d.merchant} onChange={set('merchant')} /></label>
      <label>{t('amount')}<input required type="number" inputMode="decimal" min="0.01" max="9999999999" step="0.01" value={d.amount} onChange={set('amount')} /></label>
      <label>{t('date')}<input required type="date" value={d.spent_on} onChange={set('spent_on')} /></label>
      <label>{t('category')}<select value={d.category} onChange={set('category')}>{CATS.map((c) => <option key={c} value={c}>{t(c)}</option>)}</select></label>
      <label>{t('note')}<textarea maxLength={500} dir="auto" rows={2} value={d.note} onChange={set('note')} /></label>
      {failed && <p className="notice" role="alert">{t('error')}</p>}
      <div className="actions">
        <button className="btn primary grow" disabled={busy}>{t('save')}</button>
        <button type="button" className="btn" onClick={onCancel}>{t('cancel')}</button>
      </div>
    </form>
  )
}
