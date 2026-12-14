import { useState, type FormEvent } from 'react'
import { useApp } from '../app-context'
import { LANGS } from '../i18n'
import { supabase } from '../lib'

export default function Settings({ email }: { email: string }) {
  const { t, lang, setLang, theme, setTheme, installEvent, clearInstall } = useApp()
  const [pw, setPw] = useState('')
  const [msg, setMsg] = useState<'saved' | 'error' | null>(null)
  const [help, setHelp] = useState(false)
  const standalone = matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

  async function changePassword(e: FormEvent) {
    e.preventDefault()
    const { error } = await supabase.auth.updateUser({ password: pw })
    setMsg(error ? 'error' : 'saved'); if (!error) setPw('')
  }
  async function install() {
    if (!installEvent) return setHelp(true)
    await installEvent.prompt(); clearInstall()
  }
  async function deleteAccount() {
    if (!confirm(t('confirmAccount'))) return
    try {
      const { data } = await supabase.auth.getSession()
      const folder = data.session!.user.id
      // remove images in batches until the folder is empty
      for (;;) {
        const list = await supabase.storage.from('receipts').list(folder, { limit: 100 })
        if (list.error) throw list.error
        if (!list.data.length) break
        const del = await supabase.storage.from('receipts').remove(list.data.map((f) => `${folder}/${f.name}`))
        if (del.error || !del.data.length) throw del.error ?? new Error('storage')
      }
      const { error } = await supabase.rpc('delete_my_account')
      if (error) throw error
      await supabase.auth.signOut({ scope: 'local' })
    } catch { setMsg('error') }
  }
  async function signOut() {
    await supabase.rpc('go_offline')
    await supabase.auth.signOut({ scope: 'local' })
  }
  return (
    <>
      <h1>{t('settings')}</h1>
      <section className="card form">
        <p dir="ltr" className="muted">{email}</p>
        <b>{t('language')}</b>
        <div className="actions">{LANGS.map(([v, n]) => <button key={v} className={'btn grow' + (lang === v ? ' primary' : '')} onClick={() => setLang(v)}>{n}</button>)}</div>
        <b>{t('appearance')}</b>
        <div className="actions">{(['light', 'dark'] as const).map((m) => <button key={m} className={'btn grow' + (theme === m ? ' primary' : '')} onClick={() => setTheme(m)}>{t(m)}</button>)}</div>
        {!standalone && <button className="btn" onClick={install}>📲 {t('install')}</button>}
        {help && <p className="notice">{t(ios ? 'iosInstall' : 'otherInstall')}</p>}
      </section>
      <form className="card form" onSubmit={changePassword}>
        <label>{t('newPassword')}<input type="password" dir="ltr" minLength={8} required autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></label>
        <button className="btn">{t('changePassword')}</button>
      </form>
      {msg && <p className="notice" role="alert">{t(msg)}</p>}
      <p className="notice">{t('privacy')}</p>
      <button className="btn" onClick={signOut}>{t('signOut')}</button>
      <button className="btn danger" onClick={deleteAccount}>{t('deleteAccount')}</button>
    </>
  )
}
