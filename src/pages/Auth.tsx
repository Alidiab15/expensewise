import { useState, type FormEvent } from 'react'
import { useApp } from '../app-context'
import { supabase } from '../lib'
import { LangSwitch } from '../ui'

export default function Auth() {
  const { t } = useApp()
  const [mode, setMode] = useState<'signIn' | 'signUp' | 'forgot'>('signIn')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [agreed, setAgreed] = useState(false)
  const [msg, setMsg] = useState<'checkEmail' | 'badLogin' | 'error' | null>(null)
  const [busy, setBusy] = useState(false)
  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setMsg(null)
    const redirect = location.origin
    const { data, error } =
      mode === 'signIn' ? await supabase.auth.signInWithPassword({ email, password })
      : mode === 'signUp' ? await supabase.auth.signUp({ email, password, options: { emailRedirectTo: redirect } })
      : await supabase.auth.resetPasswordForEmail(email, { redirectTo: redirect })
    setBusy(false)
    if (error) setMsg(error.code === 'invalid_credentials' ? 'badLogin' : 'error')
    else if (mode !== 'signIn' && !(data as any)?.session) setMsg('checkEmail')
  }
  return (
    <main className="auth">
      <LangSwitch />
      <img src="/icon-192.png" width="72" height="72" alt="" />
      <h1 dir="ltr">ExpenseWise <em>AI</em></h1>
      <p className="muted">{t('tagline')}</p>
      <form className="card form" onSubmit={submit}>
        <label>{t('email')}<input type="email" required autoComplete="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        {mode !== 'forgot' && <label>{t('password')}<input type="password" required minLength={mode === 'signUp' ? 8 : undefined} autoComplete={mode === 'signUp' ? 'new-password' : 'current-password'} dir="ltr" value={password} onChange={(e) => setPassword(e.target.value)} /></label>}
        {mode === 'signUp' && <><p className="notice">{t('privacy')}</p><label className="check"><input type="checkbox" required checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />{t('agree')}</label></>}
        {msg && <p className="notice" role="alert">{t(msg)}</p>}
        <button className="btn primary" disabled={busy}>{t(mode === 'forgot' ? 'sendReset' : mode)}</button>
        {mode === 'signIn' && <button type="button" className="link" onClick={() => { setMode('forgot'); setMsg(null) }}>{t('forgot')}</button>}
        <button type="button" className="link" onClick={() => { setMode(mode === 'signIn' ? 'signUp' : 'signIn'); setMsg(null) }}>{t(mode === 'signIn' ? 'signUp' : mode === 'signUp' ? 'signIn' : 'back')}</button>
      </form>
    </main>
  )
}
