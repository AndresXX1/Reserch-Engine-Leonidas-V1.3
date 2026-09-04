import React, { useEffect, useState } from 'react'
import { api } from '../api'
import ConditionBuilder from './ConditionBuilder'

function ConsistencyBadge({ pct }) {
  if (pct == null) return <span style={{ color: '#4A5568' }}>—</span>
  const color = pct >= 66 ? '#4ADE80' : pct >= 40 ? '#D4A73B' : '#F87171'
  return (
    <span style={{
      fontFamily: 'JetBrains Mono', fontSize: 12, fontWeight: 700, color,
    }}>
      {pct}%
    </span>
  )
}

export default function RobustnessPanel({ assets }) {
  const [runs, setRuns] = useState([])
  const [loading, setLoading] = useState(true)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState(null)
  const [expanded, setExpanded] = useState({})

  const [form, setForm] = useState({
    name: '',
    asset_ids: [],
    timeframes: ['H1'],
    period_start: '2020-01-01',
    period_end: '2024-12-31',
    conditions: [{ indicator: 'rsi_14', operator: '<', value: 30, compare_to: '' }],
    horizons: [1, 5, 10, 20],
    mode: 'event',
  })

  const loadRuns = () => {
    setLoading(true)
    api.listRobustnessRuns()
      .then(setRuns)
      .catch(e => setError(e.message))
      .finally(() => setLoading(false))
  }

  useEffect(() => { loadRuns() }, [])

  const [rangeWarning, setRangeWarning] = useState(null)

  // Auto-completar el período con la INTERSECCIÓN de rangos descargados de
  // todas las combinaciones activo×timeframe elegidas — así el período
  // queda garantizado válido para todas a la vez (si eligiera el rango más
  // amplio en vez de la intersección, algunas combinaciones se quedarían
  // sin datos en parte del período).
  useEffect(() => {
    if (form.asset_ids.length === 0 || form.timeframes.length === 0) return
    let cancelled = false

    Promise.all(form.asset_ids.map(id => api.getAssetSummary(id).catch(() => null)))
      .then(summaries => {
        if (cancelled) return
        let maxFrom = null, minTo = null, matched = 0

        summaries.forEach(summary => {
          if (!summary) return
          form.timeframes.forEach(tf => {
            const entry = summary.by_timeframe?.find(t => t.timeframe === tf)
            if (!entry) return
            matched++
            const from = entry.from.slice(0, 10)
            const to = entry.to.slice(0, 10)
            if (!maxFrom || from > maxFrom) maxFrom = from
            if (!minTo || to < minTo) minTo = to
          })
        })

        if (matched === 0) return

        const expectedCombos = form.asset_ids.length * form.timeframes.length
        if (matched < expectedCombos) {
          setRangeWarning(`Ojo: ${expectedCombos - matched} combinación(es) activo/timeframe no tienen datos descargados y van a dar error al correr.`)
        } else {
          setRangeWarning(null)
        }

        if (maxFrom && minTo && maxFrom <= minTo) {
          setForm(f => ({ ...f, period_start: maxFrom, period_end: minTo }))
        } else if (maxFrom && minTo) {
          setRangeWarning('Las combinaciones elegidas no tienen ningún período en común — revisá las fechas descargadas de cada una.')
        }
      })

    return () => { cancelled = true }
  }, [form.asset_ids, form.timeframes])

  function toggleAsset(id) {
    setForm(f => ({
      ...f,
      asset_ids: f.asset_ids.includes(id)
        ? f.asset_ids.filter(a => a !== id)
        : [...f.asset_ids, id],
    }))
  }

  function toggleTimeframe(tf) {
    setForm(f => ({
      ...f,
      timeframes: f.timeframes.includes(tf)
        ? f.timeframes.filter(t => t !== tf)
        : [...f.timeframes, tf],
    }))
  }

  function toggleHorizon(h) {
    setForm(f => ({
      ...f,
      horizons: f.horizons.includes(h) ? f.horizons.filter(x => x !== h) : [...f.horizons, h].sort((a, b) => a - b),
    }))
  }

  async function handleRun(e) {
    e.preventDefault()
    if (!form.name || form.asset_ids.length === 0 || form.timeframes.length === 0 || form.horizons.length === 0) return
    setRunning(true)
    setError(null)
    try {
      await api.runRobustness(form)
      loadRuns()
    } catch (err) {
      setError(err.message)
    } finally {
      setRunning(false)
    }
  }

  async function handleDelete(id) {
    await api.deleteRobustnessRun(id)
    loadRuns()
  }

  return (
    <div style={{ display: 'flex', width: '100%', height: '100%', overflow: 'hidden' }}>
      {/* Form */}
      <div style={{ width: 380, borderRight: '1px solid #2A3245', overflow: 'auto', padding: 16 }}>
        <div style={{ fontFamily: 'JetBrains Mono', fontSize: 11, fontWeight: 700,
          letterSpacing: '0.12em', textTransform: 'uppercase', color: '#C8A96E', marginBottom: 4 }}>
          Robustez multi-activo / multi-timeframe
        </div>
        <div style={{ color: '#8892A4', fontSize: 12, marginBottom: 16, lineHeight: 1.5 }}>
          Corre la misma condición en varios activos y/o timeframes en el mismo período.
          Un resultado que se repite en la mayoría es mucho más creíble que uno que aparece
          en un solo mercado — eso puede ser ruido o casualidad de ese recorte de datos.
        </div>

        <form onSubmit={handleRun}>
          <div style={{ marginBottom: 12 }}>
            <label style={label}>Nombre</label>
            <input type="text" value={form.name} placeholder="Ej: EMA20>EMA200 — robustez multi-par"
              onChange={e => setForm(f => ({ ...f, name: e.target.value }))} style={{ width: '100%' }} required />
          </div>

          <div style={{ marginBottom: 12 }}>
            <label style={label}>Activos a testear</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {assets.map(a => (
                <label key={a.id} style={chip(form.asset_ids.includes(a.id))}>
                  <input type="checkbox" checked={form.asset_ids.includes(a.id)}
                    onChange={() => toggleAsset(a.id)} style={{ margin: 0 }} />
                  {a.symbol}
                </label>
              ))}
            </div>
          </div>

          <div style={{ marginBottom: 12 }}>
            <label style={label}>Timeframes a testear</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {['M1', 'M5', 'M15', 'M30', 'H1', 'H4', 'D1', 'W1'].map(tf => (
                <label key={tf} style={chip(form.timeframes.includes(tf))}>
                  <input type="checkbox" checked={form.timeframes.includes(tf)}
                    onChange={() => toggleTimeframe(tf)} style={{ margin: 0 }} />
                  {tf}
                </label>
              ))}
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8, marginBottom: 4 }}>
            <div style={{ flex: 1 }}>
              <label style={label}>Desde</label>
              <input type="date" value={form.period_start}
                onChange={e => setForm(f => ({ ...f, period_start: e.target.value }))} style={{ width: '100%' }} required />
            </div>
            <div style={{ flex: 1 }}>
              <label style={label}>Hasta</label>
              <input type="date" value={form.period_end}
                onChange={e => setForm(f => ({ ...f, period_end: e.target.value }))} style={{ width: '100%' }} required />
            </div>
          </div>
          <div style={{ fontSize: 10.5, color: '#4A5568', marginBottom: 12, lineHeight: 1.4 }}>
            Se completa solo con la intersección de rangos descargados de todo lo que tildaste arriba
            (el período que es válido para todas las combinaciones a la vez).
          </div>
          {rangeWarning && (
            <div style={{ fontSize: 11, color: '#F87171', marginBottom: 12, lineHeight: 1.4,
              background: '#1a0a0a', border: '1px solid #4a1a1a', borderRadius: 4, padding: 8 }}>
              ⚠ {rangeWarning}
            </div>
          )}

          <div style={{ marginBottom: 12 }}>
            <label style={label}>Horizontes (velas)</label>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {[1, 5, 10, 20, 50].map(h => (
                <button type="button" key={h} onClick={() => toggleHorizon(h)}
                  style={{
                    background: form.horizons.includes(h) ? '#C8A96E' : '#1E2535',
                    color: form.horizons.includes(h) ? '#0D0F14' : '#8892A4',
                    border: '1px solid #2A3245', padding: '3px 10px',
                    fontFamily: 'JetBrains Mono', fontSize: 12, borderRadius: 4,
                  }}>
                  +{h}
                </button>
              ))}
            </div>
          </div>

          <div style={{ marginBottom: 14 }}>
            <label style={label}>Condición</label>
            <ConditionBuilder
              conditions={form.conditions}
              onChange={conds => setForm(f => ({ ...f, conditions: conds }))}
            />
          </div>

          <button className="btn-primary" type="submit" disabled={running} style={{ width: '100%' }}>
            {running ? 'Corriendo…' : `▶ Correr en ${form.asset_ids.length || 0}×${form.timeframes.length || 0} combinaciones`}
          </button>
          {error && <div style={{ color: '#F87171', fontSize: 12, marginTop: 8 }}>{error}</div>}
        </form>
      </div>

      {/* Resultados */}
      <div style={{ flex: 1, overflow: 'auto', padding: 24 }}>
        <div style={{ fontFamily: 'JetBrains Mono', fontSize: 16, fontWeight: 700, color: '#E2E8F0', marginBottom: 16 }}>
          Corridas de robustez ({runs.length})
        </div>

        {loading ? (
          <div style={{ color: '#4A5568', fontFamily: 'JetBrains Mono' }}>Cargando…</div>
        ) : runs.length === 0 ? (
          <div style={{ color: '#4A5568', fontFamily: 'JetBrains Mono', fontSize: 13 }}>
            Todavía no corriste ninguna prueba de robustez. Elegí varios activos y timeframes
            para la misma condición y ejecutá.
          </div>
        ) : (
          runs.map(run => {
            const isOpen = !!expanded[run.id]
            const horizons = Object.keys(run.summary || {})
            return (
              <div key={run.id} style={{
                background: '#161B24', border: '1px solid #2A3245', borderRadius: 8,
                padding: 16, marginBottom: 14,
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <div>
                    <div style={{ fontFamily: 'JetBrains Mono', fontWeight: 700, color: '#E2E8F0', marginBottom: 4 }}>
                      {run.name}
                    </div>
                    <div style={{ color: '#8892A4', fontSize: 11, fontFamily: 'JetBrains Mono' }}>
                      {run.asset_ids.length} activos × {run.timeframes.join(', ')} · {new Date(run.period_start).toLocaleDateString()} → {new Date(run.period_end).toLocaleDateString()}
                    </div>
                  </div>
                  <button className="btn-danger" style={{ fontSize: 10, padding: '3px 8px' }}
                    onClick={() => handleDelete(run.id)}>✕</button>
                </div>

                <table style={{ width: '100%', borderCollapse: 'collapse', fontFamily: 'JetBrains Mono', fontSize: 12.5, marginTop: 12 }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid #2A3245' }}>
                      <th style={th}>Horizonte</th>
                      <th style={th}>Combinaciones evaluadas</th>
                      <th style={th}>Con lift positivo</th>
                      <th style={th}>Significativas</th>
                      <th style={th}>Lift medio</th>
                      <th style={th}>Consistencia</th>
                    </tr>
                  </thead>
                  <tbody>
                    {horizons.map(h => {
                      const s = run.summary[h]
                      return (
                        <tr key={h} style={{ borderBottom: '1px solid #1E2535' }}>
                          <td style={{ ...td, color: '#C8A96E' }}>{h} velas</td>
                          <td style={td}>{s.combinations_evaluated}</td>
                          <td style={td}>{s.combinations_with_positive_lift} / {s.combinations_evaluated}</td>
                          <td style={td}>{s.combinations_significant} / {s.combinations_evaluated}</td>
                          <td style={td}>
                            {s.avg_lift_mean_return != null ? (
                              <span style={{ color: s.avg_lift_mean_return >= 0 ? '#4ADE80' : '#F87171' }}>
                                {s.avg_lift_mean_return > 0 ? '+' : ''}{s.avg_lift_mean_return}%
                              </span>
                            ) : '—'}
                          </td>
                          <td style={td}><ConsistencyBadge pct={s.consistency_pct} /></td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>

                <button type="button" onClick={() => setExpanded(e => ({ ...e, [run.id]: !isOpen }))}
                  style={{
                    background: 'none', border: 'none', color: '#4A5568', fontFamily: 'JetBrains Mono',
                    fontSize: 11, cursor: 'pointer', padding: 0, marginTop: 10, textDecoration: 'underline',
                  }}>
                  {isOpen ? '▾ ocultar' : '▸ ver'} detalle por activo/timeframe
                </button>

                {isOpen && (
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontFamily: 'JetBrains Mono', fontSize: 11.5, marginTop: 8 }}>
                    <thead>
                      <tr>
                        <th style={{ ...th, padding: '4px 10px' }}>Activo</th>
                        <th style={{ ...th, padding: '4px 10px' }}>TF</th>
                        <th style={{ ...th, padding: '4px 10px' }}>Casos</th>
                        {horizons.map(h => (
                          <th key={h} style={{ ...th, padding: '4px 10px' }}>{h} lift</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {(run.per_asset_results || []).map((r, i) => (
                        <tr key={i} style={{ borderBottom: '1px solid #1E2535' }}>
                          <td style={{ padding: '4px 10px', color: '#8892A4' }}>{r.symbol}</td>
                          <td style={{ padding: '4px 10px', color: '#8892A4' }}>{r.timeframe}</td>
                          <td style={{ padding: '4px 10px' }}>{r.error ? '—' : r.occurrences_count}</td>
                          {horizons.map(h => {
                            const o = (r.outcomes || {})[h]
                            const lift = o?.lift_mean_return
                            const sig = o?.significance?.significant
                            return (
                              <td key={h} style={{ padding: '4px 10px' }}>
                                {r.error ? (
                                  <span style={{ color: '#F87171' }} title={r.error}>error</span>
                                ) : lift != null ? (
                                  <span style={{ color: lift >= 0 ? '#4ADE80' : '#F87171' }}>
                                    {lift > 0 ? '+' : ''}{lift}%{sig ? ' ✓' : ''}
                                  </span>
                                ) : '—'}
                              </td>
                            )
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}

const label = {
  display: 'block', fontSize: 11, color: '#8892A4', marginBottom: 4,
  textTransform: 'uppercase', letterSpacing: '0.05em',
}

const chip = (active) => ({
  fontFamily: 'JetBrains Mono', fontSize: 11, display: 'flex', alignItems: 'center',
  gap: 4, padding: '3px 8px', borderRadius: 4, cursor: 'pointer',
  border: '1px solid #2A3245',
  background: active ? '#1a2233' : 'transparent',
  color: active ? '#60A5FA' : '#8892A4',
})

const th = {
  textAlign: 'left', padding: '8px 12px', fontWeight: 600, fontSize: 10.5,
  textTransform: 'uppercase', letterSpacing: '0.08em', color: '#8892A4',
}
const td = { padding: '8px 12px', verticalAlign: 'middle' }
