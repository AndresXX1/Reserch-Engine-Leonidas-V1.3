import React, { useEffect, useState } from 'react'
import { api } from '../api'
import { INDICATORS } from './ConditionBuilder'

function fmtDateTime(iso) {
  return iso ? iso.replace('T', ' ').slice(0, 16) : '—'
}

function DiffCell({ tv, leo }) {
  if (tv == null || leo == null) {
    return <span style={{ color: '#4A5568' }}>—</span>
  }
  const diff = leo - tv
  const positive = diff >= 0
  return (
    <span style={{ color: positive ? '#F87171' : '#4ADE80', fontWeight: 700 }}>
      {positive ? '+' : ''}{diff.toFixed(4)}
    </span>
  )
}

export default function CalibrationPanel({ assets }) {
  const [checks, setChecks] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [saving, setSaving] = useState(false)
  const [preview, setPreview] = useState(null)

  const [form, setForm] = useState({
    asset_id: '',
    timeframe: 'H1',
    indicator: 'rsi_14_wilder',
    timestamp: '',
    tradingview_value: '',
    notes: '',
  })

  const load = () => {
    setLoading(true)
    api.listCalibration()
      .then(setChecks)
      .catch(e => setError(e.message))
      .finally(() => setLoading(false))
  }

  useEffect(() => { load() }, [])

  useEffect(() => {
    setPreview(null)
    if (!form.asset_id || !form.timeframe || !form.indicator || !form.timestamp) return
    const t = setTimeout(() => {
      api.lookupCalibrationValue({
        asset_id: form.asset_id, timeframe: form.timeframe,
        indicator: form.indicator, timestamp: form.timestamp.replace('T', ' ') + ':00',
      }).then(r => setPreview(r.leonidas_value)).catch(() => setPreview(null))
    }, 300)
    return () => clearTimeout(t)
  }, [form.asset_id, form.timeframe, form.indicator, form.timestamp])

  async function handleSubmit(e) {
    e.preventDefault()
    if (!form.asset_id || !form.timestamp) return
    setSaving(true)
    setError(null)
    try {
      await api.createCalibration({
        asset_id: Number(form.asset_id),
        timeframe: form.timeframe,
        indicator: form.indicator,
        timestamp: form.timestamp.replace('T', ' ') + ':00',
        tradingview_value: form.tradingview_value === '' ? null : Number(form.tradingview_value),
        notes: form.notes || null,
      })
      setForm(f => ({ ...f, timestamp: '', tradingview_value: '', notes: '' }))
      setPreview(null)
      load()
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete(id) {
    await api.deleteCalibration(id)
    load()
  }

  const withDiff = checks.filter(c => c.tradingview_value != null && c.leonidas_value != null)
  const avgAbsDiff = withDiff.length
    ? withDiff.reduce((s, c) => s + Math.abs(c.leonidas_value - c.tradingview_value), 0) / withDiff.length
    : null

  return (
    <div style={{ display: 'flex', width: '100%', height: '100%', overflow: 'hidden' }}>
      {/* Form */}
      <div style={{ width: 340, borderRight: '1px solid #2A3245', overflow: 'auto', padding: 16 }}>
        <div style={{ fontFamily: 'JetBrains Mono', fontSize: 11, fontWeight: 700,
          letterSpacing: '0.12em', textTransform: 'uppercase', color: '#C8A96E', marginBottom: 4 }}>
          Función de calibración
        </div>
        <div style={{ color: '#8892A4', fontSize: 12, marginBottom: 16, lineHeight: 1.5 }}>
          Anotá lo que ves en TradingView para una vela puntual. El valor de Leonidas
          se completa solo, recalculado desde el motor — nunca se transcribe a mano.
        </div>

        <form onSubmit={handleSubmit}>
          <FormRow label="Activo">
            <select value={form.asset_id} onChange={e => setForm(f => ({ ...f, asset_id: e.target.value }))} required>
              <option value="">Elegir…</option>
              {assets.map(a => <option key={a.id} value={a.id}>{a.symbol}</option>)}
            </select>
          </FormRow>

          <FormRow label="Timeframe">
            <select value={form.timeframe} onChange={e => setForm(f => ({ ...f, timeframe: e.target.value }))}>
              {['M1', 'M5', 'M15', 'M30', 'H1', 'H4', 'D1', 'W1'].map(tf => (
                <option key={tf} value={tf}>{tf}</option>
              ))}
            </select>
          </FormRow>

          <FormRow label="Indicador">
            <select value={form.indicator} onChange={e => setForm(f => ({ ...f, indicator: e.target.value }))}>
              {INDICATORS.filter(i => !['open', 'high', 'low', 'close', 'volume'].includes(i.value)).map(i => (
                <option key={i.value} value={i.value}>{i.label}</option>
              ))}
            </select>
          </FormRow>

          <FormRow label="Fecha y hora de la vela">
            <input type="datetime-local" value={form.timestamp}
              onChange={e => setForm(f => ({ ...f, timestamp: e.target.value }))} required />
          </FormRow>

          {preview != null && (
            <div style={{
              fontFamily: 'JetBrains Mono', fontSize: 12, color: '#60A5FA',
              background: '#0D0F14', border: '1px solid #2A3245', borderRadius: 4,
              padding: '6px 10px', marginBottom: 12,
            }}>
              Leonidas calcula: <b>{preview}</b>
            </div>
          )}

          <FormRow label="Valor visto en TradingView">
            <input type="number" step="any" placeholder="ej: 29.82"
              value={form.tradingview_value}
              onChange={e => setForm(f => ({ ...f, tradingview_value: e.target.value }))} />
          </FormRow>

          <FormRow label="Notas (opcional)">
            <textarea rows={2} value={form.notes}
              onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
              style={{ width: '100%', resize: 'vertical' }} />
          </FormRow>

          <button className="btn-primary" type="submit" disabled={saving} style={{ width: '100%', marginTop: 4 }}>
            {saving ? 'Guardando…' : '+ Agregar punto de calibración'}
          </button>
          {error && <div style={{ color: '#F87171', fontSize: 12, marginTop: 8 }}>{error}</div>}
        </form>
      </div>

      {/* Tabla */}
      <div style={{ flex: 1, overflow: 'auto', padding: 24 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <div style={{ fontFamily: 'JetBrains Mono', fontSize: 16, fontWeight: 700, color: '#E2E8F0' }}>
            Puntos de calibración ({checks.length})
          </div>
          {avgAbsDiff != null && (
            <div style={{
              fontFamily: 'JetBrains Mono', fontSize: 12, padding: '5px 12px', borderRadius: 4,
              background: avgAbsDiff < 1 ? '#0a1a0a' : '#1a0a0a',
              border: `1px solid ${avgAbsDiff < 1 ? '#1a4a1a' : '#4a1a1a'}`,
              color: avgAbsDiff < 1 ? '#4ADE80' : '#F87171',
            }}>
              Diferencia absoluta promedio: {avgAbsDiff.toFixed(4)}
            </div>
          )}
        </div>

        {loading ? (
          <div style={{ color: '#4A5568', fontFamily: 'JetBrains Mono' }}>Cargando…</div>
        ) : checks.length === 0 ? (
          <div style={{ color: '#4A5568', fontFamily: 'JetBrains Mono', fontSize: 13 }}>
            Sin puntos cargados todavía. Elegí 10–20 fechas concretas y andá completando la tabla
            mientras mirás el gráfico en TradingView y en Leonidas al mismo tiempo.
          </div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontFamily: 'JetBrains Mono', fontSize: 12.5 }}>
            <thead>
              <tr style={{ borderBottom: '1px solid #2A3245' }}>
                <th style={th}>Fecha</th>
                <th style={th}>Indicador</th>
                <th style={th}>TradingView</th>
                <th style={th}>Leonidas</th>
                <th style={th}>Diferencia</th>
                <th style={th}>Notas</th>
                <th style={th}></th>
              </tr>
            </thead>
            <tbody>
              {checks.map(c => (
                <tr key={c.id} style={{ borderBottom: '1px solid #1E2535' }}>
                  <td style={td}>{fmtDateTime(c.timestamp)}</td>
                  <td style={{ ...td, color: '#60A5FA' }}>{c.indicator}</td>
                  <td style={td}>{c.tradingview_value ?? '—'}</td>
                  <td style={td}>{c.leonidas_value ?? <span style={{ color: '#F87171' }}>sin dato</span>}</td>
                  <td style={td}><DiffCell tv={c.tradingview_value} leo={c.leonidas_value} /></td>
                  <td style={{ ...td, color: '#8892A4', maxWidth: 200 }}>{c.notes}</td>
                  <td style={td}>
                    <button className="btn-danger" style={{ fontSize: 10, padding: '3px 8px' }}
                      onClick={() => handleDelete(c.id)}>✕</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}

function FormRow({ label, children }) {
  return (
    <div style={{ marginBottom: 12 }}>
      <label style={{ display: 'block', fontSize: 11, color: '#8892A4', marginBottom: 4,
        textTransform: 'uppercase', letterSpacing: '0.05em' }}>
        {label}
      </label>
      {children}
    </div>
  )
}

const th = {
  textAlign: 'left', padding: '8px 12px', fontWeight: 600, fontSize: 10.5,
  textTransform: 'uppercase', letterSpacing: '0.08em', color: '#8892A4',
}
const td = { padding: '8px 12px', verticalAlign: 'middle' }
