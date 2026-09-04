import React, { useEffect, useState } from 'react'
import { api } from '../api'

function StatusBadge({ status }) {
  if (!status) return null
  const ok = status === 'ok'
  return (
    <span style={{
      fontFamily: 'JetBrains Mono', fontSize: 10, fontWeight: 700,
      padding: '2px 8px', borderRadius: 3, letterSpacing: '0.05em',
      background: ok ? '#0a1a0a' : '#1a0a0a',
      border: `1px solid ${ok ? '#1a4a1a' : '#4a1a1a'}`,
      color: ok ? '#4ADE80' : '#F87171',
    }}>
      {ok ? 'OK' : 'HAY PROBLEMAS'}
    </span>
  )
}

function VerifyResult({ result }) {
  if (!result) return null
  if (result.total_candles === 0) {
    return <div style={{ color: '#4A5568', fontSize: 11, marginTop: 6 }}>Sin velas.</div>
  }
  return (
    <div style={{ marginTop: 8, padding: 10, background: '#0D0F14', borderRadius: 6, border: '1px solid #2A3245' }}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 6 }}>
        <StatusBadge status={result.status} />
        <span style={{ color: '#8892A4', fontSize: 11, fontFamily: 'JetBrains Mono' }}>
          {result.total_candles} velas reales en la base (desde/hasta {result.from?.slice(0, 10)} → {result.to?.slice(0, 10)})
        </span>
      </div>
      <div style={{ display: 'flex', gap: 16, fontSize: 11, fontFamily: 'JetBrains Mono', color: '#8892A4' }}>
        <span>Duplicados: <b style={{ color: result.duplicate_timestamps > 0 ? '#F87171' : '#4ADE80' }}>{result.duplicate_timestamps}</b></span>
        <span>OHLC inválido: <b style={{ color: result.bad_ohlc_candles > 0 ? '#F87171' : '#4ADE80' }}>{result.bad_ohlc_candles}</b></span>
        <span>Huecos anómalos: <b style={{ color: result.gaps_count > 0 ? '#F87171' : '#4ADE80' }}>{result.gaps_count}</b>
          {result.gaps_count > 0 && ` (~${result.estimated_missing_candles} velas faltantes est.)`}
        </span>
      </div>
      {result.gaps?.length > 0 && (
        <div style={{ marginTop: 8 }}>
          <div style={{ color: '#F87171', fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 4 }}>
            Huecos anómalos reales (revisar — no explicados por fin de semana ni feriado corto)
          </div>
          <div style={{ maxHeight: 120, overflow: 'auto' }}>
            {result.gaps.map((g, i) => (
              <div key={i} style={{ fontSize: 10.5, fontFamily: 'JetBrains Mono', color: '#F87171', padding: '2px 0' }}>
                {g.from.replace('T', ' ')} → {g.to.replace('T', ' ')} · {g.hours}hs · ~{g.estimated_missing_candles} velas
              </div>
            ))}
          </div>
        </div>
      )}
      {result.possible_holiday_gaps?.length > 0 && (
        <div style={{ marginTop: 8 }}>
          <div style={{ color: '#4A5568', fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 4 }}>
            Huecos cortos en semana ({result.possible_holiday_gaps_count}) — probable feriado o baja liquidez, no cuenta como problema
          </div>
          <div style={{ maxHeight: 100, overflow: 'auto' }}>
            {result.possible_holiday_gaps.map((g, i) => (
              <div key={i} style={{ fontSize: 10.5, fontFamily: 'JetBrains Mono', color: '#6B7280', padding: '2px 0' }}>
                {g.from.replace('T', ' ')} → {g.to.replace('T', ' ')} · {g.hours}hs · ~{g.estimated_missing_candles} velas
              </div>
            ))}
          </div>
        </div>
      )}
      <div style={{ color: '#4A5568', fontSize: 10, marginTop: 8, lineHeight: 1.4 }}>
        Los fines de semana y los cierres cortos aisladas (≤30hs, feriados típicos como Navidad/Año Nuevo o
        ventanas de baja liquidez) no cuentan como problema. Solo un salto largo en medio de la semana de
        trading se marca como huecos anómalos reales.
      </div>
    </div>
  )
}

export default function DataAssetCard({ asset, onOpenChart }) {
  const [summary, setSummary] = useState(null)
  const [loading, setLoading] = useState(true)
  const [verifying, setVerifying] = useState(null)   // timeframe siendo verificado
  const [verifyResults, setVerifyResults] = useState({})  // { timeframe: result }

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    api.getAssetSummary(asset.id)
      .then(d => { if (!cancelled) setSummary(d) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [asset.id])

  async function handleVerify(timeframe) {
    setVerifying(timeframe)
    try {
      const result = await api.verifyAssetData(asset.id, timeframe)
      setVerifyResults(v => ({ ...v, [timeframe]: result }))
    } catch (e) {
      setVerifyResults(v => ({ ...v, [timeframe]: { error: e.message } }))
    } finally {
      setVerifying(null)
    }
  }

  return (
    <div style={{
      padding: '10px 12px', background: '#0D0F14', borderRadius: 6,
      border: '1px solid #2A3245', fontFamily: 'JetBrains Mono', fontSize: 12,
    }}>
      <div style={{ color: '#C8A96E', fontWeight: 700, marginBottom: 6 }}>{asset.symbol}</div>

      {loading ? (
        <div style={{ color: '#4A5568', fontSize: 11 }}>Cargando…</div>
      ) : !summary || summary.candles === 0 ? (
        <div style={{ color: '#4A5568', fontSize: 11 }}>Sin datos descargados.</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {summary.by_timeframe.map(tf => (
            <div key={tf.timeframe} style={{ borderTop: '1px solid #1E2535', paddingTop: 6 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <span style={{ color: '#60A5FA', fontWeight: 700 }}>{tf.timeframe}</span>
                  <span style={{ color: '#4A5568', marginLeft: 8 }}>{tf.candles.toLocaleString()} velas</span>
                </div>
              </div>
              <div style={{ color: '#4A5568', fontSize: 10.5, marginTop: 2 }}>
                {tf.from.slice(0, 10)} → {tf.to.slice(0, 10)}
              </div>
              <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                <button
                  onClick={() => handleVerify(tf.timeframe)}
                  disabled={verifying === tf.timeframe}
                  style={{
                    fontFamily: 'JetBrains Mono', fontSize: 10.5, padding: '3px 8px', borderRadius: 4,
                    border: '1px solid #2A3245', background: 'transparent', color: '#8892A4', cursor: 'pointer',
                  }}>
                  {verifying === tf.timeframe ? 'Verificando…' : '✓ Verificar datos'}
                </button>
                <button
                  onClick={() => onOpenChart(asset, tf.timeframe)}
                  style={{
                    fontFamily: 'JetBrains Mono', fontSize: 10.5, padding: '3px 8px', borderRadius: 4,
                    border: '1px solid #2A3245', background: 'transparent', color: '#8892A4', cursor: 'pointer',
                  }}>
                  📈 Ver gráfico
                </button>
              </div>
              {verifyResults[tf.timeframe] && !verifyResults[tf.timeframe].error && (
                <VerifyResult result={verifyResults[tf.timeframe]} />
              )}
              {verifyResults[tf.timeframe]?.error && (
                <div style={{ color: '#F87171', fontSize: 11, marginTop: 6 }}>{verifyResults[tf.timeframe].error}</div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
