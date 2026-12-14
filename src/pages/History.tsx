import { useState } from 'react'
import { useApp } from '../app-context'
import { CATS, downloadCsv } from '../lib'
import { Row, Status, useExpenses } from '../ui'

export default function History() {
  const { t, money } = useApp()
  const { rows, failed, reload } = useExpenses()
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  if (!rows) return <Status failed={failed} retry={reload} />
  const needle = q.trim().toLowerCase()
  const list = rows.filter((e) =>
    (!cat || e.category === cat) && (!from || e.spent_on >= from) && (!to || e.spent_on <= to) &&
    (!needle || e.merchant.toLowerCase().includes(needle) || t(e.category).toLowerCase().includes(needle)))
  return (
    <>
      <div className="between">
        <h1>{t('history')}</h1>
        <button className="btn" disabled={!list.length} onClick={() => downloadCsv(list, [t('date'), t('merchant'), t('category'), t('amount'), t('note')], t)}>⬇ {t('exportCsv')}</button>
      </div>
      <div className="card form filters">
        <input type="search" placeholder={t('search')} aria-label={t('search')} value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={cat} aria-label={t('category')} onChange={(e) => setCat(e.target.value)}><option value="">{t('all')}</option>{CATS.map((c) => <option key={c} value={c}>{t(c)}</option>)}</select>
        <label>{t('from')}<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label>{t('to')}<input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
        <button className="link" onClick={() => { setQ(''); setCat(''); setFrom(''); setTo('') }}>✕ {t('clear')}</button>
      </div>
      <div className="card list">
        <div className="between pad"><span className="muted">{t('count')}: {list.length}</span><b>{money(list.reduce((s, e) => s + Number(e.amount), 0))}</b></div>
        {list.length ? list.map((e) => <Row key={e.id} e={e} />) : <p className="muted pad">{t('empty')}</p>}
      </div>
    </>
  )
}
