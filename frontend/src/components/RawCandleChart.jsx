import React, { useEffect, useRef, useState } from 'react'
import { createChart, CrosshairMode } from 'lightweight-charts'
import { api } from '../api'

export default function RawCandleChart({ asset, timeframe, onClose }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(true)
  const [visibleCount, setVisibleCount] = useState('all')

  const elRef = useRef(null)
  const chartRef = useRef(null)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    api.getAssetChart(asset.id, timeframe)
      .then(d => { if (!cancelled) setData(d) })
      .catch(e => { if (!cancelled) setError(e.message) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [asset.id, timeframe])

  useEffect(() => {
    if (!data || !elRef.current) return

    const chart = createChart(elRef.current, {
      layout: { background: { color: '#0D0F14' }, textColor: '#8892A4', fontFamily: 'JetBrains Mono, monospace' },
      grid: { vertLines: { color: '#1A2030' }, horzLines: { color: '#1A2030' } },
      crosshair: { mode: CrosshairMode.Normal },
      timeScale: { borderColor: '#2A3245', timeVisible: true, secondsVisible: false },
      rightPriceScale: { borderColor: '#2A3245' },
      width: elRef.current.clientWidth,
      height: elRef.current.clientHeight,
    })
    chartRef.current = chart

    const candleSeries = chart.addCandlestickSeries({
      upColor: '#4ADE80', downColor: '#F87171',
      borderUpColor: '#4ADE80', borderDownColor: '#F87171',
      wickUpColor: '#4ADE80', wickDownColor: '#F87171',
    })
    candleSeries.setData(data.candles)
    chart.timeScale().fitContent()

    const handleResize = () => {
      if (elRef.current) chart.applyOptions({ width: elRef.current.clientWidth, height: elRef.current.clientHeight })
    }
    window.addEventListener('resize', handleResize)

    return () => {
      window.removeEventListener('resize', handleResize)
      chart.remove()
      chartRef.current = null
    }
  }, [data])

  function applyVisibleCount(count) {
    setVisibleCount(count)
    const chart = chartRef.current
    if (!chart || !data) return
    if (count === 'all') { chart.timeScale().fitContent(); return }
    const n = Number(count)
    const candles = data.candles
    if (candles.length === 0) return
    const from = candles[Math.max(0, candles.length - n)].time
    const to = candles[candles.length - 1].time
    chart.timeScale().setVisibleRange({ from, to })
  }

  return (
    <div style={{
      position: 'fixed', inset: 0, background: 'rgba(5,7,10,0.85)',
      display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 20,
    }}>
      <div style={{
        background: '#0D0F14', border: '1px solid #2A3245', borderRadius: 10,
        width: '100%', maxWidth: 1240, height: '92vh', display: 'flex', flexDirection: 'column', overflow: 'hidden',
      }}>
        <div style={{
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          padding: '14px 20px', borderBottom: '1px solid #2A3245',
        }}>
          <div>
            <div style={{ fontFamily: 'JetBrains Mono', fontSize: 15, fontWeight: 700, color: '#E2E8F0' }}>
              {asset.symbol} · {timeframe}
            </div>
            <div style={{ fontFamily: 'JetBrains Mono', fontSize: 12, color: '#8892A4', marginTop: 4 }}>
              {data ? `${data.candles.length} velas descargadas` : 'Cargando…'}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <select
              value={visibleCount}
              onChange={e => applyVisibleCount(e.target.value)}
              style={{
                fontFamily: 'JetBrains Mono', fontSize: 12, background: '#0D0F14',
                color: '#8892A4', border: '1px solid #2A3245', borderRadius: 4, padding: '5px 8px',
              }}
            >
              <option value="all">Todas las velas</option>
              <option value="200">Últimas 200</option>
              <option value="500">Últimas 500</option>
              <option value="2000">Últimas 2000</option>
            </select>
            <button className="btn-danger" style={{ fontSize: 12, padding: '5px 12px' }} onClick={onClose}>
              Cerrar ✕
            </button>
          </div>
        </div>

        <div style={{ flex: 1, position: 'relative', padding: '8px 16px 16px' }}>
          {loading && (
            <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: '#4A5568', fontFamily: 'JetBrains Mono' }}>
              Cargando velas…
            </div>
          )}
          {error && (
            <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: '#F87171', fontFamily: 'JetBrains Mono', fontSize: 13 }}>
              {error}
            </div>
          )}
          {data && data.candles.length === 0 && (
            <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: '#4A5568', fontFamily: 'JetBrains Mono', fontSize: 13 }}>
              No hay velas para este activo/timeframe.
            </div>
          )}
          <div ref={elRef} style={{ width: '100%', height: '100%' }} />
        </div>
      </div>
    </div>
  )
}
