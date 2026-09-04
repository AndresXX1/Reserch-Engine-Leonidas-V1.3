import React, { useEffect, useMemo, useRef, useState } from 'react'
import { createChart, CrosshairMode } from 'lightweight-charts'
import { api } from '../api'

const OVERLAY_PREFIXES = ['ema_', 'sma_']
const OSCILLATOR_PREFIXES = ['rsi_', 'atr_']

const PALETTES = {
  ema: ['#60A5FA', '#F59E0B', '#A78BFA', '#34D399'],
  sma: ['#F472B6', '#FBBF24', '#22D3EE'],
  rsi: ['#C8A96E', '#F97316'],
  atr: ['#8892A4'],
}

const isOverlay = (name) => OVERLAY_PREFIXES.some(p => name.startsWith(p))
const isOscillator = (name) => OSCILLATOR_PREFIXES.some(p => name.startsWith(p))

function colorFor(name, idx) {
  const family = name.split('_')[0]
  const palette = PALETTES[family] || ['#E2E8F0']
  return palette[idx % palette.length]
}

function fmtDateTime(epochSeconds) {
  if (epochSeconds == null) return '—'
  const d = new Date(epochSeconds * 1000)
  return d.toISOString().slice(0, 16).replace('T', ' ')
}

function conditionText(conditions) {
  return (conditions || []).map((c, i) => {
    const rhs = c.compare_to ?? c.value
    return `${i > 0 ? ' AND ' : ''}${c.indicator} ${c.operator} ${rhs}`
  }).join('')
}

function OutcomeChip({ label, value }) {
  if (value == null) {
    return (
      <div style={chipStyle}>
        <div style={chipLabel}>{label}</div>
        <div style={{ ...chipValue, color: '#4A5568' }}>—</div>
      </div>
    )
  }
  const positive = value >= 0
  return (
    <div style={chipStyle}>
      <div style={chipLabel}>{label}</div>
      <div style={{ ...chipValue, color: positive ? '#4ADE80' : '#F87171' }}>
        {positive ? '+' : ''}{value}%
      </div>
    </div>
  )
}

