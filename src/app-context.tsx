import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { translate, locale, type Key, type Lang } from './i18n'

type Ctx = {
  lang: Lang; setLang: (l: Lang) => void; t: (k: Key) => string
  theme: 'dark' | 'light'; setTheme: (t: 'dark' | 'light') => void
  money: (n: number) => string; day: (d: string) => string
  installEvent: any; clearInstall: () => void
}
const C = createContext<Ctx>(null!)
export const useApp = () => useContext(C)

const read = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
const write = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* private mode */ } }

export function AppProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>(() => (read('lang') as Lang) || (['he','iw'].includes(navigator.language.slice(0,2)) ? 'he' : navigator.language.startsWith('en') ? 'en' : 'ar'))
  const [theme, setTheme] = useState<'dark' | 'light'>(() => (read('theme') as 'light') || 'dark')
  const [installEvent, setInstall] = useState<any>(null)
  useEffect(() => { document.documentElement.lang = lang; document.documentElement.dir = lang === 'en' ? 'ltr' : 'rtl'; write('lang', lang) }, [lang])
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', theme === 'dark' ? '#07130f' : '#f4f8f6')
    write('theme', theme)
  }, [theme])
  useEffect(() => {
    const h = (e: Event) => { e.preventDefault(); setInstall(e) }
    window.addEventListener('beforeinstallprompt', h)
    return () => window.removeEventListener('beforeinstallprompt', h)
  }, [])
  const money = (n: number) => new Intl.NumberFormat(locale(lang), { style: 'currency', currency: 'ILS' }).format(n)
  const day = (d: string) => new Intl.DateTimeFormat(locale(lang), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(d))
  return <C.Provider value={{ lang, setLang, t: (k) => translate(lang, k), theme, setTheme, money, day, installEvent, clearInstall: () => setInstall(null) }}>{children}</C.Provider>
}
