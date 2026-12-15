export default async (request) => {
  if (request.method !== 'POST') return Response.json({ error: 'method' }, { status: 405 })

  const { GEMINI_API_KEY, VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: anon } = process.env
  if (!GEMINI_API_KEY || !url || !anon) return Response.json({ error: 'not_configured' }, { status: 500 })

  const auth = request.headers.get('authorization') || ''
  if (!auth.startsWith('Bearer ')) return Response.json({ error: 'auth' }, { status: 401 })

  let body
  try { body = await request.json() } catch { body = {} }
  const { mode, message, history = [], context = {}, lang = 'ar' } = body

  const quota = await fetch(`${url}/rest/v1/rpc/consume_ai_chat`, {
    method: 'POST',
    headers: { apikey: anon, Authorization: auth, 'Content-Type': 'application/json' },
    body: '{}',
  })
  if (!quota.ok) {
    const text = await quota.text()
    return Response.json({ error: text.includes('chat_limit') ? 'limit' : 'auth' }, { status: text.includes('chat_limit') ? 429 : 401 })
  }

  const langLabel = lang === 'he' ? 'Hebrew' : lang === 'en' ? 'English' : 'Arabic'
  const systemInstruction =
    mode === 'insights'
      ? `You are ExpenseWise AI financial advisor. Respond strictly in ${langLabel}.
Analyze the user's monthly spending, budget, and work shift income provided in JSON.
Return ONLY a JSON object: {"tips":[{"icon":"emoji","title":"short title","detail":"actionable 1-2 sentence tip with exact ILS numbers"}]}.
Provide 3 practical, concrete tips. Do NOT use asterisks (*) or markdown.`
      : `You are ExpenseWise AI, a fast personal finance and salary assistant inside an expense & shift tracking app.
Respond strictly in ${langLabel}. Currency is Israeli Shekel (₪).
CRITICAL FORMATTING RULES:
- NEVER use asterisks (* or **), hashtags (#), or markdown syntax.
- Use clean plain text with short paragraphs, line breaks, and simple dashes (-) or emojis for lists.
- Be concise, direct, and accurate with calculations using the user's real financial context.`

  const contents =
    mode === 'insights'
      ? [{ role: 'user', parts: [{ text: `Financial data: ${JSON.stringify(context)}` }] }]
      : [
          { role: 'user', parts: [{ text: `User financial data (JSON): ${JSON.stringify(context)}` }] },
          { role: 'model', parts: [{ text: 'Ready. I will answer concisely in plain text without asterisks.' }] },
          ...history.slice(-6).map((m) => ({
            role: m.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: String(m.text || '').slice(0, 1200) }],
          })),
          { role: 'user', parts: [{ text: String(message || '').slice(0, 1200) }] },
        ]

  const models = [process.env.GEMINI_FAST_MODEL || 'gemini-3.5-flash-lite', process.env.GEMINI_MODEL || 'gemini-3.6-flash']

  if (mode === 'insights') {
    for (const model of models) {
      try {
        const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: 'POST',
          headers: { 'x-goog-api-key': GEMINI_API_KEY, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemInstruction }] },
            contents,
            generationConfig: { responseMimeType: 'application/json', temperature: 0.3 },
          }),
          signal: AbortSignal.timeout(15000),
        })
        if (!r.ok) continue
        const text = (await r.json()).candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || ''
        const parsed = JSON.parse(text)
        return Response.json({ tips: Array.isArray(parsed.tips) ? parsed.tips.slice(0, 3) : [] })
      } catch { /* try next */ }
    }
    return Response.json({ error: 'ai' }, { status: 502 })
  }

  for (const model of models) {
    try {
      const upstream = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse`,
        {
          method: 'POST',
          headers: { 'x-goog-api-key': GEMINI_API_KEY, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemInstruction }] },
            contents,
            generationConfig: { temperature: 0.4 },
          }),
          signal: AbortSignal.timeout(20000),
        }
      )
      if (!upstream.ok || !upstream.body) continue

      const encoder = new TextEncoder()
      const decoder = new TextDecoder()
      const stream = new ReadableStream({
        async start(controller) {
          const reader = upstream.body.getReader()
          let buffer = ''
          try {
            while (true) {
              const { done, value } = await reader.read()
              if (done) break
              buffer += decoder.decode(value, { stream: true })
              const lines = buffer.split('\n')
              buffer = lines.pop() || ''
              for (const line of lines) {
                if (!line.startsWith('data: ')) continue
                const payload = line.slice(6).trim()
                if (!payload || payload === '[DONE]') continue
                try {
                  const json = JSON.parse(payload)
                  const chunk = json.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || ''
                  if (chunk) controller.enqueue(encoder.encode(chunk))
                } catch { /* ignore partial */ }
              }
            }
          } finally {
            controller.close()
          }
        },
      })

      return new Response(stream, {
        headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-cache' },
      })
    } catch { /* try next */ }
  }

  return Response.json({ error: 'ai' }, { status: 502 })
}

export const config = { path: '/api/ai' }