export default function ResearchChart({ research, assets, onClose }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(true)
  const [selectedEvent, setSelectedEvent] = useState(null)
  const [legend, setLegend] = useState(null)
  const [visibleCount, setVisibleCount] = useState('all')
  const [showHelp, setShowHelp] = useState(false)

  const mainElRef = useRef(null)
  const oscElRef = useRef(null)
  const mainChartRef = useRef(null)
  const oscChartRef = useRef(null)
  const candleSeriesRef = useRef(null)
  const lineSeriesRef = useRef(new Map())
  const barSecondsRef = useRef(3600)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    setData(null)
    setSelectedEvent(null)
    api.getResearchChart(research.id)
      .then(d => { if (!cancelled) setData(d) })
      .catch(e => { if (!cancelled) setError(e.message) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [research.id])

  const overlayNames = useMemo(() => (data?.indicator_names || []).filter(isOverlay), [data])
  const oscillatorNames = useMemo(() => (data?.indicator_names || []).filter(isOscillator), [data])

  const eventsByTime = useMemo(() => {
    const m = new Map()
    ;(data?.events || []).forEach(e => m.set(e.time, e))
    return m
  }, [data])

  useEffect(() => {
    if (!data || !mainElRef.current) return

    const commonOptions = {
      layout: { background: { color: '#0D0F14' }, textColor: '#8892A4', fontFamily: 'JetBrains Mono, monospace' },
      grid: { vertLines: { color: '#1A2030' }, horzLines: { color: '#1A2030' } },
      crosshair: { mode: CrosshairMode.Normal },
      timeScale: { borderColor: '#2A3245', timeVisible: true, secondsVisible: false },
      rightPriceScale: { borderColor: '#2A3245' },
    }

    const mainChart = createChart(mainElRef.current, {
      ...commonOptions,
      width: mainElRef.current.clientWidth,
      height: oscillatorNames.length ? 360 : 460,
    })
    mainChartRef.current = mainChart

    const candleSeries = mainChart.addCandlestickSeries({
      upColor: '#4ADE80', downColor: '#F87171',
      borderUpColor: '#4ADE80', borderDownColor: '#F87171',
      wickUpColor: '#4ADE80', wickDownColor: '#F87171',
    })
    candleSeries.setData(data.candles)
    candleSeriesRef.current = candleSeries

    lineSeriesRef.current.clear()
    overlayNames.forEach((name, idx) => {
      const line = mainChart.addLineSeries({
        color: colorFor(name, idx), lineWidth: 2, priceLineVisible: false, lastValueVisible: false,
      })
      line.setData(data.indicators[name] || [])
      lineSeriesRef.current.set(name, line)
    })

    candleSeries.setMarkers((data.events || []).map(e => ({
      time: e.time, position: 'aboveBar', color: '#C8A96E', shape: 'circle', size: 1,
    })))

    if (data.candles.length > 1) {
      barSecondsRef.current = data.candles[1].time - data.candles[0].time
    }
    mainChart.timeScale().fitContent()

    let oscChart = null
    if (oscillatorNames.length) {
      oscChart = createChart(oscElRef.current, {
        ...commonOptions,
        width: oscElRef.current.clientWidth,
        height: 140,
      })
      oscChartRef.current = oscChart

      oscillatorNames.forEach((name, idx) => {
        const line = oscChart.addLineSeries({
          color: colorFor(name, idx), lineWidth: 2, priceLineVisible: false, lastValueVisible: false,
        })
        line.setData(data.indicators[name] || [])
        lineSeriesRef.current.set(name, line)
        if (name.startsWith('rsi_')) {
          line.createPriceLine({ price: 70, color: '#F87171', lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: '70' })
          line.createPriceLine({ price: 30, color: '#4ADE80', lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: '30' })
        }
      })

      const sync = { locked: false }
      mainChart.timeScale().subscribeVisibleLogicalRangeChange(range => {
        if (sync.locked || !range) return
        sync.locked = true
        oscChart.timeScale().setVisibleLogicalRange(range)
        sync.locked = false
      })
      oscChart.timeScale().subscribeVisibleLogicalRangeChange(range => {
        if (sync.locked || !range) return
        sync.locked = true
        mainChart.timeScale().setVisibleLogicalRange(range)
        sync.locked = false
      })
    }

    mainChart.subscribeCrosshairMove(param => {
      if (!param.time || !param.seriesData) { setLegend(null); return }
      const bar = param.seriesData.get(candleSeries)
      if (!bar) { setLegend(null); return }
      const indicatorValues = {}
      lineSeriesRef.current.forEach((series, name) => {
        const point = param.seriesData.get(series)
        if (point) indicatorValues[name] = point.value
      })
      setLegend({ time: param.time, bar, indicatorValues, event: eventsByTime.get(param.time) || null })
    })

    mainChart.subscribeClick(param => {
      if (!param.time) return
      const ev = eventsByTime.get(param.time)
      if (ev) selectEvent(ev)
    })

    const handleResize = () => {
      if (mainElRef.current) mainChart.applyOptions({ width: mainElRef.current.clientWidth })
      if (oscChart && oscElRef.current) oscChart.applyOptions({ width: oscElRef.current.clientWidth })
    }
    window.addEventListener('resize', handleResize)

    return () => {
      window.removeEventListener('resize', handleResize)
      mainChart.remove()
      if (oscChart) oscChart.remove()
      mainChartRef.current = null
      oscChartRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, overlayNames, oscillatorNames])

  function applyVisibleCount(count) {
    const chart = mainChartRef.current
    if (!chart || !data) return
    if (count === 'all') {
      chart.timeScale().fitContent()
      return
    }
    const n = Number(count)
    const candles = data.candles
    const from = candles[Math.max(0, candles.length - n)].time
    const to = candles[candles.length - 1].time
    chart.timeScale().setVisibleRange({ from, to })
  }

  function handleVisibleCountChange(count) {
    setVisibleCount(count)
    setSelectedEvent(null)
    applyVisibleCount(count)
  }

  function selectEvent(ev) {
    setSelectedEvent(ev)
    const chart = mainChartRef.current
    if (!chart) return
    const pad = 20 * (barSecondsRef.current || 3600)
    chart.timeScale().setVisibleRange({ from: ev.time - pad, to: ev.time + pad })
  }

  function resetZoom() {
    mainChartRef.current?.timeScale().fitContent()
    setVisibleCount('all')
    setSelectedEvent(null)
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
        {/* Header */}
        <div style={{
          display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start',
          padding: '14px 20px', borderBottom: '1px solid #2A3245',
        }}>
          <div>
            <div style={{ fontFamily: 'JetBrains Mono', fontSize: 15, fontWeight: 700, color: '#E2E8F0' }}>
              {research.name}
            </div>
            <div style={{ fontFamily: 'JetBrains Mono', fontSize: 12, color: '#8892A4', marginTop: 4 }}>
              {assets?.find(a => a.id === research.asset_id)?.symbol || `Asset #${research.asset_id}`} · {research.timeframe} ·{' '}
              <span style={{ color: '#60A5FA' }}>{conditionText(research.conditions)}</span>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <select
              value={visibleCount}
              onChange={e => handleVisibleCountChange(e.target.value)}
              style={{
                fontFamily: 'JetBrains Mono', fontSize: 12, background: '#0D0F14',
                color: '#8892A4', border: '1px solid #2A3245', borderRadius: 4, padding: '5px 8px',
              }}
            >
              <option value="all">Todas las velas</option>
              <option value="100">Últimas 100</option>
              <option value="200">Últimas 200</option>
              <option value="500">Últimas 500</option>
            </select>
            <button
              onClick={() => setShowHelp(s => !s)}
              title="¿Qué significa cada cosa?"
              style={{
                fontFamily: 'JetBrains Mono', fontSize: 12, fontWeight: 700, width: 28, height: 28,
                borderRadius: '50%', border: '1px solid #2A3245',
                background: showHelp ? '#C8A96E' : '#0D0F14', color: showHelp ? '#0D0F14' : '#8892A4',
                cursor: 'pointer',
              }}
            >
              ?
            </button>
            {selectedEvent && (
              <button className="btn-danger" style={{ fontSize: 12, padding: '5px 12px' }} onClick={resetZoom}>
                Ver todo
              </button>
            )}
            <button className="btn-danger" style={{ fontSize: 12, padding: '5px 12px' }} onClick={onClose}>
              Cerrar ✕
            </button>
          </div>
        </div>

        {showHelp && <HelpPanel />}

        <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>
          {/* Chart column */}
          <div style={{ flex: 1, padding: 16, overflow: 'auto' }}>
            {loading && (
              <div style={{ color: '#4A5568', fontFamily: 'JetBrains Mono', padding: 40, textAlign: 'center' }}>
                Cargando dataset y recalculando indicadores…
              </div>
            )}
            {error && (
              <div style={{ color: '#F87171', fontFamily: 'JetBrains Mono', padding: 40, textAlign: 'center' }}>
                {error}
              </div>
            )}
            {data && (
              <>
                <div style={{ position: 'relative' }}>
                  <div ref={mainElRef} style={{ width: '100%', borderRadius: 6, overflow: 'hidden' }} />
                  {legend && (
                    <div style={legendBoxStyle}>
                      <div style={{ color: '#8892A4', marginBottom: 4 }}>{fmtDateTime(legend.time)}</div>
                      <div>
                        O <span style={{ color: '#E2E8F0' }}>{legend.bar.open}</span>{'  '}
                        H <span style={{ color: '#E2E8F0' }}>{legend.bar.high}</span>{'  '}
                        L <span style={{ color: '#E2E8F0' }}>{legend.bar.low}</span>{'  '}
                        C <span style={{ color: '#E2E8F0' }}>{legend.bar.close}</span>
                      </div>
                      {Object.entries(legend.indicatorValues).map(([name, val]) => (
                        <div key={name} style={{ color: colorFor(name, 0) }}>
                          {name} = {typeof val === 'number' ? val.toFixed(4) : val}
                        </div>
                      ))}
                      {legend.event && (
                        <div style={{ color: '#C8A96E', marginTop: 4, fontWeight: 700 }}>
                          ● evento detectado — click para inspeccionar
                        </div>
                      )}
                    </div>
                  )}
                </div>
                {oscillatorNames.length > 0 && (
                  <div ref={oscElRef} style={{ width: '100%', marginTop: 8, borderRadius: 6, overflow: 'hidden' }} />
                )}

                {(overlayNames.length > 0 || oscillatorNames.length > 0) && (
                  <div style={{ display: 'flex', gap: 16, marginTop: 10, fontFamily: 'JetBrains Mono', fontSize: 11 }}>
                    {[...overlayNames, ...oscillatorNames].map((name, i) => (
                      <div key={name} style={{ display: 'flex', alignItems: 'center', gap: 5, color: '#8892A4' }}>
                        <span style={{ width: 10, height: 2, background: colorFor(name, i), display: 'inline-block' }} />
                        {name}
                      </div>
                    ))}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5, color: '#8892A4' }}>
                      <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#C8A96E', display: 'inline-block' }} />
                      evento
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Sidebar: lista de eventos + detalle */}
          {data && (
            <div style={{ width: 300, borderLeft: '1px solid #2A3245', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
              <div style={{ padding: '12px 16px', borderBottom: '1px solid #2A3245', fontFamily: 'JetBrains Mono', fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#C8A96E' }}>
                Eventos ({data.events.length})
              </div>
              <div style={{ flex: selectedEvent ? '0 0 40%' : 1, overflow: 'auto', padding: 8 }}>
                {data.events.map(ev => (
                  <div
                    key={ev.index}
                    onClick={() => selectEvent(ev)}
                    style={{
                      padding: '8px 10px', borderRadius: 5, cursor: 'pointer', marginBottom: 4,
                      background: selectedEvent?.index === ev.index ? '#1E2535' : 'transparent',
                      border: `1px solid ${selectedEvent?.index === ev.index ? '#C8A96E' : 'transparent'}`,
                      fontFamily: 'JetBrains Mono', fontSize: 11.5, color: '#8892A4',
                    }}
                  >
                    {fmtDateTime(ev.time)}
                  </div>
                ))}
              </div>

              {selectedEvent && (
                <div style={{ borderTop: '1px solid #2A3245', padding: 16, overflow: 'auto' }}>
                  <div style={{ fontFamily: 'JetBrains Mono', fontSize: 12, fontWeight: 700, color: '#E2E8F0', marginBottom: 8 }}>
                    {fmtDateTime(selectedEvent.time)}
                  </div>
                  <div style={{ fontFamily: 'JetBrains Mono', fontSize: 11, color: '#8892A4', marginBottom: 10 }}>
                    O {selectedEvent.price.open} · H {selectedEvent.price.high} · L {selectedEvent.price.low} · C {selectedEvent.price.close}
                  </div>
                  {Object.entries(selectedEvent.indicator_values).map(([name, val]) => (
                    <div key={name} style={{ fontFamily: 'JetBrains Mono', fontSize: 11, color: colorFor(name, 0), marginBottom: 3 }}>
                      {name} = {val != null ? val.toFixed(4) : '—'}
                    </div>
                  ))}
                  <div style={{ marginTop: 12, marginBottom: 6, fontSize: 10, color: '#4A5568', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                    Resultado desde open[t+1]
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                    {['+1', '+5', '+10', '+20'].map(h => (
                      <OutcomeChip key={h} label={`${h} velas`} value={selectedEvent.outcomes[h]} />
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function HelpPanel() {
  // Secuencia de ejemplo: F,F,T,T,T,F,F,T,F  (T = la condición se cumple en esa vela)
  const mask = [false, false, true, true, true, false, false, true, false]
  const isEvent = (i) => mask[i] && (i === 0 || !mask[i - 1])
  const candleColors = ['#4ADE80', '#F87171', '#F87171', '#F87171', '#4ADE80', '#4ADE80', '#F87171', '#F87171', '#4ADE80']
  const w = 60, gap = 10, x0 = 30, baseY = 120

  return (
    <div style={{
      borderBottom: '1px solid #2A3245', padding: '16px 20px 20px', background: '#0B0D12',
    }}>
      <svg viewBox="0 0 640 190" style={{ width: '100%', maxWidth: 640, display: 'block', margin: '0 auto' }}>
        {mask.map((v, i) => {
          const cx = x0 + i * (w + gap)
          const h = 40 + (i % 3) * 10
          const bodyTop = baseY - h
          return (
            <g key={i}>
              <line x1={cx + w / 2} y1={bodyTop - 10} x2={cx + w / 2} y2={baseY + 10}
                stroke={candleColors[i]} strokeWidth="1.5" opacity="0.6" />
              <rect x={cx} y={bodyTop} width={w} height={h} fill={candleColors[i]} opacity="0.85" rx="2" />
              <text x={cx + w / 2} y={baseY + 28} textAnchor="middle" fontSize="11"
                fontFamily="JetBrains Mono" fill={v ? '#C8A96E' : '#4A5568'}>
                {v ? 'condición ✓' : '—'}
              </text>
              {isEvent(i) && (
                <g>
                  <circle cx={cx + w / 2} cy={bodyTop - 22} r="6" fill="#C8A96E" />
                  <text x={cx + w / 2} y={bodyTop - 32} textAnchor="middle" fontSize="11" fontWeight="700"
                    fontFamily="JetBrains Mono" fill="#C8A96E">evento</text>
                </g>
              )}
              {v && !isEvent(i) && (
                <text x={cx + w / 2} y={bodyTop - 14} textAnchor="middle" fontSize="9.5"
                  fontFamily="JetBrains Mono" fill="#4A5568">no marcada</text>
              )}
            </g>
          )
        })}
      </svg>

      <div style={{
        display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20, marginTop: 12,
        fontFamily: 'JetBrains Mono', fontSize: 12.5, color: '#8892A4', lineHeight: 1.6,
        maxWidth: 900, marginLeft: 'auto', marginRight: 'auto',
      }}>
        <div>
          <div style={{ color: '#C8A96E', fontWeight: 700, marginBottom: 4 }}>● Modo evento (el que usás)</div>
          Se marca <b style={{ color: '#E2E8F0' }}>solo la primera vela</b> de cada racha donde la
          condición pasa a cumplirse. Si la condición se mantiene varias velas seguidas (ej. EMA20
          se mantiene por debajo de EMA200 durante 6 velas), eso cuenta como <b>un solo evento</b>, no seis.
          Así no se infla el conteo repitiendo el mismo episodio de mercado.
        </div>
        <div>
          <div style={{ color: '#8892A4', fontWeight: 700, marginBottom: 4 }}>○ Modo ocurrencia (alternativa)</div>
          Marca <b style={{ color: '#E2E8F0' }}>todas</b> las velas donde la condición se cumple, sin
          importar si es continuación del mismo episodio. Útil para otro tipo de análisis, pero no es
          el que estás usando en tus investigaciones de RSI/EMA.
        </div>
      </div>

      <div style={{
        marginTop: 16, paddingTop: 14, borderTop: '1px solid #1E2535',
        fontFamily: 'JetBrains Mono', fontSize: 12.5, color: '#8892A4', lineHeight: 1.6,
        maxWidth: 900, marginLeft: 'auto', marginRight: 'auto',
      }}>
        <b style={{ color: '#60A5FA' }}>Sobre tu ejemplo de EMA20 &lt; EMA200:</b> el punto dorado marca
        únicamente el <i>momento del cruce</i> — la vela donde EMA20 pasó a estar por debajo de EMA200.
        No codifica si después hubo retroceso ni cuándo terminó. Eso es justo lo que te muestra el panel
        de la derecha al hacer click en un evento: los outcomes a <b>+1 / +5 / +10 / +20 velas</b> son el
        resultado del precio después de ese cruce — ahí es donde ves si, en promedio, el retroceso terminó
        y la tendencia principal continuó.
      </div>
    </div>
  )
}

const legendBoxStyle = {
  position: 'absolute', top: 8, left: 8, zIndex: 2,
  background: 'rgba(13,15,20,0.9)', border: '1px solid #2A3245', borderRadius: 5,
  padding: '8px 10px', fontFamily: 'JetBrains Mono', fontSize: 11, lineHeight: 1.6,
  pointerEvents: 'none',
}

const chipStyle = {
  background: '#0D0F14', border: '1px solid #2A3245', borderRadius: 5, padding: '6px 8px',
}
const chipLabel = { fontSize: 9, color: '#4A5568', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 2 }
const chipValue = { fontFamily: 'JetBrains Mono', fontSize: 13, fontWeight: 700 }
