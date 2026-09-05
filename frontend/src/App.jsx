import React, { useState, useEffect } from 'react'
import { api } from './api'
import ConditionBuilder from './components/ConditionBuilder'
import ResultsTable from './components/ResultsTable'
import ResearchChart from './components/ResearchChart'
import CalibrationPanel from './components/CalibrationPanel'
import RobustnessPanel from './components/RobustnessPanel'
import DataAssetCard from './components/DataAssetCard'
import RawCandleChart from './components/RawCandleChart'
import SegmentedControl from './components/SegmentedControl'
import RiskResultsPanel from './components/RiskResultsPanel'
import MT5Panel from './components/MT5Panel'
import ProductTour from './components/ProductTour'

// ─────────────────────────────────────────────────────── Layout
const Panel = ({ children, style = {} }) => (
  <div style={{
    background: '#161B24', border: '1px solid #2A3245',
    borderRadius: 8, padding: 20, ...style
  }}>
    {children}
  </div>
)

const SectionTitle = ({ children }) => (
  <div style={{
    fontFamily: 'JetBrains Mono', fontSize: 11, fontWeight: 700,
    letterSpacing: '0.12em', textTransform: 'uppercase',
    color: '#C8A96E', marginBottom: 16,
    borderBottom: '1px solid #2A3245', paddingBottom: 8
  }}>
    {children}
  </div>
)

const Field = ({ label, children }) => (
  <div style={{ marginBottom: 14 }}>
    <label>{label}</label>
    {children}
  </div>
)

// ─────────────────────────────────────────────────────── Research Card
function ResearchCard({ r, symbol, onSelect, selected }) {
  const outcomes = r.results?.outcomes
  const firstHorizon = outcomes ? Object.values(outcomes)[0] : null

  return (
    <div
      onClick={() => onSelect(r)}
      style={{
        background: selected ? '#1E2535' : '#161B24',
        border: `1px solid ${selected ? '#C8A96E' : '#2A3245'}`,
        borderRadius: 6, padding: '12px 14px', cursor: 'pointer',
        transition: 'border-color 0.15s',
        marginBottom: 8,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <div style={{ fontWeight: 500, marginBottom: 4 }}>{r.name}</div>
          <div style={{ fontFamily: 'JetBrains Mono', fontSize: 11, color: '#8892A4' }}>
            {symbol || `Asset #${r.asset_id}`} · {r.timeframe}
          </div>
          <div style={{ fontFamily: 'JetBrains Mono', fontSize: 10, color: '#4A5568', marginTop: 2 }}>
            {r.period_start?.slice(0, 10)} → {r.period_end?.slice(0, 10)}
          </div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontFamily: 'JetBrains Mono', fontSize: 18, fontWeight: 700, color: '#C8A96E' }}>
            {r.occurrences_count}
          </div>
          <div style={{ fontSize: 10, color: '#4A5568', textTransform: 'uppercase' }}>ocurrencias</div>
        </div>
      </div>
      {firstHorizon && (
        <div style={{ marginTop: 8, display: 'flex', gap: 12, fontSize: 12 }}>
          <span>
            <span style={{ color: '#4ADE80' }}>▲ {firstHorizon.positive_pct}%</span>
          </span>
          <span>
            <span style={{ color: '#F87171' }}>▼ {firstHorizon.negative_pct}%</span>
          </span>
          <span style={{ color: '#8892A4' }}>
            x̄ {firstHorizon.mean_return > 0 ? '+' : ''}{firstHorizon.mean_return}%
          </span>
        </div>
      )}
    </div>
  )
}

