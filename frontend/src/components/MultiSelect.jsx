import React, { useEffect, useRef, useState } from 'react'

/**
 * Select de selección múltiple, colapsado por defecto (en vez de una lista
 * de checkboxes siempre visible). Cierra al hacer click afuera o con Escape.
 *
 * options: [{ value, label }]
 * selected: string[] (valores elegidos)
 * onChange: (nuevoArrayDeValores) => void
 */
export default function MultiSelect({ options, selected, onChange, placeholder = 'Seleccionar…', searchable = true }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const rootRef = useRef(null)

  useEffect(() => {
    function handleClickOutside(e) {
      if (rootRef.current && !rootRef.current.contains(e.target)) setOpen(false)
    }
    function handleEscape(e) {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [])

  function toggle(value) {
    onChange(selected.includes(value) ? selected.filter(v => v !== value) : [...selected, value])
  }

  function selectAll() { onChange(options.map(o => o.value)) }
  function clearAll() { onChange([]) }

  const filtered = query
    ? options.filter(o => o.label.toLowerCase().includes(query.toLowerCase()))
    : options

  const selectedLabels = options.filter(o => selected.includes(o.value)).map(o => o.label)

  return (
    <div ref={rootRef} style={{ position: 'relative', fontFamily: 'JetBrains Mono', fontSize: 12 }}>
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        style={{
          width: '100%', textAlign: 'left', display: 'flex', alignItems: 'center', gap: 6,
          background: '#0D0F14', border: `1px solid ${open ? '#C8A96E' : '#2A3245'}`,
          borderRadius: 6, padding: '7px 10px', color: selected.length ? '#E2E8F0' : '#4A5568',
          cursor: 'pointer', minHeight: 32,
        }}
      >
        <div style={{ flex: 1, display: 'flex', flexWrap: 'wrap', gap: 4, overflow: 'hidden' }}>
          {selected.length === 0 ? (
            <span>{placeholder}</span>
          ) : selected.length <= 3 ? (
            selectedLabels.map(l => (
              <span key={l} style={{
                background: '#1a2233', color: '#60A5FA', padding: '1px 7px',
                borderRadius: 3, fontSize: 11, whiteSpace: 'nowrap',
              }}>{l}</span>
            ))
          ) : (
            <span style={{ color: '#60A5FA' }}>{selected.length} seleccionados</span>
          )}
        </div>
        <span style={{ color: '#4A5568', fontSize: 10, flexShrink: 0 }}>{open ? '▲' : '▼'}</span>
      </button>

      {open && (
        <div style={{
          position: 'absolute', top: 'calc(100% + 4px)', left: 0, right: 0, zIndex: 50,
          background: '#161B24', border: '1px solid #2A3245', borderRadius: 6,
          boxShadow: '0 8px 24px rgba(0,0,0,0.4)', maxHeight: 280,
          display: 'flex', flexDirection: 'column', overflow: 'hidden',
        }}>
          {searchable && (
            <input
              autoFocus
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Buscar…"
              style={{
                margin: 8, padding: '5px 8px', background: '#0D0F14', border: '1px solid #2A3245',
                borderRadius: 4, color: '#E2E8F0', fontSize: 11.5, fontFamily: 'JetBrains Mono',
              }}
            />
          )}

          <div style={{ display: 'flex', gap: 10, padding: '0 10px 6px', borderBottom: '1px solid #1E2535' }}>
            <button type="button" onClick={selectAll}
              style={{ background: 'none', border: 'none', color: '#60A5FA', fontSize: 10.5, cursor: 'pointer', padding: 0 }}>
              Todos
            </button>
            <button type="button" onClick={clearAll}
              style={{ background: 'none', border: 'none', color: '#4A5568', fontSize: 10.5, cursor: 'pointer', padding: 0 }}>
              Ninguno
            </button>
          </div>

          <div style={{ overflow: 'auto', padding: 4 }}>
            {filtered.length === 0 ? (
              <div style={{ color: '#4A5568', fontSize: 11.5, padding: '8px 10px' }}>Sin resultados.</div>
            ) : (
              filtered.map(o => {
                const active = selected.includes(o.value)
                return (
                  <div
                    key={o.value}
                    onClick={() => toggle(o.value)}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px',
                      borderRadius: 4, cursor: 'pointer', fontSize: 12,
                      background: active ? '#1a2233' : 'transparent',
                      color: active ? '#60A5FA' : '#C9D1DB',
                    }}
                    onMouseEnter={e => { if (!active) e.currentTarget.style.background = '#1A2030' }}
                    onMouseLeave={e => { if (!active) e.currentTarget.style.background = 'transparent' }}
                  >
                    <span style={{
                      width: 14, height: 14, borderRadius: 3, flexShrink: 0,
                      border: `1px solid ${active ? '#60A5FA' : '#3A4358'}`,
                      background: active ? '#60A5FA' : 'transparent',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      fontSize: 10, color: '#0D0F14', lineHeight: 1,
                    }}>
                      {active ? '✓' : ''}
                    </span>
                    {o.label}
                  </div>
                )
              })
            )}
          </div>
        </div>
      )}
    </div>
  )
}
