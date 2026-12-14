import { Link } from 'react-router-dom'
import { useApp } from '../app-context'
import { today } from '../lib'
import { Breakdown, Row, Status, useExpenses } from '../ui'

export default function Dashboard() {
  const { t, money } = useApp()
  const { rows, failed, reload } = useExpenses()
  if (!rows) return <Status failed={failed} retry={reload} />
  const month = rows.filter((e) => e.spent_on.startsWith(today().slice(0, 7)))
  return (
    <>
      <h1>{t('dashboard')}</h1>
      <section className="hero">
        <small>{t('thisMonth')}</small>
        <strong>{money(month.reduce((s, e) => s + Number(e.amount), 0))}</strong>
        <small>{t('count')}: {month.length}</small>
        <Link to="/scan" className="btn">📷 {t('scan')}</Link>
      </section>
      {month.length > 0 && <Breakdown rows={month} />}
      <h2>{t('recent')}</h2>
      <div className="card list">{rows.length ? rows.slice(0, 5).map((e) => <Row key={e.id} e={e} />) : <p className="muted pad">{t('empty')}</p>}</div>
    </>
  )
}
