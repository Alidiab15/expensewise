export default async function handler(req, res) {
  const fail = (status, error) => res.status(status).json({ error })
  if (req.method !== 'POST') return fail(405, 'method')

  const { GEMINI_API_KEY, VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: anon } = process.env
  if (!GEMINI_API_KEY || !url || !anon) return fail(500, 'not_configured')

  const auth = req.headers.authorization || ''
  if (!auth.startsWith('Bearer ')) return fail(401, 'auth')

  const { mode, message, history = [], context = {}, lang = 'ar' } = req.body || {}
  if (!['chat', 'insights'].includes(mode)) return fail(400, 'mode')

  const quota = await fetch(`${url}/rest/v1/rpc/consume_ai_chat`, {
    method: 'POST',
    headers: { apikey: anon, Authorization: auth, 'Content-Type': 'application/json' },
    body: '{}',
  })
  if (!quota.ok) {
    const text = await quota.text()
    return text.includes('chat_limit') ? fail(429, 'limit') : fail(401, 'auth')
  }

  const langLabel = lang === 'he' ? 'Hebrew' : lang === 'en' ? 'English' : 'Arabic'
  const systemInstruction =
    mode === 'insights'
      ? `You are ExpenseWise AI financial advisor. Respond strictly in ${langLabel}.
Analyze the user's monthly spending, budget, and work shift income provided in JSON.
Return ONLY a JSON object: {"tips":[{"icon":"emoji","title":"short title","detail":"actionable 1-2 sentence tip with exact ILS numbers"}]}.
Provide 3 practical, concrete tips. Do not use markdown.`
      : `You are ExpenseWise AI, a helpful personal finance and salary assistant inside an expense & shift tracking app.
Respond in ${langLabel}. Currency is Israeli Shekel (₪ / ILS).
You have access to the user's real financial summary (expenses, categories, monthly budget, and work shifts earnings).
Be concise, accurate with math calculations, and practical. Never invent expenses not in the context.`

  const contents =
    mode === 'insights'
      ? [{ role: 'user', parts: [{ text: `Financial data: ${JSON.stringify(context)}` }] }]
      : [
          {
            role: 'user',
            parts: [{ text: `Current user financial context (JSON): ${JSON.stringify(context)}` }],
          },
          {
            role: 'model',
            parts: [{ text: 'Understood. I will use these exact figures to answer and calculate.' }],
          },
          ...history.slice(-8).map((m) => ({
            role: m.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: String(m.text || '').slice(0, 1500) }],
          })),
          { role: 'user', parts: [{ text: String(message || '').slice(0, 1500) }] },
        ]

  const models = [process.env.GEMINI_MODEL || 'gemini-3.6-flash', 'gemini-3.5-flash-lite']
  let busy = false

  for (const model of models) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'x-goog-api-key': GEMINI_API_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemInstruction }] },
          contents,
          generationConfig: mode === 'insights' ? { responseMimeType: 'application/json' } : { temperature: 0.4 },
        }),
        signal: AbortSignal.timeout(25000),
      })
      if (!r.ok) {
        busy ||= r.status === 429
        continue
      }
      const text = (await r.json()).candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || ''
      if (mode === 'insights') {
        const parsed = JSON.parse(text)
        return res.status(200).json({ tips: Array.isArray(parsed.tips) ? parsed.tips.slice(0, 3) : [] })
      }
      return res.status(200).json({ reply: text.trim() })
    } catch (e) {
      console.error(model, e)
    }
  }
  return busy ? fail(429, 'busy') : fail(502, 'ai')
}

export const config = { maxDuration: 60 }
