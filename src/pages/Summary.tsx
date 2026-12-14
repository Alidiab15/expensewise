import { useState } from 'react'
import { useApp } from '../app-context'
import { Breakdown, Status, useExpenses } from '../ui'

export default function Summary() {
  const { t, money } = useApp()
  const { rows, failed, reload } = useExpenses()
  const [month, setMonth] = useState('')
  if (!rows) return <Status failed={failed} retry={reload} />
  const months = [...new Set(rows.map((e) => e.spent_on.slice(0, 7)))]
  const list = month ? rows.filter((e) => e.spent_on.startsWith(month)) : rows
  return (
    <>
      <h1>{t('summary')}</h1>
      <select value={month} aria-label={t('month')} onChange={(e) => setMonth(e.target.value)}>
        <option value="">{t('allTime')}</option>
        {months.map((m) => <option key={m} value={m}>{m}</option>)}
      </select>
      <section className="hero"><small>{t('total')}</small><strong>{money(list.reduce((s, e) => s + Number(e.amount), 0))}</strong><small>{t('count')}: {list.length}</small></section>
      {list.length ? <Breakdown rows={list} /> : <p className="muted">{t('empty')}</p>}
    </>
  )
}