// ─────────────────────────────────────────────────────── App
export default function App() {
  const [view, setView] = useState('research')
  const [showTour, setShowTour] = useState(() => !localStorage.getItem('leonidas_tour_done'))  // 'research' | 'data' | 'history'
  const [assets, setAssets] = useState([])
  const [researches, setResearches] = useState([])
  const [selectedResearch, setSelectedResearch] = useState(null)
  const [chartResearch, setChartResearch] = useState(null)
  const [rawChartTarget, setRawChartTarget] = useState(null)  // { asset, timeframe }
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [success, setSuccess] = useState(null)

  // Form state
  const [form, setForm] = useState({
    name: '',
    asset_id: '',
    timeframe: 'H1',
    period_start: '2020-01-01',
    period_end: '2024-12-31',
    conditions: [{ indicator: 'rsi_14', operator: '<', value: 30, compare_to: '' }],
    horizons: [1, 5, 10, 20],
    mode: 'event',
    notes: '',
    risk: {
      enabled: false,
      direction: 'long',
      initial_capital: 10000,
      risk_per_trade_pct: 1.0,
      sl_mode: 'atr',
      sl_value: 1.5,
      tp_mode: 'atr',
      tp_value: 2.0,
      use_spread: true,
      commission_pct: 0.0,
      slippage_pct: 0.0,
      allow_overlapping_trades: false,
    },
  })

  // CSV import state
  const [csvFile, setCsvFile] = useState(null)
  const [csvSymbol, setCsvSymbol] = useState('')
  const [csvTimeframe, setCsvTimeframe] = useState('H1')
  const [csvDateCol, setCsvDateCol] = useState('timestamp')
  const [csvLoading, setCsvLoading] = useState(false)

  // Asset creation
  const [newAssetSymbol, setNewAssetSymbol] = useState('')

  useEffect(() => {
    loadAssets()
    loadResearches()
  }, [])

  // Auto-completar el rango de fechas con lo que realmente hay descargado
  // para el activo/timeframe elegido — evita tener que recordar de memoria
  // qué rango se bajó de MT5 para cada par.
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

  async function loadAssets() {
    try { setAssets(await api.getAssets()) } catch {}
  }

  async function loadResearches() {
    try { setResearches(await api.listResearches()) } catch {}
  }

  function notify(msg, isError = false) {
    if (isError) setError(msg)
    else setSuccess(msg)
    setTimeout(() => { setError(null); setSuccess(null) }, 4000)
  }

  async function handleRunResearch(e) {
    e.preventDefault()
    if (!form.asset_id) return notify('Seleccioná un activo.', true)
    if (form.conditions.length === 0) return notify('Definí al menos una condición.', true)

    setLoading(true)
    try {
      const payload = {
        ...form,
        asset_id: parseInt(form.asset_id),
        conditions: form.conditions.map(c => {
          const out = { indicator: c.indicator, operator: c.operator }
          if (c.compare_to) out.compare_to = c.compare_to
          else out.value = c.value
          return out
        }),
      }
      const result = await api.runResearch(payload)
      notify(`Investigación completada — ${result.occurrences_count} ocurrencias`)
      await loadResearches()
      const newR = await api.getResearch(result.research_id)
      setSelectedResearch(newR)
      setView('history')
    } catch (e) {
      notify(e.message, true)
    } finally {
      setLoading(false)
    }
  }

  async function handleImportCSV() {
    if (!csvFile || !csvSymbol) return notify('Completá símbolo y archivo.', true)
    setCsvLoading(true)
    const fd = new FormData()
    fd.append('file', csvFile)
    fd.append('symbol', csvSymbol)
    fd.append('timeframe', csvTimeframe)
    fd.append('date_col', csvDateCol)
    try {
      const r = await api.importCSV(fd)
      notify(`✓ ${r.candles_imported} velas importadas para ${r.symbol}`)
      await loadAssets()
      setCsvFile(null)
    } catch (e) {
      notify(e.message, true)
    } finally {
      setCsvLoading(false)
    }
  }

  async function handleCreateAsset() {
    if (!newAssetSymbol.trim()) return
    try {
      await api.createAsset({ symbol: newAssetSymbol.toUpperCase(), name: newAssetSymbol.toUpperCase() })
      setNewAssetSymbol('')
      await loadAssets()
    } catch (e) {
      notify(e.message, true)
    }
  }

  async function handleDeleteResearch(id) {
    if (!confirm('¿Eliminar esta investigación?')) return
    await api.deleteResearch(id)
    if (selectedResearch?.id === id) setSelectedResearch(null)
    await loadResearches()
  }

  const horizonOptions = [1, 3, 5, 10, 20, 50]

  function toggleHorizon(h) {
    setForm(f => ({
      ...f,
      horizons: f.horizons.includes(h) ? f.horizons.filter(x => x !== h) : [...f.horizons, h].sort((a,b) => a-b)
    }))
  }

  // ── Render
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden' }}>

      {/* Header */}
      <header style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '0 24px', height: 52,
        background: '#161B24', borderBottom: '1px solid #2A3245',
        flexShrink: 0,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{
            fontFamily: 'JetBrains Mono', fontWeight: 700, fontSize: 15,
            color: '#C8A96E', letterSpacing: '0.08em'
          }}>LEONIDAS</span>
          <span style={{ color: '#2A3245', fontSize: 18 }}>|</span>
          <span style={{ color: '#4A5568', fontSize: 12 }}>Research Engine v1</span>
        </div>
        <nav style={{ display: 'flex', gap: 4 }}>
          {[
            { id: 'research', label: 'Nueva Investigación' },
            { id: 'data', label: 'Datos' },
            { id: 'history', label: `Historial (${researches.length})` },
            { id: 'calibration', label: 'Calibración' },
            { id: 'robustness', label: 'Robustez' },
          ].map(tab => (
            <button key={tab.id} onClick={() => setView(tab.id)}
              style={{
                background: view === tab.id ? '#1E2535' : 'transparent',
                color: view === tab.id ? '#C8A96E' : '#8892A4',
                border: view === tab.id ? '1px solid #2A3245' : '1px solid transparent',
                padding: '5px 14px', fontSize: 12,
              }}>
              {tab.label}
            </button>
          ))}
          <button onClick={() => setShowTour(true)} style={{
            background: 'transparent', color: '#4A5568',
            border: '1px solid #2A3245', borderRadius: 4,
            padding: '5px 12px', fontSize: 12, marginLeft: 8,
          }}>
            ? Ayuda
          </button>
        </nav>
      </header>

      {showTour && (
        <ProductTour onClose={() => {
          setShowTour(false)
          localStorage.setItem('leonidas_tour_done', '1')
        }} />
      )}

      {/* Notifications */}
      {(error || success) && (
        <div style={{
          padding: '10px 24px', fontSize: 13, flexShrink: 0,
          background: error ? '#1a0a0a' : '#0a1a0a',
          color: error ? '#F87171' : '#4ADE80',
          borderBottom: `1px solid ${error ? '#4a1a1a' : '#1a4a1a'}`,
        }}>
          {error || success}
        </div>
      )}

      {/* Main */}
      <main style={{ flex: 1, overflow: 'hidden', display: 'flex' }}>

        {/* ── NUEVA INVESTIGACIÓN */}
        {view === 'research' && (
          <div style={{ display: 'flex', width: '100%', height: '100%', overflow: 'hidden' }}>
            {/* Form */}
            <div style={{ width: 420, borderRight: '1px solid #2A3245', overflow: 'auto', padding: 20 }}>
              <SectionTitle>Parámetros</SectionTitle>

              <Field label="Nombre">
                <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                  placeholder="RSI < 30 en EUR/USD H1" />
              </Field>

              <Field label="Activo">
                <select value={form.asset_id} onChange={e => setForm(f => ({ ...f, asset_id: e.target.value }))}>
                  <option value="">Seleccionar…</option>
                  {assets.map(a => <option key={a.id} value={a.id}>{a.symbol}</option>)}
                </select>
              </Field>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <Field label="Temporalidad">
                  <select value={form.timeframe} onChange={e => setForm(f => ({ ...f, timeframe: e.target.value }))}>
                    {['M1','M5','M15','M30','H1','H4','D1','W1'].map(t => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Período inicio">
                  <input type="date" value={form.period_start}
                    onChange={e => setForm(f => ({ ...f, period_start: e.target.value }))} />
                </Field>
              </div>

              <Field label="Período fin">
                <input type="date" value={form.period_end}
                  onChange={e => setForm(f => ({ ...f, period_end: e.target.value }))} />
              </Field>
              <div style={{ fontSize: 10.5, color: '#4A5568', fontFamily: 'JetBrains Mono', margin: '-8px 0 12px' }}>
                Se completa solo con el rango descargado para ese activo/timeframe — editalo si querés un recorte más chico.
              </div>

              <Field label="Horizontes (velas)">
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {horizonOptions.map(h => (
                    <button key={h} onClick={() => toggleHorizon(h)}
                      style={{
                        background: form.horizons.includes(h) ? '#C8A96E' : '#1E2535',
                        color: form.horizons.includes(h) ? '#0D0F14' : '#8892A4',
                        border: '1px solid #2A3245', padding: '4px 14px',
                        fontFamily: 'JetBrains Mono', fontSize: 13,
                      }}>
                      +{h}
                    </button>
                  ))}
                </div>
              </Field>

              <div style={{ marginBottom: 14 }}>
                <ConditionBuilder
                  conditions={form.conditions}
                  onChange={conds => setForm(f => ({ ...f, conditions: conds }))}
                />
              </div>

              <Field label="Modo de búsqueda">
                <select value={form.mode} onChange={e => setForm(f => ({ ...f, mode: e.target.value }))}>
                  <option value="event">Evento — primera vela de cada episodio</option>
                  <option value="occurrence">Ocurrencia — cada vela que cumple la condición</option>
                </select>
                <div style={{ marginTop: 6, padding: '6px 10px', background: '#0D0F14', borderRadius: 4,
                  fontFamily: 'JetBrains Mono', fontSize: 11, color: '#4A5568', lineHeight: 1.7 }}>
                  {form.mode === 'event'
                    ? '✓ Recomendado. Cuenta una vez por episodio. Evita inflar la muestra con observaciones consecutivas.'
                    : '⚠ Cuenta cada vela. Episodios largos generan muchas ocurrencias no independientes.'}
                </div>
              </Field>

              <div style={{ marginTop: 18, borderTop: '1px solid #2A3245', paddingTop: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                  <div style={{ fontFamily: 'JetBrains Mono', fontSize: 11, fontWeight: 700,
                    letterSpacing: '0.1em', textTransform: 'uppercase', color: '#C8A96E' }}>
                    Modelo de riesgo
                  </div>
                  <SegmentedControl
                    options={[{ value: false, label: 'Desactivado' }, { value: true, label: 'Activado' }]}
                    value={form.risk.enabled}
                    onChange={v => setForm(f => ({ ...f, risk: { ...f.risk, enabled: v } }))}
                  />
                </div>

                {!form.risk.enabled ? (
                  <div style={{ color: '#4A5568', fontSize: 11.5, fontFamily: 'JetBrains Mono', lineHeight: 1.5 }}>
                    Sin esto, los resultados miden solo movimiento de precio (% de retorno). Activalo para
                    convertir cada señal en una operación simulada con SL/TP/costos, y ver el resultado
                    en R-múltiplos — la única forma de saber si la condición es realmente operable.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <Field label="Dirección">
                      <SegmentedControl
                        options={[{ value: 'long', label: 'Long' }, { value: 'short', label: 'Short' }, { value: 'both', label: 'Ambas' }]}
                        value={form.risk.direction}
                        onChange={v => setForm(f => ({ ...f, risk: { ...f.risk, direction: v } }))}
                      />
                    </Field>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                      <Field label="Capital inicial">
                        <input type="number" value={form.risk.initial_capital}
                          onChange={e => setForm(f => ({ ...f, risk: { ...f.risk, initial_capital: Number(e.target.value) } }))} />
                      </Field>
                      <Field label="Riesgo por operación (%)">
                        <input type="number" step="0.1" value={form.risk.risk_per_trade_pct}
                          onChange={e => setForm(f => ({ ...f, risk: { ...f.risk, risk_per_trade_pct: Number(e.target.value) } }))} />
                      </Field>
                    </div>

                    <Field label="Stop Loss">
                      <SegmentedControl
                        options={[{ value: 'none', label: 'Ninguno' }, { value: 'pct', label: '%' }, { value: 'atr', label: 'ATR' }]}
                        value={form.risk.sl_mode}
                        onChange={v => setForm(f => ({ ...f, risk: { ...f.risk, sl_mode: v } }))}
                      />
                      {form.risk.sl_mode !== 'none' && (
                        <input type="number" step="0.1" value={form.risk.sl_value} style={{ marginTop: 6 }}
                          onChange={e => setForm(f => ({ ...f, risk: { ...f.risk, sl_value: Number(e.target.value) } }))}
                          placeholder={form.risk.sl_mode === 'atr' ? 'múltiplo de ATR (ej 1.5)' : '% de distancia (ej 1.0)'} />
                      )}
                    </Field>

                    <Field label="Take Profit">
                      <SegmentedControl
                        options={[{ value: 'none', label: 'Ninguno' }, { value: 'pct', label: '%' }, { value: 'atr', label: 'ATR' }]}
                        value={form.risk.tp_mode}
                        onChange={v => setForm(f => ({ ...f, risk: { ...f.risk, tp_mode: v } }))}
                      />
                      {form.risk.tp_mode !== 'none' && (
                        <input type="number" step="0.1" value={form.risk.tp_value} style={{ marginTop: 6 }}
                          onChange={e => setForm(f => ({ ...f, risk: { ...f.risk, tp_value: Number(e.target.value) } }))}
                          placeholder={form.risk.tp_mode === 'atr' ? 'múltiplo de ATR (ej 2.0)' : '% de distancia (ej 2.0)'} />
                      )}
                    </Field>

                    <Field label="Usar spread histórico">
                      <SegmentedControl
                        options={[{ value: false, label: 'No' }, { value: true, label: 'Sí' }]}
                        value={form.risk.use_spread}
                        onChange={v => setForm(f => ({ ...f, risk: { ...f.risk, use_spread: v } }))}
                      />
                    </Field>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                      <Field label="Comisión (%, round-trip)">
                        <input type="number" step="0.01" value={form.risk.commission_pct}
                          onChange={e => setForm(f => ({ ...f, risk: { ...f.risk, commission_pct: Number(e.target.value) } }))} />
                      </Field>
                      <Field label="Slippage (%, round-trip)">
                        <input type="number" step="0.01" value={form.risk.slippage_pct}
                          onChange={e => setForm(f => ({ ...f, risk: { ...f.risk, slippage_pct: Number(e.target.value) } }))} />
                      </Field>
                    </div>

                    <Field label="Operaciones solapadas">
                      <SegmentedControl
                        options={[{ value: false, label: 'No permitir' }, { value: true, label: 'Permitir' }]}
                        value={form.risk.allow_overlapping_trades}
                        onChange={v => setForm(f => ({ ...f, risk: { ...f.risk, allow_overlapping_trades: v } }))}
                      />
                      <div style={{ marginTop: 6, color: '#4A5568', fontSize: 10.5, lineHeight: 1.4 }}>
                        Por defecto una señal nueva no abre operación si la anterior sigue abierta —
                        evita superponer riesgo sobre el mismo capital.
                      </div>
                    </Field>
                  </div>
                )}
              </div>

              <Field label="Notas (opcional)">
                <textarea rows={2} value={form.notes}
                  onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
                  placeholder="Observaciones sobre esta investigación…"
                  style={{ resize: 'vertical' }} />
              </Field>

              <button className="btn-primary" onClick={handleRunResearch}
                disabled={loading} style={{ width: '100%', padding: '10px' }}>
                {loading ? 'Ejecutando…' : '▶ Ejecutar investigación'}
              </button>
            </div>

            {/* Preview / instructions */}
            <div style={{ flex: 1, padding: 24, overflow: 'auto', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <div style={{ textAlign: 'center', color: '#2A3245', maxWidth: 360 }}>
                <div style={{ fontFamily: 'JetBrains Mono', fontSize: 48, marginBottom: 16 }}>◈</div>
                <div style={{ fontFamily: 'JetBrains Mono', fontSize: 13, color: '#4A5568', lineHeight: 2 }}>
                  <div>Definí las condiciones</div>
                  <div style={{ color: '#2A3245' }}>↓</div>
                  <div>Leonidas busca todas las ocurrencias</div>
                  <div style={{ color: '#2A3245' }}>↓</div>
                  <div>Analizá qué ocurrió después</div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ── DATOS */}
        {view === 'data' && (
          <div style={{ display: 'flex', width: '100%', height: '100%', overflow: 'hidden' }}>
            <div style={{ flex: 1, padding: 24, overflow: 'auto' }}>
              <div style={{ maxWidth: 680 }}>
                <MT5Panel onImported={loadAssets} />
              </div>
            </div>
            <div style={{
              width: 300, borderLeft: '1px solid #2A3245',
              padding: 16, overflow: 'auto', flexShrink: 0
            }}>
              <div style={{
                fontFamily: 'JetBrains Mono', fontSize: 11, fontWeight: 700,
                letterSpacing: '0.12em', textTransform: 'uppercase',
                color: '#C8A96E', marginBottom: 12,
                borderBottom: '1px solid #2A3245', paddingBottom: 8
              }}>
                Activos en DB
              </div>
              {assets.length === 0 ? (
                <div style={{ color: '#4A5568', fontSize: 12, fontFamily: 'JetBrains Mono', lineHeight: 1.8 }}>
                  Sin activos aún. Descargá datos desde MT5.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {assets.map(a => (
                    <DataAssetCard key={a.id} asset={a}
                      onOpenChart={(asset, timeframe) => setRawChartTarget({ asset, timeframe })} />
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

                {/* ── HISTORIAL */}
        {view === 'history' && (
          <div style={{ display: 'flex', width: '100%', height: '100%', overflow: 'hidden' }}>
            {/* Lista */}
            <div style={{ width: 340, borderRight: '1px solid #2A3245', overflow: 'auto', padding: 16 }}>
              <div style={{ fontFamily: 'JetBrains Mono', fontSize: 11, fontWeight: 700,
                letterSpacing: '0.12em', textTransform: 'uppercase', color: '#C8A96E',
                marginBottom: 12 }}>
                Investigaciones
              </div>
              {researches.length === 0 ? (
                <div style={{ color: '#4A5568', fontSize: 12, fontFamily: 'JetBrains Mono' }}>
                  Sin investigaciones. Ejecutá tu primera consulta.
                </div>
              ) : (
                researches.map(r => (
                  <ResearchCard key={r.id} r={r}
                    symbol={assets.find(a => a.id === r.asset_id)?.symbol}
                    selected={selectedResearch?.id === r.id}
                    onSelect={setSelectedResearch} />
                ))
              )}
            </div>

            {/* Detalle */}
            <div style={{ flex: 1, overflow: 'auto', padding: 24 }}>
              {!selectedResearch ? (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center',
                  height: '100%', color: '#2A3245', fontFamily: 'JetBrains Mono' }}>
                  Seleccioná una investigación
                </div>
              ) : (
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 20 }}>
                    <div>
                      <h2 style={{ fontFamily: 'JetBrains Mono', fontSize: 18, fontWeight: 700, marginBottom: 4 }}>
                        {selectedResearch.name}
                      </h2>
                      <div style={{ color: '#8892A4', fontSize: 12, fontFamily: 'JetBrains Mono' }}>
                        {assets.find(a => a.id === selectedResearch.asset_id)?.symbol || `Asset #${selectedResearch.asset_id}`} · {selectedResearch.timeframe} ·{' '}
                        {selectedResearch.period_start?.slice(0,10)} → {selectedResearch.period_end?.slice(0,10)}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button className="btn-primary" onClick={() => setChartResearch(selectedResearch)}
                        style={{ fontSize: 12, padding: '5px 12px' }}>
                        Ver gráfico
                      </button>
                      <button className="btn-danger" onClick={() => handleDeleteResearch(selectedResearch.id)}
                        style={{ fontSize: 12, padding: '5px 12px' }}>
                        Eliminar
                      </button>
                    </div>
                  </div>

                  {/* Condiciones */}
                  <Panel style={{ marginBottom: 16 }}>
                    <SectionTitle>Condiciones</SectionTitle>
                    <div style={{ fontFamily: 'JetBrains Mono', fontSize: 13 }}>
                      {selectedResearch.conditions.map((c, i) => (
                        <span key={i}>
                          {i > 0 && <span style={{ color: '#C8A96E', margin: '0 8px' }}>AND</span>}
                          <span style={{ color: '#E2E8F0' }}>{c.indicator}</span>
                          <span style={{ color: '#60A5FA', margin: '0 6px' }}>{c.operator}</span>
                          {c.compare_to
                            ? <span style={{ color: '#4ADE80' }}>{c.compare_to}</span>
                            : <span style={{ color: '#C8A96E' }}>{c.value}</span>
                          }
                        </span>
                      ))}
                    </div>
                  </Panel>

                  {/* Resultados */}
                  <Panel>
                    <SectionTitle>Resultados</SectionTitle>
                    <ResultsTable
                      outcomes={selectedResearch.results?.outcomes}
                      occurrences={selectedResearch.occurrences_count}
                      totalOccurrences={selectedResearch.results?.total_occurrences}
                      mode={selectedResearch.mode || 'event'}
                    />
                  </Panel>

                  {/* Modelo de riesgo (si se activó al correr la investigación) */}
                  {selectedResearch.results?.risk && (
                    <Panel style={{ marginTop: 16 }}>
                      <SectionTitle>Modelo de riesgo</SectionTitle>
                      <RiskResultsPanel risk={selectedResearch.results.risk} />
                    </Panel>
                  )}

                  {/* Muestra de ocurrencias */}
                  {selectedResearch.results?.sample_occurrences?.length > 0 && (
                    <Panel style={{ marginTop: 16 }}>
                      <SectionTitle>Muestra de ocurrencias (primeras 20)</SectionTitle>
                      <div style={{
                        display: 'flex', flexWrap: 'wrap', gap: 6,
                        fontFamily: 'JetBrains Mono', fontSize: 11
                      }}>
                        {selectedResearch.results.sample_occurrences.map((ts, i) => (
                          <span key={i} style={{
                            background: '#0D0F14', border: '1px solid #2A3245',
                            borderRadius: 3, padding: '3px 8px', color: '#8892A4'
                          }}>
                            {ts.slice(0, 16)}
                          </span>
                        ))}
                      </div>
                    </Panel>
                  )}

                  {selectedResearch.notes && (
                    <Panel style={{ marginTop: 16 }}>
                      <SectionTitle>Notas</SectionTitle>
                      <p style={{ color: '#8892A4', fontSize: 13, lineHeight: 1.6 }}>
                        {selectedResearch.notes}
                      </p>
                    </Panel>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── CALIBRACIÓN */}
        {view === 'calibration' && (
          <CalibrationPanel assets={assets} />
        )}

        {/* ── ROBUSTEZ */}
        {view === 'robustness' && (
          <RobustnessPanel assets={assets} />
        )}
      </main>

      {chartResearch && (
        <ResearchChart research={chartResearch} assets={assets} onClose={() => setChartResearch(null)} />
      )}
      {rawChartTarget && (
        <RawCandleChart asset={rawChartTarget.asset} timeframe={rawChartTarget.timeframe}
          onClose={() => setRawChartTarget(null)} />
      )}
    </div>
  )
}
