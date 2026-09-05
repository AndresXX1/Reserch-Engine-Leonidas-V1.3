import React, { useState } from 'react'
import SegmentedControl from './SegmentedControl'

function CapitalCurve({ curve }) {
  if (!curve || curve.length < 2) return null
  const w = 560, h = 120, pad = 6
  const min = Math.min(...curve), max = Math.max(...curve)
  const range = max - min || 1
  const points = curve.map((v, i) => {
    const x = pad + (i / (curve.length - 1)) * (w - pad * 2)
    const y = h - pad - ((v - min) / range) * (h - pad * 2)
    return `${x},${y}`
  }).join(' ')
  const up = curve[curve.length - 1] >= curve[0]

  return (
    <svg width="100%" viewBox={`0 0 ${w} ${h}`} style={{ display: 'block' }}>
      <polyline points={points} fill="none" stroke={up ? '#4ADE80' : '#F87171'} strokeWidth="1.5" />
      <line x1={pad} y1={h - pad - ((curve[0] - min) / range) * (h - pad * 2)}
            x2={w - pad} y2={h - pad - ((curve[0] - min) / range) * (h - pad * 2)}
            stroke="#2A3245" strokeWidth="1" strokeDasharray="3,3" />
    </svg>
  )
}

function ExitReasons({ reasons }) {
  if (!reasons) return null
  const total = (reasons.sl || 0) + (reasons.tp || 0) + (reasons.time || 0)
  if (total === 0) return null
  return (
    <div style={{ display: 'flex', gap: 10, fontSize: 10.5, color: '#8892A4', marginTop: 4 }}>
      <span>SL: <b style={{ color: '#F87171' }}>{reasons.sl || 0}</b></span>
      <span>TP: <b style={{ color: '#4ADE80' }}>{reasons.tp || 0}</b></span>
      <span>Tiempo: <b style={{ color: '#8892A4' }}>{reasons.time || 0}</b></span>
    </div>
  )
}

function DirectionResults({ data }) {
  const horizons = Object.keys(data.by_horizon || {})
  const [activeHorizon, setActiveHorizon] = useState(horizons[horizons.length - 1] || horizons[0])
  const m = data.by_horizon?.[activeHorizon]

  return (
    <div>
      <div style={{ display: 'flex', gap: 16, fontFamily: 'JetBrains Mono', fontSize: 11.5, color: '#8892A4', marginBottom: 12 }}>
        <span>Señales detectadas: <b style={{ color: '#E2E8F0' }}>{data.signals_detected}</b></span>
        <span>Operaciones ejecutadas: <b style={{ color: '#C8A96E' }}>{data.trades_executed}</b></span>
        {data.skipped_overlap > 0 && <span>Saltadas (solapadas): <b style={{ color: '#8892A4' }}>{data.skipped_overlap}</b></span>}
        {data.skipped_no_sl > 0 && <span>Sin SL calculable: <b style={{ color: '#F87171' }}>{data.skipped_no_sl}</b></span>}
      </div>

      <div style={{ marginBottom: 12 }}>
        <SegmentedControl
          options={horizons.map(h => ({ value: h, label: `${h} velas` }))}
          value={activeHorizon}
          onChange={setActiveHorizon}
        />
      </div>

      {!m || m.trades === 0 ? (
        <div style={{ color: '#4A5568', fontSize: 12, fontFamily: 'JetBrains Mono' }}>
          Sin operaciones ejecutadas en este horizonte.
        </div>
      ) : (
        <>
          <div style={{
            display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10,
            fontFamily: 'JetBrains Mono', marginBottom: 14,
          }}>
            <Metric label="Operaciones" value={m.trades} />
            <Metric label="Win Rate" value={`${m.win_rate}%`} color={m.win_rate >= 50 ? '#4ADE80' : '#F87171'} />
            <Metric label="Expectancy" value={`${m.expectancy_r > 0 ? '+' : ''}${m.expectancy_r}R`} color={m.expectancy_r >= 0 ? '#4ADE80' : '#F87171'} />
            <Metric label="Profit Factor" value={m.profit_factor ?? '—'} color={m.profit_factor >= 1 ? '#4ADE80' : '#F87171'} />
            <Metric label="Avg Win" value={m.avg_win_r != null ? `+${m.avg_win_r}R` : '—'} color="#4ADE80" />
            <Metric label="Avg Loss" value={m.avg_loss_r != null ? `${m.avg_loss_r}R` : '—'} color="#F87171" />
            <Metric label="Mejor / Peor" value={`+${m.best_r}R / ${m.worst_r}R`} />
            <Metric label="MFE / MAE" value={`+${m.avg_mfe_r}R / ${m.avg_mae_r}R`} />
            <Metric label="Max Drawdown" value={`${m.max_drawdown_pct}%`} color="#F87171" />
            <Metric label="Racha de pérdidas" value={m.max_losing_streak} />
            <Metric label="Capital final" value={`$${m.final_capital?.toLocaleString()}`} />
          </div>

          <ExitReasons reasons={m.exit_reasons} />

          <div style={{ marginTop: 14 }}>
            <div style={{ color: '#4A5568', fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 6, fontFamily: 'JetBrains Mono' }}>
              Curva de capital
            </div>
            <CapitalCurve curve={m.capital_curve} />
          </div>
        </>
      )}
    </div>
  )
}

function Metric({ label, value, color }) {
  return (
    <div style={{ background: '#0D0F14', border: '1px solid #2A3245', borderRadius: 6, padding: '8px 10px' }}>
      <div style={{ fontSize: 9.5, color: '#4A5568', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 3 }}>
        {label}
      </div>
      <div style={{ fontSize: 14, fontWeight: 700, color: color || '#E2E8F0' }}>{value}</div>
    </div>
  )
}

export default function RiskResultsPanel({ risk }) {
  const directions = Object.keys(risk).filter(k => k === 'long' || k === 'short')
  const [activeDir, setActiveDir] = useState(directions[0])

  return (
    <div>
      {risk.spread_data_available === false && (
        <div style={{
          background: '#1a1508', border: '1px solid #4a3a1a', borderRadius: 6, padding: 10,
          fontSize: 11.5, color: '#D4A73B', fontFamily: 'JetBrains Mono', marginBottom: 12, lineHeight: 1.4,
        }}>
          ⚠ Este activo no tiene datos de spread guardados (se descargó antes de esta actualización).
          Los costos de spread no se aplicaron — volvé a descargar los datos desde MT5 para incluirlos.
        </div>
      )}

      {directions.length > 1 && (
        <div style={{ marginBottom: 14 }}>
          <SegmentedControl
            options={directions.map(d => ({ value: d, label: d === 'long' ? 'Long' : 'Short' }))}
            value={activeDir}
            onChange={setActiveDir}
          />
        </div>
      )}

      {activeDir && risk[activeDir] && <DirectionResults data={risk[activeDir]} />}
    </div>
  )
}
