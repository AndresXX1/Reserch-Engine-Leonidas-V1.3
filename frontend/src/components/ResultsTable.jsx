import React from 'react'

function HeatBar({ value, max = 100, color = '#4ADE80' }) {
  const pct = Math.min(Math.abs(value), max) / max * 100
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <div style={{
        flex: 1, height: 4, background: '#1E2535', borderRadius: 2, overflow: 'hidden'
      }}>
        <div style={{
          width: `${pct}%`, height: '100%',
          background: color, borderRadius: 2,
          transition: 'width 0.4s ease'
        }} />
      </div>
      <span style={{ fontFamily: 'JetBrains Mono', fontSize: 12, minWidth: 48, textAlign: 'right' }}>
        {value > 0 ? '+' : ''}{value}%
      </span>
    </div>
  )
}

function SignificanceBadge({ significance }) {
  if (!significance) return null
  const { significant, insufficient_sample } = significance
  if (insufficient_sample) {
    return (
      <span style={{
        fontFamily: 'JetBrains Mono', fontSize: 9.5, padding: '2px 6px', borderRadius: 3,
        background: '#1a1508', border: '1px solid #4a3a1a', color: '#D4A73B',
      }} title="Menos de 30 casos: el test estadístico tiene poco poder, tratar el resultado con cautela.">
        n bajo
      </span>
    )
  }
  return (
    <span style={{
      fontFamily: 'JetBrains Mono', fontSize: 9.5, padding: '2px 6px', borderRadius: 3,
      background: significant ? '#0a1a0a' : '#12141c',
      border: `1px solid ${significant ? '#1a4a1a' : '#2A3245'}`,
      color: significant ? '#4ADE80' : '#6B7280',
    }} title={`p(retorno)=${significance.p_value_mean_return} · p(%positivo)=${significance.p_value_positive_pct}`}>
      {significant ? 'significativo' : 'no significativo'}
    </span>
  )
}

