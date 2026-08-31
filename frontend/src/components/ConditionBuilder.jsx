import React from 'react'

export const INDICATORS = [
  { value: 'close', label: 'Close' },
  { value: 'open', label: 'Open' },
  { value: 'high', label: 'High' },
  { value: 'low', label: 'Low' },
  { value: 'volume', label: 'Volume' },
  { value: 'rsi_14', label: 'RSI(14) — SMA' },
  { value: 'rsi_7', label: 'RSI(7) — SMA' },
  { value: 'rsi_21', label: 'RSI(21) — SMA' },
  { value: 'rsi_14_wilder', label: 'RSI(14) — Wilder' },
  { value: 'rsi_7_wilder', label: 'RSI(7) — Wilder' },
  { value: 'rsi_21_wilder', label: 'RSI(21) — Wilder' },
  { value: 'ema_20', label: 'EMA(20)' },
  { value: 'ema_50', label: 'EMA(50)' },
  { value: 'ema_100', label: 'EMA(100)' },
  { value: 'ema_200', label: 'EMA(200)' },
  { value: 'sma_20', label: 'SMA(20)' },
  { value: 'sma_50', label: 'SMA(50)' },
  { value: 'sma_200', label: 'SMA(200)' },
  { value: 'atr_14', label: 'ATR(14)' },
  { value: 'atr_20', label: 'ATR(20)' },
  { value: 'atr_14_avg', label: 'ATR(14) Promedio' },
]

const OPERATORS = ['<', '<=', '>', '>=', '==']

const COMPARE_OPTIONS = [
  { value: '', label: 'Valor fijo' },
  ...INDICATORS.map(i => ({ value: i.value, label: i.label }))
]

export default function ConditionBuilder({ conditions, onChange }) {
  function add() {
    onChange([...conditions, { indicator: 'rsi_14', operator: '<', value: 30, compare_to: '' }])
  }

  function remove(idx) {
    onChange(conditions.filter((_, i) => i !== idx))
  }

  function update(idx, field, val) {
    const next = conditions.map((c, i) => i === idx ? { ...c, [field]: val } : c)
    onChange(next)
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <label style={{ margin: 0 }}>Condiciones</label>
        <button className="btn-secondary" onClick={add} style={{ padding: '4px 12px', fontSize: 12 }}>
          + Agregar
        </button>
      </div>

      {conditions.length === 0 && (
        <div style={{ color: '#4A5568', fontFamily: 'JetBrains Mono', fontSize: 12, padding: '12px 0' }}>
          Sin condiciones. Agregá al menos una.
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {conditions.map((cond, idx) => (
          <div key={idx} style={{
            display: 'grid',
            gridTemplateColumns: '1fr auto 1fr auto',
            gap: 8, alignItems: 'center',
            background: '#161B24',
            border: '1px solid #2A3245',
            borderRadius: 6,
            padding: '10px 12px',
          }}>
            {/* Indicador izquierdo */}
            <select value={cond.indicator} onChange={e => update(idx, 'indicator', e.target.value)}>
              {INDICATORS.map(i => <option key={i.value} value={i.value}>{i.label}</option>)}
            </select>

            {/* Operador */}
            <select value={cond.operator} onChange={e => update(idx, 'operator', e.target.value)}
              style={{ width: 70 }}>
              {OPERATORS.map(op => <option key={op} value={op}>{op}</option>)}
            </select>

            {/* Lado derecho: valor o comparador */}
            <div style={{ display: 'flex', gap: 6 }}>
              <select
                value={cond.compare_to || ''}
                onChange={e => update(idx, 'compare_to', e.target.value)}
                style={{ width: '45%' }}
              >
                {COMPARE_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>

              {!cond.compare_to && (
                <input
                  type="number"
                  value={cond.value ?? ''}
                  onChange={e => update(idx, 'value', parseFloat(e.target.value))}
                  placeholder="30"
                  style={{ width: '55%' }}
                />
              )}
            </div>

            {/* Eliminar */}
            <button
              onClick={() => remove(idx)}
              style={{ background: 'transparent', color: '#F87171', border: 'none', fontSize: 16, padding: '0 4px' }}
            >×</button>
          </div>
        ))}
      </div>

      {conditions.length > 0 && (
        <div style={{
          marginTop: 12, padding: '8px 12px',
          background: '#0D0F14', borderRadius: 4,
          fontFamily: 'JetBrains Mono', fontSize: 12, color: '#8892A4'
        }}>
          {conditions.map((c, i) => (
            <span key={i}>
              {i > 0 && <span style={{ color: '#C8A96E', margin: '0 6px' }}>AND</span>}
              <span style={{ color: '#E2E8F0' }}>{c.indicator}</span>
              <span style={{ color: '#60A5FA', margin: '0 4px' }}>{c.operator}</span>
              {c.compare_to
                ? <span style={{ color: '#4ADE80' }}>{c.compare_to}</span>
                : <span style={{ color: '#C8A96E' }}>{c.value}</span>
              }
            </span>
          ))}
        </div>
      )}
    </div>
  )
}
