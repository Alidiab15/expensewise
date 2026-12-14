import { useEffect, useState } from 'react'
import { useApp } from '../app-context'
import { supabase } from '../lib'
import { Status } from '../ui'

type Stats = { registered: number; confirmed: number; online: number; active_day: number; new_week: number }

export default function Admin() {
  const { t } = useApp()
  const [s, setS] = useState<Stats | null>(null)
  const [failed, setFailed] = useState(false)
  const load = () => supabase.rpc('admin_stats').then(({ data, error }) => { setFailed(!!error); if (!error) setS(data as Stats) })
  useEffect(() => { load(); const i = setInterval(load, 15000); return () => clearInterval(i) }, [])
  if (!s) return <Status failed={failed} retry={load} />
  const tiles = [['online', s.online], ['registered', s.registered], ['confirmed', s.confirmed], ['activeDay', s.active_day], ['newWeek', s.new_week]] as const
  return (
    <>
      <h1>{t('admin')}</h1>
      <div className="tiles">{tiles.map(([k, v]) => <div key={k} className={'card tile' + (k === 'online' ? ' live' : '')}><small>{k === 'online' && '🟢 '}{t(k)}</small><strong>{v}</strong></div>)}</div>
      <p className="muted small">{t('refresh')}{failed && ` · ${t('error')}`}</p>
    </>
  )
}