export default function ResultsTable({ outcomes, occurrences, totalOccurrences, mode }) {
  if (!outcomes) return null
  const horizons = Object.keys(outcomes)
  const hasBaseline = horizons.some(h => outcomes[h]?.baseline)

  return (
    <div style={{ overflowX: 'auto' }}>
      <div style={{ marginBottom: 12, display: 'flex', gap: 24, alignItems: 'flex-end' }}>
        <div>
          <div style={{ fontFamily: 'JetBrains Mono', color: '#C8A96E', fontSize: 22, fontWeight: 700, lineHeight: 1 }}>
            {occurrences}
          </div>
          <div style={{ color: '#8892A4', fontSize: 11, marginTop: 3 }}>
            {mode === 'event' ? 'eventos independientes' : 'ocurrencias'}
          </div>
        </div>
        {mode === 'event' && totalOccurrences && totalOccurrences !== occurrences && (
          <div>
            <div style={{ fontFamily: 'JetBrains Mono', color: '#4A5568', fontSize: 16, fontWeight: 700, lineHeight: 1 }}>
              {totalOccurrences}
            </div>
            <div style={{ color: '#4A5568', fontSize: 11, marginTop: 3 }}>velas con condición activa</div>
          </div>
        )}
        <div style={{ marginLeft: 'auto', padding: '4px 10px', borderRadius: 4,
          background: mode === 'event' ? '#0a1a0a' : '#1a0a0a',
          border: `1px solid ${mode === 'event' ? '#1a4a1a' : '#4a1a1a'}`,
          fontSize: 11, fontFamily: 'JetBrains Mono',
          color: mode === 'event' ? '#4ADE80' : '#F87171' }}>
          {mode === 'event' ? '✓ Modo evento' : '⚠ Modo ocurrencia'}
        </div>
      </div>

      {hasBaseline && (
        <div style={{ marginBottom: 10, fontSize: 10.5, color: '#4A5568', fontFamily: 'JetBrains Mono' }}>
          "Base" = qué pasa en promedio entrando en cualquier vela del mismo activo/período (sin la condición) — el punto de comparación para saber si la condición aporta algo real. "Lift" = condición − base.
        </div>
      )}

      <table style={{ width: '100%', borderCollapse: 'collapse', fontFamily: 'JetBrains Mono', fontSize: 13 }}>
        <thead>
          <tr style={{ borderBottom: '1px solid #2A3245' }}>
            <th style={th}>Métrica</th>
            {horizons.map(h => (
              <th key={h} style={{ ...th, color: '#C8A96E' }}>{h} velas</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {[
            { key: 'cases', label: 'Casos válidos', format: v => v },
            { key: 'positive_pct', label: '% Positivo', format: (v, o) => (
              <div>
                <HeatBar value={v} max={100} color='#4ADE80' />
                {o?.significance?.ci_positive_pct_low != null && (
                  <div style={{ fontSize: 9.5, color: '#4A5568', marginTop: 2 }}>
                    IC95%: [{o.significance.ci_positive_pct_low}%, {o.significance.ci_positive_pct_high}%]
                  </div>
                )}
              </div>
            )},
            { key: 'negative_pct', label: '% Negativo', format: v => (
              <HeatBar value={v} max={100} color='#F87171' />
            )},
            { key: 'mean_return', label: 'Retorno medio', format: v => (
              <span style={{ color: v >= 0 ? '#4ADE80' : '#F87171' }}>
                {v > 0 ? '+' : ''}{v}%
              </span>
            )},
            { key: 'median_return', label: 'Mediana', format: v => (
              <span style={{ color: v >= 0 ? '#4ADE80' : '#F87171' }}>
                {v > 0 ? '+' : ''}{v}%
              </span>
            )},
            { key: 'best_case', label: 'Mejor caso', format: v => (
              <span style={{ color: '#4ADE80' }}>+{v}%</span>
            )},
            { key: 'worst_case', label: 'Peor caso', format: v => (
              <span style={{ color: '#F87171' }}>{v}%</span>
            )},
            { key: 'mfe_avg', label: 'MFE promedio', format: v => v != null ? (
              <span style={{ color: '#4ADE80' }}>+{v}%</span>
            ) : '—' },
            { key: 'mae_avg', label: 'MAE promedio', format: v => v != null ? (
              <span style={{ color: '#F87171' }}>{v}%</span>
            ) : '—' },
            { key: 'std_dev', label: 'Desv. estándar', format: v => `±${v}%` },
          ].map(row => (
            <tr key={row.key} style={{ borderBottom: '1px solid #1E2535' }}>
              <td style={{ ...td, color: '#8892A4', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                {row.label}
              </td>
              {horizons.map(h => (
                <td key={h} style={td}>
                  {outcomes[h]?.cases === 0 ? (
                    <span style={{ color: '#4A5568' }}>—</span>
                  ) : (
                    outcomes[h]?.[row.key] != null ? row.format(outcomes[h][row.key], outcomes[h]) : '—'
                  )}
                </td>
              ))}
            </tr>
          ))}

          {hasBaseline && (
            <>
              <tr>
                <td colSpan={horizons.length + 1} style={{ padding: '10px 16px 4px', fontSize: 10, color: '#4A5568', textTransform: 'uppercase', letterSpacing: '0.08em', borderTop: '1px solid #2A3245' }}>
                  vs. baseline (sin condición)
                </td>
              </tr>
              <tr style={{ borderBottom: '1px solid #1E2535' }}>
                <td style={{ ...td, color: '#8892A4', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  Base: % positivo
                </td>
                {horizons.map(h => (
                  <td key={h} style={{ ...td, color: '#6B7280' }}>
                    {outcomes[h]?.baseline ? `${outcomes[h].baseline.positive_pct}%` : '—'}
                  </td>
                ))}
              </tr>
              <tr style={{ borderBottom: '1px solid #1E2535' }}>
                <td style={{ ...td, color: '#8892A4', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  Base: retorno medio
                </td>
                {horizons.map(h => (
                  <td key={h} style={{ ...td, color: '#6B7280' }}>
                    {outcomes[h]?.baseline ? `${outcomes[h].baseline.mean_return > 0 ? '+' : ''}${outcomes[h].baseline.mean_return}%` : '—'}
                  </td>
                ))}
              </tr>
              <tr style={{ borderBottom: '1px solid #1E2535' }}>
                <td style={{ ...td, color: '#8892A4', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  Lift (retorno medio)
                </td>
                {horizons.map(h => {
                  const v = outcomes[h]?.lift_mean_return
                  return (
                    <td key={h} style={td}>
                      {v != null ? (
                        <span style={{ color: v >= 0 ? '#4ADE80' : '#F87171', fontWeight: 700 }}>
                          {v > 0 ? '+' : ''}{v}%
                        </span>
                      ) : '—'}
                    </td>
                  )
                })}
              </tr>
              <tr style={{ borderBottom: '1px solid #1E2535' }}>
                <td style={{ ...td, color: '#8892A4', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  Significancia
                </td>
                {horizons.map(h => (
                  <td key={h} style={td}>
                    <SignificanceBadge significance={outcomes[h]?.significance} />
                  </td>
                ))}
              </tr>
            </>
          )}
        </tbody>
      </table>
    </div>
  )
}

const th = {
  textAlign: 'left', padding: '10px 16px',
  fontWeight: 600, fontSize: 11,
  textTransform: 'uppercase', letterSpacing: '0.08em',
  color: '#8892A4'
}

const td = {
  padding: '10px 16px',
  verticalAlign: 'middle',
}
