import { createClient } from '@supabase/supabase-js'

const supabase = createClient(
  process.env.VITE_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

const auth = req.headers.authorization || ''
  const secret = process.env.APPLE_PAY_SECRET
  if (!secret || auth !== `Bearer ${secret}`) {
    return res.status(401).json({ error: 'Unauthorized' })
  }

  try {
    const { amount, merchant } = req.body || {}
    const cleanAmount = Math.round(Number(String(amount || '0').replace(/[^\d.,]/g, '').replace(',', '.')) * 100) / 100
    if (!cleanAmount || cleanAmount <= 0) {
      return res.status(400).json({ error: 'Invalid amount' })
    }

    const { error } = await supabase.from('expenses').insert({
      user_id: process.env.APPLE_PAY_USER_ID!,
      merchant: String(merchant || 'Apple Pay').trim(),
      amount: cleanAmount,
      spent_on: new Date().toLocaleDateString('en-CA'),
      category: 'other',
      note: 'Apple Pay (Auto)',
    })

    if (error) throw error
    return res.status(200).json({ ok: true, merchant, amount: cleanAmount })
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Server error' })
  }
}
