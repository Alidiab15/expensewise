import { useEffect, useState, type ChangeEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useApp } from '../app-context'
import { compress, supabase, toBase64 } from '../lib'
import { blank, ExpenseForm, type Draft } from '../ExpenseForm'
import type { Key } from '../i18n'

export default function Scan() {
  const { t } = useApp()
  const nav = useNavigate()
  const [draft, setDraft] = useState<Draft | null>(null)
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<Key | null>(null)
  const [currency, setCurrency] = useState<string | null>(null)
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo.url) }, [photo])

  async function pick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setMsg(null); setCurrency(null); setBusy(true)
    let blob: Blob
    try { blob = await compress(file) } catch { setMsg('e_image'); setBusy(false); return }
    setPhoto({ blob, url: URL.createObjectURL(blob) })
    const next = blank()
    try {
      const { data } = await supabase.auth.getSession()
      const res = await fetch('/api/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token}` },
        body: JSON.stringify({ image: await toBase64(blob) }),
      })
      const r = await res.json()
      if (!res.ok) setMsg(r.error === 'limit' ? 'e_limit' : r.error === 'busy' ? 'e_busy' : 'e_ai')
      else if (!r.is_receipt) setMsg('notReceipt')
      else {
        const foreign = r.currency && r.currency !== 'ILS'
        if (foreign) setCurrency(`${r.currency} ${r.amount ?? ''}`)
        Object.assign(next, { merchant: r.merchant, amount: foreign || !r.amount ? '' : String(r.amount), spent_on: r.date ?? next.spent_on, category: r.category })
      }
    } catch { setMsg(navigator.onLine ? 'e_ai' : 'offline') }
    setDraft(next); setBusy(false)
  }

  async function save(d: Draft) {
    let receipt_path: string | null = null
    if (photo) {
      const { data } = await supabase.auth.getSession()
      receipt_path = `${data.session!.user.id}/${crypto.randomUUID()}.jpg`
      const up = await supabase.storage.from('receipts').upload(receipt_path, photo.blob, { contentType: 'image/jpeg' })
      if (up.error) throw up.error
    }
    const { error } = await supabase.from('expenses').insert({ ...d, amount: Number(d.amount), note: d.note || null, receipt_path })
    if (error) {
      if (receipt_path) await supabase.storage.from('receipts').remove([receipt_path])
      throw error
    }
    nav('/history')
  }

  return (
    <>
      <h1>{t('scan')}</h1>
      {!draft && !busy && (
        <div className="card form">
          <label className="btn primary big">📷 {t('camera')}<input type="file" accept="image/*" capture="environment" onChange={pick} className="sr" /></label>
          <label className="btn big">🖼️ {t('gallery')}<input type="file" accept="image/*" onChange={pick} className="sr" /></label>
          <button className="btn big" onClick={() => { setPhoto(null); setDraft(blank()) }}>✍️ {t('manual')}</button>
          {msg && <p className="notice" role="alert">{t(msg)}</p>}
          <p className="muted small">{t('privacy')}</p>
        </div>
      )}
      {busy && <div className="card center">{photo && <img className="receipt" src={photo.url} alt="" />}<p className="pulse" role="status">{t('reading')}</p></div>}
      {draft && !busy && (
        <>
          <p className="muted">{t('review')}</p>
          {msg && <p className="notice" role="alert">{t(msg)}</p>}
          {currency && <p className="notice">{t('foreign')}: <b dir="ltr">{currency}</b> — {t('toIls')}</p>}
          <div className={photo ? 'split' : ''}>
            {photo && <img className="receipt" src={photo.url} alt="" />}
            <ExpenseForm initial={draft} onSave={save} onCancel={() => { setDraft(null); setPhoto(null); setMsg(null); setCurrency(null) }} />
          </div>
        </>
      )}
    </>
  )
}
