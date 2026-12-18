import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useApp } from '../app-context'
import { loadBudgets, loadJobsAndShifts, resolveMonthBudget, saveMonthBudget, supabase, today, type MonthlyBudget, type Shift } from '../lib'
import { Breakdown, Row, Status, useExpenses } from '../ui'

type Tip = { icon: string; title: string; detail: string }

export default function Dashboard() {
  const { t, money, lang } = useApp()
  const { rows, failed, reload } = useExpenses()
  const [budgets, setBudgets] = useState<MonthlyBudget[] | null>(null)
  const [shifts, setShifts] = useState<Shift[]>([])
  const [editingBudget, setEditingBudget] = useState(false)
  const [budgetInput, setBudgetInput] = useState('')
  const [savingBudget, setSavingBudget] = useState(false)
  const [tips, setTips] = useState<Tip[] | null>(null)
  const [loadingTips, setLoadingTips] = useState(false)

  const monthKey = today().slice(0, 7)

  const reloadExtras = () => {
    loadBudgets().then(setBudgets).catch(() => setBudgets([]))
    loadJobsAndShifts().then((d) => setShifts(d.shifts)).catch(() => setShifts([]))
  }

  useEffect(reloadExtras, [])

  const monthExpenses = rows ? rows.filter((e) => e.spent_on.startsWith(monthKey)) : []
  const spent = monthExpenses.reduce((s, e) => s + Number(e.amount), 0)
  const activeBudget = budgets ? resolveMonthBudget(budgets, monthKey) : null
  const monthShifts = shifts.filter((s) => s.shift_date.startsWith(monthKey))
  const income = monthShifts.reduce((s, x) => s + Number(x.earned), 0)

  async function fetchTips(force = false) {
    if (!rows || budgets === null) return
    const cacheKey = `ai_tips_${lang}_${monthKey}`
    if (!force) {
      try {
        const cached = localStorage.getItem(cacheKey)
        if (cached) {
          setTips(JSON.parse(cached))
          return
        }
      } catch { /* ignore */ }
    }
    setLoadingTips(true)
    try {
      const { data } = await supabase.auth.getSession()
      const byCat: Record<string, number> = {}
      for (const e of monthExpenses) byCat[e.category] = (byCat[e.category] || 0) + Number(e.amount)
      const res = await fetch('/api/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token}` },
        body: JSON.stringify({
          mode: 'insights',
          lang,
          context: { month: monthKey, spent, budget: activeBudget, shiftIncome: income, categories: byCat, count: monthExpenses.length },
        }),
      })
      const r = await res.json()
      if (res.ok && Array.isArray(r.tips)) {
        setTips(r.tips)
        try { localStorage.setItem(cacheKey, JSON.stringify(r.tips)) } catch { /* ignore */ }
      }
    } catch { /* ignore */ }
    setLoadingTips(false)
  }

  useEffect(() => {
    if (rows && budgets !== null && tips === null && !loadingTips) fetchTips(false)
  }, [rows, budgets])

  if (!rows) return <Status failed={failed} retry={reload} />

  async function handleSaveBudget(e: FormEvent) {
    e.preventDefault()
    const normalized = budgetInput.trim().replace(',', '.')
    const val = Number(normalized)
    if (!normalized || !Number.isFinite(val) || val < 0) return
    const rounded = Math.round(val * 100) / 100
    setSavingBudget(true)
    try {
      await saveMonthBudget(monthKey, rounded)
      const updated = await loadBudgets()
      setBudgets(updated)
      setEditingBudget(false)
    } catch (err: any) { alert(`${t('error')}: ${err?.message || ''}`) }
    setSavingBudget(false)
  }

  const pct = activeBudget && activeBudget > 0 ? Math.min(100, (spent / activeBudget) * 100) : 0
  const over = activeBudget !== null && spent > activeBudget
  const barColor = over ? '#f43f5e' : pct >= 80 ? '#f59e0b' : '#10b981'

  return (
    <>
      <h1>{t('dashboard')}</h1>

      <section className="hero">
        <small>{t('thisMonth')} ({monthKey})</small>
        <strong>{money(spent)}</strong>
        <small>{t('count')}: {monthExpenses.length}</small>
        <div className="actions">
          <Link to="/scan" className="btn">📷 {t('scan')}</Link>
          <Link to="/assistant" className="btn">🤖 {t('assistant')}</Link>
        </div>
      </section>

      {/* Monthly Budget Card */}
      <section className="card form">
        <div className="between">
          <b>🎯 {t('monthlyBudget')} ({monthKey})</b>
          <button
            type="button"
            className="btn small-btn"
            onClick={() => {
              setBudgetInput(activeBudget !== null ? String(activeBudget) : '')
              setEditingBudget(!editingBudget)
            }}
          >
            ✏️ {t('editBudget')}
          </button>
        </div>

        {editingBudget ? (
          <form className="actions" onSubmit={handleSaveBudget}>
            <input
              type="text"
              inputMode="decimal"
              required
              placeholder="5000.00"
              value={budgetInput}
              onChange={(e) => setBudgetInput(e.target.value)}
            />
            <button className="btn primary" disabled={savingBudget}>{t('save')}</button>
          </form>
        ) : activeBudget !== null ? (
          <>
            <div className="between">
              <span className="muted">{money(spent)} / <b>{money(activeBudget)}</b></span>
              <b style={{ color: over ? '#f43f5e' : 'var(--accent)' }}>
                {over ? `${t('overBudget')} ${money(spent - activeBudget)}` : `${t('remaining')}: ${money(activeBudget - spent)}`}
              </b>
            </div>
            <div className="bar" style={{ height: 10 }}>
              <i style={{ width: `${pct}%`, background: barColor }} />
            </div>
          </>
        ) : (
          <p className="muted">{t('No budget set')}</p>
        )}
      </section>

      {/* AI Insights Card */}
      <section className="card form">
        <div className="between">
          <b>✨ {t('AI Insights')}</b>
          <button type="button" className="btn small-btn" disabled={loadingTips} onClick={() => fetchTips(true)}>
            {loadingTips ? '...' : '🔄'}
          </button>
        </div>
        {tips && tips.length > 0 ? (
          <div className="list">
            {tips.map((tip, i) => (
              <div key={i} className="row">
                <span className="ico">{tip.icon}</span>
                <div>
                  <b>{tip.title}</b>
                  <small className="muted">{tip.detail}</small>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="muted">{loadingTips ? '...' : t('No data yet')}</p>
        )}
      </section>

      <section className="card">
        <h2>{t('Breakdown')}</h2>
        <Breakdown rows={monthExpenses} />
      </section>

      <section className="card">
        <div className="between">
          <h2>{t('recent')}</h2>
          <Link to="/expenses">{t('See all')}</Link>
        </div>
        {monthExpenses.length ? (
          <div className="list">
            {monthExpenses.slice(0, 5).map((e) => <Row key={e.id} e={e} />)}
          </div>
        ) : (
          <p className="muted">{t('No data yet')}</p>
        )}
      </section>
    </>
  )
}
