import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useApp } from '../app-context'
import { loadBudgets, loadExpenses, loadJobsAndShifts, resolveMonthBudget, supabase, today } from '../lib'

type Msg = { role: 'user' | 'assistant'; text: string }

function CleanText({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g)
  return (
    <>
      {parts.map((part, idx) => {
        if (part.startsWith('**') && part.endsWith('**')) {
          return <strong key={idx}>{part.slice(2, -2)}</strong>
        }
        return <span key={idx}>{part.replace(/\*/g, '')}</span>
      })}
    </>
  )
}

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
    const historySnapshot = messages
    setMessages([...historySnapshot, { role: 'user', text: q }, { role: 'assistant', text: '' }])
    setInput('')
    setBusy(true)

    try {
      const { data } = await supabase.auth.getSession()
      const res = await fetch('/api/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token}` },
        body: JSON.stringify({ mode: 'chat', message: q, history: historySnapshot, context: contextData, lang }),
      })

      if (!res.ok || !res.body) {
        let errCode = 'e_ai'
        try {
          const r = await res.json()
          if (r.error === 'limit') errCode = 'e_limit'
        } catch { /* ignore */ }
        setMessages([...historySnapshot, { role: 'user', text: q }, { role: 'assistant', text: t(errCode as any) }])
        setBusy(false)
        return
      }

      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let accumulated = ''

      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        accumulated += decoder.decode(value, { stream: true })
        setMessages([...historySnapshot, { role: 'user', text: q }, { role: 'assistant', text: accumulated }])
      }
    } catch {
      setMessages([...historySnapshot, { role: 'user', text: q }, { role: 'assistant', text: t(navigator.onLine ? 'e_ai' : 'offline') }])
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
            {m.text ? <CleanText text={m.text} /> : <span className="pulse">…</span>}
          </div>
        ))}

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
