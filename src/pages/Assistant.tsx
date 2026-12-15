import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useApp } from '../app-context'
import { loadBudgets, loadExpenses, loadJobsAndShifts, resolveMonthBudget, supabase, today } from '../lib'

type Msg = { role: 'user' | 'assistant'; text: string }

export default function Assistant() {
  const { t, lang } = useApp()
  const [messages, setMessages] = useState<Msg[]>([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [contextData, setContextData] = useState<Record<string, unknown>>({})
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const monthKey = today().slice(0, 7)
    Promise.all([loadExpenses(), loadBudgets(), loadJobsAndShifts()])
      .then(([expenses, budgets, work]) => {
        const monthExp = expenses.filter((e) => e.spent_on.startsWith(monthKey))
        const spent = monthExp.reduce((s, e) => s + Number(e.amount), 0)
        const budget = resolveMonthBudget(budgets, monthKey)
        const monthShifts = work.shifts.filter((s) => s.shift_date.startsWith(monthKey))
        const income = monthShifts.reduce((s, x) => s + Number(x.earned), 0)
        const byCat: Record<string, number> = {}
        for (const e of monthExp) byCat[e.category] = (byCat[e.category] || 0) + Number(e.amount)

        setContextData({
          currentMonth: monthKey,
          monthSpentILS: spent,
          monthBudgetILS: budget,
          budgetRemainingILS: budget !== null ? budget - spent : null,
          monthShiftIncomeILS: income,
          monthShiftHours: monthShifts.reduce((s, x) => s + Number(x.hours), 0),
          spendingByCategoryILS: byCat,
          recentExpenses: monthExp.slice(0, 10).map((e) => ({ merchant: e.merchant, amount: e.amount, date: e.spent_on, category: e.category })),
        })
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, busy])

  async function ask(question: string) {
    const q = question.trim()
    if (!q || busy) return
    const nextMsgs: Msg[] = [...messages, { role: 'user', text: q }]
    setMessages(nextMsgs)
    setInput('')
    setBusy(true)
    try {
      const { data } = await supabase.auth.getSession()
      const res = await fetch('/api/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token}` },
        body: JSON.stringify({ mode: 'chat', message: q, history: messages, context: contextData, lang }),
      })
      const r = await res.json()
      if (!res.ok) {
        setMessages([...nextMsgs, { role: 'assistant', text: t(r.error === 'limit' ? 'e_limit' : 'e_ai') }])
      } else {
        setMessages([...nextMsgs, { role: 'assistant', text: r.reply }])
      }
    } catch {
      setMessages([...nextMsgs, { role: 'assistant', text: t(navigator.onLine ? 'e_ai' : 'offline') }])
    }
    setBusy(false)
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    ask(input)
  }

  return (
    <>
      <h1>🤖 {t('assistant')}</h1>

      <div className="card chat-box">
        <div className="bubble ai">{t('aiWelcome')}</div>

        {messages.length === 0 && (
          <div className="quick-prompts">
            {(['q1', 'q2', 'q3'] as const).map((qk) => (
              <button key={qk} type="button" className="chip" onClick={() => ask(t(qk))}>
                {t(qk)}
              </button>
            ))}
          </div>
        )}

        {messages.map((m, i) => (
          <div key={i} className={`bubble ${m.role === 'user' ? 'me' : 'ai'}`}>
            {m.text}
          </div>
        ))}

        {busy && <div className="bubble ai pulse">…</div>}
        <div ref={bottomRef} />
      </div>

      <form className="actions" onSubmit={onSubmit}>
        <input
          type="text"
          dir="auto"
          placeholder={t('askAiPlaceholder')}
          value={input}
          onChange={(e) => setInput(e.target.value)}
        />
        <button className="btn primary" disabled={busy || !input.trim()}>{t('send')}</button>
      </form>
    </>
  )
}
