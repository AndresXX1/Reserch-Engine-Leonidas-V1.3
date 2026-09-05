import React, { useState, useEffect } from 'react'
import { api } from '../api'

const TIMEFRAMES = ['M1', 'M5', 'M15', 'M30', 'H1', 'H4', 'D1', 'W1']

export default function MT5Panel({ onImported }) {
  const [status, setStatus] = useState(null)
  const [statusLoading, setStatusLoading] = useState(true)
  const [symbols, setSymbols] = useState([])
  const [search, setSearch] = useState('')
  const [searchLoading, setSearchLoading] = useState(false)
  const [selected, setSelected] = useState(null)
  const [timeframe, setTimeframe] = useState('H1')
  const [mode, setMode] = useState('bars')  // 'bars' | 'dates'
  const [bars, setBars] = useState(5000)
  const [dateFrom, setDateFrom] = useState('2022-01-01')
  const [dateTo, setDateTo] = useState('2024-12-31')
  const [downloading, setDownloading] = useState(false)
  const [result, setResult] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => { checkStatus() }, [])

  async function checkStatus() {
    setStatusLoading(true)
    try {
      const s = await api.mt5Status()
      setStatus(s)
    } catch {
      setStatus({ available: false, error: 'Error al contactar el backend.' })
    } finally {
      setStatusLoading(false)
    }
  }

  async function searchSymbols() {
    setSearchLoading(true)
    setSymbols([])
    try {
      const results = await api.mt5Symbols(search)
      setSymbols(results)
      if (results.length === 0) setError('No se encontraron símbolos. Verificá que MT5 esté abierto.')
      else setError(null)
    } catch (e) {
      setError(e.message)
    } finally {
      setSearchLoading(false)
    }
  }

  async function handleDownload() {
    if (!selected) return setError('Seleccioná un símbolo primero.')
    setDownloading(true)
    setResult(null)
    setError(null)
    try {
      const payload = {
        symbol: selected.name,
        timeframe,
        bars: parseInt(bars),
        date_from: mode === 'dates' ? dateFrom : null,
        date_to: mode === 'dates' ? dateTo : null,
      }
      const r = await api.mt5Download(payload)
      if (r.error) {
        setError(r.error)
      } else {
        setResult(r)
        if (onImported) onImported()
      }
    } catch (e) {
      setError(e.message)
    } finally {
      setDownloading(false)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>

      {/* Estado MT5 */}
      <div style={{
        background: '#161B24', border: '1px solid #2A3245',
        borderRadius: 8, padding: 16,
      }}>
        <div style={{
          fontFamily: 'JetBrains Mono', fontSize: 11, fontWeight: 700,
          letterSpacing: '0.12em', textTransform: 'uppercase',
          color: '#C8A96E', marginBottom: 12,
          borderBottom: '1px solid #2A3245', paddingBottom: 8
        }}>
          Estado de MetaTrader 5
        </div>

        {statusLoading ? (
          <div style={{ color: '#4A5568', fontFamily: 'JetBrains Mono', fontSize: 12 }}>
            Verificando conexión…
          </div>
        ) : status?.available ? (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20 }}>
            <StatusItem label="Terminal" value={status.terminal} color="#4ADE80" />
            <StatusItem label="Broker" value={status.broker} />
            <StatusItem label="Cuenta" value={status.account} />
            <StatusItem label="Servidor" value={status.server} />
            <StatusItem label="Moneda" value={status.currency} />
          </div>
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{ color: '#F87171', fontFamily: 'JetBrains Mono', fontSize: 13 }}>
              ✗ {status?.error || 'MT5 no disponible'}
            </div>
            <button className="btn-secondary" onClick={checkStatus}
              style={{ fontSize: 11, padding: '4px 10px' }}>
              Reintentar
            </button>
          </div>
        )}
      </div>

      {/* Buscar símbolo */}
      <div style={{
        background: '#161B24', border: '1px solid #2A3245',
        borderRadius: 8, padding: 16,
      }}>
        <div style={{
          fontFamily: 'JetBrains Mono', fontSize: 11, fontWeight: 700,
          letterSpacing: '0.12em', textTransform: 'uppercase',
          color: '#C8A96E', marginBottom: 12,
          borderBottom: '1px solid #2A3245', paddingBottom: 8
        }}>
          Buscar símbolo
        </div>

        <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && searchSymbols()}
            placeholder="EURUSD, XAUUSD, BTCUSD…"
            disabled={!status?.available}
          />
          <button className="btn-primary" onClick={searchSymbols}
            disabled={!status?.available || searchLoading}
            style={{ whiteSpace: 'nowrap' }}>
            {searchLoading ? '…' : 'Buscar'}
          </button>
        </div>

        {/* Resultados */}
        {symbols.length > 0 && (
          <div style={{
            maxHeight: 220, overflowY: 'auto',
            border: '1px solid #2A3245', borderRadius: 4,
          }}>
            {symbols.map(s => (
              <div key={s.name}
                onClick={() => setSelected(s)}
                style={{
                  display: 'flex', justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '8px 12px',
                  cursor: 'pointer',
                  background: selected?.name === s.name ? '#1E2535' : 'transparent',
                  borderBottom: '1px solid #1E2535',
                  transition: 'background 0.1s',
                }}
                onMouseEnter={e => { if (selected?.name !== s.name) e.currentTarget.style.background = '#161B24' }}
                onMouseLeave={e => { if (selected?.name !== s.name) e.currentTarget.style.background = 'transparent' }}
              >
                <div>
                  <span style={{ fontFamily: 'JetBrains Mono', fontWeight: 700, color: selected?.name === s.name ? '#C8A96E' : '#E2E8F0' }}>
                    {s.name}
                  </span>
                  <span style={{ marginLeft: 10, fontSize: 11, color: '#4A5568' }}>
                    {s.description}
                  </span>
                </div>
                <div style={{ fontSize: 11, color: '#4A5568', fontFamily: 'JetBrains Mono' }}>
                  spread: {s.spread}
                </div>
              </div>
            ))}
          </div>
        )}

        {selected && (
          <div style={{
            marginTop: 8, padding: '6px 12px',
            background: '#0D0F14', borderRadius: 4,
            fontFamily: 'JetBrains Mono', fontSize: 12,
            color: '#4ADE80'
          }}>
            ✓ Seleccionado: <strong>{selected.name}</strong> — {selected.description}
          </div>
        )}
      </div>

      {/* Configurar descarga */}
      <div style={{
        background: '#161B24', border: '1px solid #2A3245',
        borderRadius: 8, padding: 16,
      }}>
        <div style={{
          fontFamily: 'JetBrains Mono', fontSize: 11, fontWeight: 700,
          letterSpacing: '0.12em', textTransform: 'uppercase',
          color: '#C8A96E', marginBottom: 12,
          borderBottom: '1px solid #2A3245', paddingBottom: 8
        }}>
          Configurar descarga
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
          <div>
            <label>Temporalidad</label>
            <select value={timeframe} onChange={e => setTimeframe(e.target.value)}>
              {TIMEFRAMES.map(t => <option key={t}>{t}</option>)}
            </select>
          </div>
          <div>
            <label>Modo</label>
            <select value={mode} onChange={e => setMode(e.target.value)}>
              <option value="bars">Cantidad de velas</option>
              <option value="dates">Rango de fechas</option>
            </select>
          </div>
        </div>

        {mode === 'bars' ? (
          <div style={{ marginBottom: 12 }}>
            <label>Cantidad de velas</label>
            <input type="number" value={bars} onChange={e => setBars(e.target.value)}
              min={100} max={100000} />
            <div style={{ marginTop: 4, fontSize: 11, color: '#4A5568', fontFamily: 'JetBrains Mono' }}>
              {bars} velas en {timeframe} ≈{' '}
              {timeframe === 'M1' ? `${Math.round(bars / 1440)} días` :
               timeframe === 'M5' ? `${Math.round(bars / 288)} días` :
               timeframe === 'M15' ? `${Math.round(bars / 96)} días` :
               timeframe === 'M30' ? `${Math.round(bars / 48)} días` :
               timeframe === 'H1' ? `${Math.round(bars / 24)} días` :
               timeframe === 'H4' ? `${Math.round(bars / 6)} días` :
               timeframe === 'D1' ? `${bars} días` :
               `${Math.round(bars / 52)} años`}
            </div>
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
            <div>
              <label>Desde</label>
              <input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} />
            </div>
            <div>
              <label>Hasta</label>
              <input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)} />
            </div>
          </div>
        )}

        {error && (
          <div style={{ marginBottom: 12, padding: '8px 12px', background: '#1a0a0a',
            border: '1px solid #4a1a1a', borderRadius: 4,
            color: '#F87171', fontSize: 13, fontFamily: 'JetBrains Mono' }}>
            {error}
          </div>
        )}

        {result && (
          <div style={{ marginBottom: 12, padding: '10px 14px', background: '#0a1a0a',
            border: '1px solid #1a4a1a', borderRadius: 4 }}>
            <div style={{ color: '#4ADE80', fontFamily: 'JetBrains Mono', fontSize: 13, marginBottom: 4 }}>
              ✓ Descarga completada
            </div>
            <div style={{ display: 'flex', gap: 20, fontSize: 12, fontFamily: 'JetBrains Mono', color: '#8892A4' }}>
              <span><span style={{ color: '#C8A96E' }}>{result.candles_imported.toLocaleString()}</span> velas</span>
              <span>{result.from?.slice(0, 10)} → {result.to?.slice(0, 10)}</span>
              <span>{result.broker}</span>
            </div>
            {result.spread_captured && (
              <div style={{ marginTop: 6, fontSize: 11, fontFamily: 'JetBrains Mono', color: '#4A5568' }}>
                ✓ Spread y point capturados (point: {result.point}) — listo para usar con el modelo de riesgo.
              </div>
            )}
          </div>
        )}

        <button className="btn-primary" onClick={handleDownload}
          disabled={!selected || !status?.available || downloading}
          style={{ width: '100%', padding: 10 }}>
          {downloading ? 'Descargando desde MT5…' : `↓ Descargar ${selected?.name || 'símbolo'} ${timeframe}`}
        </button>
      </div>
    </div>
  )
}

function StatusItem({ label, value, color }) {
  return (
    <div>
      <div style={{ fontSize: 10, color: '#4A5568', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 2 }}>
        {label}
      </div>
      <div style={{ fontFamily: 'JetBrains Mono', fontSize: 13, color: color || '#E2E8F0' }}>
        {value || '—'}
      </div>
    </div>
  )
}
