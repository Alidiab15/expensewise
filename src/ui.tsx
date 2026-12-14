import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useApp } from './app-context'
import { LANGS, type Lang } from './i18n'
import { COLORS, ICONS, loadExpenses, type Expense } from './lib'

export function LangSwitch() {
  const { lang, setLang, t } = useApp()
  return (
    <select className="lang" value={lang} aria-label={t('language')} onChange={(e) => setLang(e.target.value as Lang)}>
      {LANGS.map(([v, n]) => <option key={v} value={v}>{n}</option>)}
    </select>
  )
}

export function useExpenses() {
  const [rows, setRows] = useState<Expense[] | null>(null)
  const [failed, setFailed] = useState(false)
  const reload = useCallback(() => { setFailed(false); loadExpenses().then(setRows, () => setFailed(true)) }, [])
  useEffect(reload, [reload])
  return { rows, failed, reload }
}

export function Status({ failed, retry }: { failed: boolean; retry: () => void }) {
  const { t } = useApp()
  return failed
    ? <p className="card notice" role="alert">{t('error')} <button className="btn" onClick={retry}>↻</button></p>
    : <p className="muted">{t('loading')}</p>
}

export function Row({ e }: { e: Expense }) {
  const { t, money, day } = useApp()
  return (
    <Link to={`/expense/${e.id}`} className="row">
      <span className="ico" style={{ background: COLORS[e.category] + '26' }}>{ICONS[e.category]}</span>
      <span className="grow"><b><bdi>{e.merchant}</bdi></b><small>{t(e.category)} · {day(e.spent_on)}</small></span>
      <b>{money(Number(e.amount))}</b>
    </Link>
  )
}

export function Breakdown({ rows }: { rows: Expense[] }) {
  const { t, money } = useApp()
  const total = rows.reduce((s, e) => s + Number(e.amount), 0)
  const by = Object.entries(rows.reduce<Record<string, { sum: number; n: number }>>((m, e) => {
    m[e.category] ??= { sum: 0, n: 0 }; m[e.category].sum += Number(e.amount); m[e.category].n++; return m
  }, {})).sort((a, b) => b[1].sum - a[1].sum) as [Expense['category'], { sum: number; n: number }][]
  return (
    <div className="card">
      {by.map(([c, v]) => (
        <div key={c} className="cat">
          <div className="between"><span>{ICONS[c]} {t(c)} <small>({v.n})</small></span><b>{money(v.sum)}</b></div>
          <div className="bar"><i style={{ width: `${(v.sum / total) * 100}%`, background: COLORS[c] }} /></div>
          <small>{((v.sum / total) * 100).toFixed(1)}%</small>
        </div>
      ))}
    </div>
  )
}
