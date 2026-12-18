import { createClient } from '@supabase/supabase-js'
import { createHash } from 'node:crypto'

const json = (body, status = 200) => Response.json(body, { status })

function parseAmount(v) {
  let s = String(v ?? '').replace(/[^\d.,]/g, '')
  if (s.includes(',') && s.includes('.')) s = s.replace(/,/g, '')
  else s = s.replace(',', '.')
  const n = Math.round(Number(s) * 100) / 100
  return Number.isFinite(n) ? n : 0
}

function normalizeMerchant(name) {
  return String(name ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
}

export default async (request) => {
  if (request.method !== 'POST') return json({ error: 'method' }, 405)

  const { VITE_SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: key } = process.env
  if (!url || !key) return json({ error: 'not_configured' }, 500)

  let body
  try { body = await request.json() } catch { body = {} }
  const fromHeader = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '')
  const token = String(body.token || fromHeader).trim()
  if (!/^ew_[0-9a-f]{64}$/.test(token)) return json({ error: 'unauthorized' }, 401)

  const db = createClient(url, key, { auth: { persistSession: false } })
  const hash = createHash('sha256').update(token).digest('hex')
  const { data: owner, error: lookupErr } = await db
    .from('apple_pay_tokens').select('user_id').eq('token_hash', hash).maybeSingle()
  if (lookupErr) return json({ error: 'server' }, 500)
  if (!owner) return json({ error: 'unauthorized' }, 401)

  const amount = parseAmount(body.amount)
  if (!amount || amount <= 0 || amount > 1_000_000) return json({ error: 'invalid_amount' }, 400)

  const merchant = String(body.merchant || 'Apple Pay').trim().slice(0, 120) || 'Apple Pay'
  const merchantKey = normalizeMerchant(merchant)

  // فحص ذاكرة المتاجر لهذا المستخدم قبل الحفظ
  let category = 'other'
  const { data: savedRule } = await db
    .from('merchant_categories')
    .select('category')
    .eq('user_id', owner.user_id)
    .eq('merchant_key', merchantKey)
    .maybeSingle()
  if (savedRule?.category) category = savedRule.category

  const { error } = await db.from('expenses').insert({
    user_id: owner.user_id,
    merchant,
    amount,
    spent_on: new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' }),
    category,
    note: 'Apple Pay (Auto)',
  })
  if (error) return json({ error: 'server' }, 500)
  return json({ ok: true, merchant, amount, category })
}

export const config = { path: '/api/apple-pay' }
