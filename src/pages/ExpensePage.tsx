import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useApp } from '../app-context'
import { supabase, type Expense } from '../lib'
import { ExpenseForm, type Draft } from '../ExpenseForm'
import { Status } from '../ui'

function normalizeMerchant(name: string) {
  return name.trim().toLowerCase().replace(/\s+/g, ' ')
}

export default function ExpensePage() {
  const { id } = useParams()
  const { t } = useApp()
  const nav = useNavigate()
  const [e, setE] = useState<Expense | null>(null)
  const [failed, setFailed] = useState(false)
  const [img, setImg] = useState('')
  const load = () => {
    setFailed(false)
    supabase.from('expenses').select('*').eq('id', id!).single().then(({ data, error }) => (error ? setFailed(true) : setE(data as Expense)))
  }
  useEffect(load, [id])
  if (!e) return <Status failed={failed} retry={load} />
  async function save(d: Draft) {
    const { error } = await supabase.from('expenses').update({ ...d, amount: Number(d.amount), note: d.note || null }).eq('id', e!.id)
    if (error) throw error

    // حفظ قاعدة المتجر في ذاكرة المستخدم لاستخدامها مستقبلاً
    const merchantKey = normalizeMerchant(d.merchant)
    if (merchantKey && d.category) {
      const { data: { user } } = await supabase.auth.getUser()
      if (user) {
        await supabase.from('merchant_categories').upsert({
          user_id: user.id,
          merchant_key: merchantKey,
          category: d.category,
          updated_at: new Date().toISOString(),
        })
      }
    }

    nav('/history')
  }
  async function remove() {
    if (!confirm(t('confirmDel'))) return
    const { error } = await supabase.from('expenses').delete().eq('id', e!.id)
    if (error) return alert(t('error'))
    if (e!.receipt_path) await supabase.storage.from('receipts').remove([e!.receipt_path])
    nav('/history')
  }
  async function show() {
    const { data, error } = await supabase.storage.from('receipts').createSignedUrl(e!.receipt_path!, 300)
    if (error) return alert(t('error'))
    setImg(data.signedUrl)
  }
  return (
    <>
      <h1>{t('edit')}</h1>
      {e.receipt_path && (img ? <img className="receipt" src={img} alt="" /> : <button className="btn" onClick={show}>🧾 {t('viewReceipt')}</button>)}
      <ExpenseForm initial={{ merchant: e.merchant, amount: String(e.amount), spent_on: e.spent_on, category: e.category, note: e.note ?? '' }} onSave={save} onCancel={() => nav(-1)} />
      <button className="btn danger" onClick={remove}>🗑 {t('del')}</button>
    </>
  )
}
