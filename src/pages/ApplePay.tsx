import { useEffect, useState } from 'react'
import { useApp } from '../app-context'
import { supabase } from '../lib'

function CopyField({ value }: { value: string }) {
  const { t } = useApp()
  const [done, setDone] = useState(false)
  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      setDone(true)
      setTimeout(() => setDone(false), 2000)
    } catch { /* ignore */ }
  }
  return (
    <div className="actions">
      <input readOnly dir="ltr" value={value} onFocus={(e) => e.currentTarget.select()} />
      <button type="button" className="btn" onClick={copy}>{done ? t('copied') : t('copy')}</button>
    </div>
  )
}

export default function ApplePay() {
  const { t } = useApp()
  const [has, setHas] = useState<boolean | null>(null)
  const [token, setToken] = useState('')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const endpoint = `${location.origin}/api/apple-pay`
  const steps = ['apStep1', 'apStep2', 'apStep3', 'apStep4'] as const

  useEffect(() => {
    supabase.rpc('has_apple_pay_token').then(({ data, error }) => {
      if (error) setFailed(true)
      else setHas(data === true)
    })
  }, [])

  async function generate() {
    if (has && !confirm(t('apTokenConfirm'))) return
    setBusy(true)
    setFailed(false)
    const { data, error } = await supabase.rpc('create_apple_pay_token')
    setBusy(false)
    if (error || typeof data !== 'string') return setFailed(true)
    setToken(data)
    setHas(true)
  }

  return (
    <>
      <h1>💳 {t('applePay')}</h1>
      <p className="muted">{t('apIntro')}</p>

      <section className="card form">
        <b>{t('apToken')}</b>
        {token ? (
          <>
            <CopyField value={token} />
            <p className="notice">{t('apShowOnce')}</p>
          </>
        ) : has ? (
          <p className="muted">{t('apHasToken')}</p>
        ) : null}
        {failed && <p className="notice" role="alert">{t('error')}</p>}
        <button type="button" className={'btn' + (has ? '' : ' primary')} disabled={busy || has === null} onClick={generate}>
          {has ? t('apRegenerate') : t('apGenerate')}
        </button>
      </section>

      <section className="card form">
        <b>{t('apEndpoint')}</b>
        <CopyField value={endpoint} />
      </section>

      <section className="card form">
        <b>{t('apSteps')}</b>
        <ol style={{ margin: 0, paddingInlineStart: 20, display: 'flex', flexDirection: 'column', gap: 8 }}>
          {steps.map((k) => <li key={k}>{t(k)}</li>)}
        </ol>
        <b>{t('apFields')}</b>
        <p><b dir="ltr">token</b> ← {t('apFToken')}</p>
        <p><b dir="ltr">merchant</b> ← {t('apFMerchant')}</p>
        <p><b dir="ltr">amount</b> ← {t('apFAmount')}</p>
      </section>
    </>
  )
}
