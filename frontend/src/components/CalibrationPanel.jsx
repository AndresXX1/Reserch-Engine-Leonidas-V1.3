import React, { useEffect, useState } from 'react'
import { api } from '../api'
import { INDICATORS } from './ConditionBuilder'

const CALIBRATABLE = INDICATORS.filter(
  i => !['open', 'high', 'low', 'close', 'volume'].includes(i.value)
)

function fmtDateTime(iso) {
  return iso ? iso.replace('T', ' ').slice(0, 16) : '—'
}

function StatusBadge({ status }) {
  const pass = status === 'pass'
  return (
    <span style={{
      fontFamily: 'JetBrains Mono', fontSize: 11, fontWeight: 700,
      padding: '3px 10px', borderRadius: 4, letterSpacing: '0.05em',
      background: pass ? '#0a1a0a' : '#1a0a0a',
      border: `1px solid ${pass ? '#1a4a1a' : '#4a1a1a'}`,
      color: pass ? '#4ADE80' : '#F87171',
    }}>
      {pass ? 'PASS' : 'FAIL'}
    </span>
  )
}

export default function CalibrationPanel({ assets }) {
  const [runs, setRuns] = useState([])
  const [loading, setLoading] = useState(true)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState(null)
  const [expanded, setExpanded] = useState({})
  const [showLegacy, setShowLegacy] = useState(false)

  const [form, setForm] = useState({
    asset_id: '',
    timeframe: 'H1',
    period_start: '',
    period_end: '',
    indicators: CALIBRATABLE.map(i => i.value),
    tolerance: 0.001,
  })

  const loadRuns = () => {
    setLoading(true)
    api.listCalibrationRuns()
      .then(setRuns)
      .catch(e => setError(e.message))
      .finally(() => setLoading(false))
  }

  useEffect(() => { loadRuns() }, [])

  // Auto-completar el rango de fechas con lo que realmente hay descargado
  // para el activo/timeframe elegido.
  useEffect(() => {
    if (!form.asset_id || !form.timeframe) return
    let cancelled = false
    api.getAssetSummary(Number(form.asset_id))
      .then(summary => {
        if (cancelled) return
        const tf = summary.by_timeframe?.find(t => t.timeframe === form.timeframe)
        if (tf) {
          setForm(f => ({ ...f, period_start: tf.from.slice(0, 10), period_end: tf.to.slice(0, 10) }))
        }
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [form.asset_id, form.timeframe])

  function toggleIndicator(value) {
    setForm(f => ({
      ...f,
      indicators: f.indicators.includes(value)
        ? f.indicators.filter(v => v !== value)
        : [...f.indicators, value],
    }))
  }

  async function handleRun(e) {
    e.preventDefault()
    if (!form.asset_id || !form.period_start || !form.period_end || form.indicators.length === 0) return
    setRunning(true)
    setError(null)
    try {
      await api.runCalibration({
        asset_id: Number(form.asset_id),
        timeframe: form.timeframe,
        period_start: form.period_start,
        period_end: form.period_end,
        indicators: form.indicators,
        tolerance: Number(form.tolerance),
      })
      loadRuns()
    } catch (err) {
      setError(err.message)
    } finally {
      setRunning(false)
    }
  }

  async function handleDelete(id) {
    await api.deleteCalibrationRun(id)
    loadRuns()
  }

  const anyFail = runs.some(r => r.status === 'fail')

  return (
    <div style={{ display: 'flex', width: '100%', height: '100%', overflow: 'hidden' }}>
      {/* Form */}
      <div style={{ width: 360, borderRight: '1px solid #2A3245', overflow: 'auto', padding: 16 }}>
        <div style={{ fontFamily: 'JetBrains Mono', fontSize: 11, fontWeight: 700,
          letterSpacing: '0.12em', textTransform: 'uppercase', color: '#C8A96E', marginBottom: 4 }}>
          Calibración automática
        </div>
        <div style={{ color: '#8892A4', fontSize: 12, marginBottom: 16, lineHeight: 1.5 }}>
          Recalcula cada indicador con una implementación de referencia independiente
          (mismo código de datos, camino de cálculo distinto) sobre las mismas velas
          que ya importaste — no depende de TradingView ni de tipeo manual. Cualquier
          diferencia acá es un bug real de implementación, cubriendo todo el período,
          no una muestra elegida a mano.
        </div>

        <form onSubmit={handleRun}>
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

          <FormRow label="Desde">
            <input type="date" value={form.period_start}
              onChange={e => setForm(f => ({ ...f, period_start: e.target.value }))} required />
          </FormRow>

          <FormRow label="Hasta">
            <input type="date" value={form.period_end}
              onChange={e => setForm(f => ({ ...f, period_end: e.target.value }))} required />
          </FormRow>
          <div style={{ fontSize: 10.5, color: '#4A5568', marginTop: -8, marginBottom: 12 }}>
            Se completa solo con el rango descargado — editalo si querés un recorte más chico.
          </div>

          <FormRow label="Tolerancia (diferencia absoluta máxima)">
            <input type="number" step="0.0001" value={form.tolerance}
              onChange={e => setForm(f => ({ ...f, tolerance: e.target.value }))} />
          </FormRow>

          <FormRow label="Indicadores a auditar">
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {CALIBRATABLE.map(i => (
                <label key={i.value} style={{
                  fontFamily: 'JetBrains Mono', fontSize: 11, display: 'flex', alignItems: 'center',
                  gap: 4, padding: '3px 8px', borderRadius: 4, cursor: 'pointer',
                  border: '1px solid #2A3245',
                  background: form.indicators.includes(i.value) ? '#1a2233' : 'transparent',
                  color: form.indicators.includes(i.value) ? '#60A5FA' : '#8892A4',
                }}>
                  <input type="checkbox" checked={form.indicators.includes(i.value)}
                    onChange={() => toggleIndicator(i.value)} style={{ margin: 0 }} />
                  {i.label}
                </label>
              ))}
            </div>
          </FormRow>

          <button className="btn-primary" type="submit" disabled={running} style={{ width: '100%', marginTop: 4 }}>
            {running ? 'Calibrando…' : '▶ Ejecutar calibración'}
          </button>
          {error && <div style={{ color: '#F87171', fontSize: 12, marginTop: 8 }}>{error}</div>}
        </form>

        <div style={{ marginTop: 24, borderTop: '1px solid #2A3245', paddingTop: 12 }}>
          <button type="button" onClick={() => setShowLegacy(s => !s)}
            style={{
              background: 'none', border: 'none', color: '#4A5568', fontFamily: 'JetBrains Mono',
              fontSize: 11, cursor: 'pointer', padding: 0, textDecoration: 'underline',
            }}>
            {showLegacy ? '▾' : '▸'} Nota visual manual (opcional, no valida el motor)
          </button>
          {showLegacy && (
            <div style={{ color: '#4A5568', fontSize: 11.5, marginTop: 8, lineHeight: 1.5 }}>
              Comparar un valor puntual contra otra plataforma (TradingView, etc.) mezcla
              dos cosas distintas: error de implementación y diferencia de fuente de datos
              (bróker/feed). Se sacó del flujo principal por eso — para chequear que el
              motor esté bien programado, usá la calibración automática de arriba, que
              corre sobre los mismos datos que ya tenés importados.
            </div>
          )}
        </div>
      </div>

      {/* Resultados */}
      <div style={{ flex: 1, overflow: 'auto', padding: 24 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <div style={{ fontFamily: 'JetBrains Mono', fontSize: 16, fontWeight: 700, color: '#E2E8F0' }}>
            Corridas de calibración ({runs.length})
          </div>
          {runs.length > 0 && (
            <div style={{
              fontFamily: 'JetBrains Mono', fontSize: 12, padding: '5px 12px', borderRadius: 4,
              background: anyFail ? '#1a0a0a' : '#0a1a0a',
              border: `1px solid ${anyFail ? '#4a1a1a' : '#1a4a1a'}`,
              color: anyFail ? '#F87171' : '#4ADE80',
            }}>
              {anyFail ? 'Hay indicadores con discrepancias' : 'Todos los indicadores calibrados coinciden'}
            </div>
          )}
        </div>

        {loading ? (
          <div style={{ color: '#4A5568', fontFamily: 'JetBrains Mono' }}>Cargando…</div>
        ) : runs.length === 0 ? (
          <div style={{ color: '#4A5568', fontFamily: 'JetBrains Mono', fontSize: 13 }}>
            Todavía no corriste ninguna calibración. Elegí un activo, un rango de fechas
            (idealmente el mismo que vas a usar en tus investigaciones) y ejecutá.
          </div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontFamily: 'JetBrains Mono', fontSize: 12.5 }}>
            <thead>
              <tr style={{ borderBottom: '1px solid #2A3245' }}>
                <th style={th}></th>
                <th style={th}>Indicador</th>
                <th style={th}>Activo</th>
                <th style={th}>TF</th>
                <th style={th}>Velas comparadas</th>
                <th style={th}>Dif. media abs.</th>
                <th style={th}>Dif. máx. abs.</th>
                <th style={th}>% dentro de tolerancia</th>
                <th style={th}>Estado</th>
                <th style={th}></th>
              </tr>
            </thead>
            <tbody>
              {runs.map(r => {
                const asset = assets.find(a => a.id === r.asset_id)
                const isOpen = !!expanded[r.id]
                return (
                  <React.Fragment key={r.id}>
                    <tr style={{ borderBottom: '1px solid #1E2535' }}>
                      <td style={td}>
                        {r.worst_cases?.length > 0 && (
                          <button onClick={() => setExpanded(e => ({ ...e, [r.id]: !isOpen }))}
                            style={{ background: 'none', border: 'none', color: '#8892A4', cursor: 'pointer' }}>
                            {isOpen ? '▾' : '▸'}
                          </button>
                        )}
                      </td>
                      <td style={{ ...td, color: '#60A5FA' }}>
                        {r.indicator}
                        {r.note && <div style={{ color: '#4A5568', fontSize: 10.5, fontWeight: 400, marginTop: 2 }}>{r.note}</div>}
                      </td>
                      <td style={td}>{asset?.symbol ?? r.asset_id}</td>
                      <td style={td}>{r.timeframe}</td>
                      <td style={td}>{r.n_points}</td>
                      <td style={td}>{r.mean_abs_diff}</td>
                      <td style={td}>{r.max_abs_diff}</td>
                      <td style={td}>{r.pct_within_tolerance}%</td>
                      <td style={td}><StatusBadge status={r.status} /></td>
                      <td style={td}>
                        <button className="btn-danger" style={{ fontSize: 10, padding: '3px 8px' }}
                          onClick={() => handleDelete(r.id)}>✕</button>
                      </td>
                    </tr>
                    {isOpen && (
                      <tr>
                        <td colSpan={10} style={{ padding: '4px 12px 12px 40px', background: '#0D0F14' }}>
                          <div style={{ color: '#8892A4', fontSize: 10.5, marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                            Peores casos (mayor diferencia)
                          </div>
                          <table style={{ fontSize: 11.5, borderCollapse: 'collapse' }}>
                            <thead>
                              <tr>
                                <th style={{ ...th, padding: '4px 10px' }}>Fecha</th>
                                <th style={{ ...th, padding: '4px 10px' }}>Leonidas</th>
                                <th style={{ ...th, padding: '4px 10px' }}>Referencia</th>
                                <th style={{ ...th, padding: '4px 10px' }}>Diferencia</th>
                              </tr>
                            </thead>
                            <tbody>
                              {r.worst_cases.map((w, i) => (
                                <tr key={i}>
                                  <td style={{ padding: '4px 10px', color: '#8892A4' }}>{fmtDateTime(w.timestamp)}</td>
                                  <td style={{ padding: '4px 10px' }}>{w.leonidas}</td>
                                  <td style={{ padding: '4px 10px' }}>{w.referencia}</td>
                                  <td style={{ padding: '4px 10px', color: '#F87171' }}>{w.diff}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                )
              })}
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
