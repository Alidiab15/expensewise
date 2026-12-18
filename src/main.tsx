import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Navigate, NavLink, Route, Routes } from 'react-router-dom'
import type { Session } from '@supabase/supabase-js'
import { AppProvider, useApp } from './app-context'
import { configured, supabase } from './lib'
import { LangSwitch } from './ui'
import Auth from './pages/Auth'
import Dashboard from './pages/Dashboard'
import Scan from './pages/Scan'
import History from './pages/History'
import ExpensePage from './pages/ExpensePage'
import ApplePay from './pages/ApplePay'
import Settings from './pages/Settings'
import Admin from './pages/Admin'
import Work from './pages/Work'
import Assistant from './pages/Assistant'
import './styles.css'

function usePresence(userId?: string) {
  useEffect(() => {
    if (!userId) return
    const beat = () => { if (document.visibilityState === 'visible') supabase.rpc('heartbeat').then(() => {}) }
    beat()
    const i = setInterval(beat, 60_000)
    document.addEventListener('visibilitychange', beat)
    return () => { clearInterval(i); document.removeEventListener('visibilitychange', beat) }
  }, [userId])
}

function Recovery({ done }: { done: () => void }) {
  const { t } = useApp()
  const [pw, setPw] = useState('')
  const [failed, setFailed] = useState(false)
  return (
    <main className="auth">
      <form className="card form" onSubmit={async (e) => { e.preventDefault(); const { error } = await supabase.auth.updateUser({ password: pw }); if (error) setFailed(true); else done() }}>
        <label>{t('newPassword')}<input type="password" dir="ltr" required minLength={8} autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></label>
        {failed && <p className="notice">{t('error')}</p>}
        <button className="btn primary">{t('save')}</button>
      </form>
    </main>
  )
}

function App() {
  const { t } = useApp()
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  const [recovery, setRecovery] = useState(false)
  const [admin, setAdmin] = useState<boolean | null>(null)
  const [online, setOnline] = useState(navigator.onLine)
  const userId = session?.user.id
  usePresence(userId)
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((event, s) => { if (event === 'PASSWORD_RECOVERY') setRecovery(true); setSession(s) })
    const net = () => setOnline(navigator.onLine)
    addEventListener('online', net); addEventListener('offline', net)
    return () => { data.subscription.unsubscribe(); removeEventListener('online', net); removeEventListener('offline', net) }
  }, [])
  useEffect(() => {
    setAdmin(null)
    if (userId) supabase.rpc('is_admin').then(({ data }) => setAdmin(data === true))
  }, [userId])

  if (!configured) return <main className="auth"><p className="card pad">Missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY. See README.</p></main>
  if (session === undefined) return <main className="auth"><p>{t('loading')}</p></main>
  if (!session) return <Auth />
  if (recovery) return <Recovery done={() => setRecovery(false)} />

  const links = [
    ['/', '🏠', 'dashboard'],
    ['/history', '🧾', 'history'],
    ['/scan', '📷', 'scan'],
    ['/work', '💼', 'work'],
    ['/assistant', '🤖', 'assistant'],
    ['/apple-pay', '💳', 'applePay'],
    ['/settings', '⚙️', 'settings'],
  ] as const

  return (
    <div className="shell">
      <nav>
        <div className="brand" dir="ltr"><img src="/icon-192.png" width="36" height="36" alt="" /> ExpenseWise <em>AI</em></div>
        {links.map(([to, icon, k]) => <NavLink key={to} to={to} end={to === '/'} className={k === 'scan' ? 'scan' : ''}><span>{icon}</span>{t(k)}</NavLink>)}
        {admin && <NavLink to="/admin" className="side-only"><span>🛡️</span>{t('admin')}</NavLink>}
      </nav>
      <main>
        <header>{admin && <NavLink to="/admin" className="btn mobile-only">🛡️ {t('admin')}</NavLink>}<LangSwitch /></header>
        {!online && <p className="notice" role="status">{t('offline')}</p>}
        <div className="page" key={userId}>
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/dashboard" element={<Navigate to="/" replace />} />
            <Route path="/scan" element={<Scan />} />
            <Route path="/history" element={<History />} />
            <Route path="/expense/:id" element={<ExpensePage />} />
            <Route path="/work" element={<Work />} />
            <Route path="/assistant" element={<Assistant />} />
            <Route path="/apple-pay" element={<ApplePay />} />
            <Route path="/settings" element={<Settings email={session.user.email ?? ''} />} />
            <Route path="/admin" element={admin ? <Admin /> : admin === null ? <p className="muted">{t('loading')}</p> : <Navigate to="/" replace />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </div>
      </main>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<StrictMode><AppProvider><BrowserRouter><App /></BrowserRouter></AppProvider></StrictMode>)
if ('serviceWorker' in navigator && import.meta.env.PROD) addEventListener('load', () => navigator.serviceWorker.register('/sw.js'))
