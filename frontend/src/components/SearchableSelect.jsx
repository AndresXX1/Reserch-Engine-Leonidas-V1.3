import React, { useEffect, useRef, useState } from 'react'

/**
 * Select de selección única, colapsado por defecto, con buscador — mismo
 * look & feel que MultiSelect pero para un solo valor. Cierra al elegir,
 * al hacer click afuera o con Escape.
 *
 * options: [{ value, label }]
 * value: string (valor elegido, o '' si no hay ninguno)
 * onChange: (nuevoValor) => void
 */
export default function SearchableSelect({ options, value, onChange, placeholder = 'Elegir…', searchable = true }) {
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

  useEffect(() => {
    if (open) setQuery('')
  }, [open])

  function select(v) {
    onChange(v)
    setOpen(false)
  }

  const filtered = query
    ? options.filter(o => o.label.toLowerCase().includes(query.toLowerCase()))
    : options

  const selectedLabel = options.find(o => o.value === value)?.label

  return (
    <div ref={rootRef} style={{ position: 'relative', fontFamily: 'JetBrains Mono', fontSize: 12 }}>
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        style={{
          width: '100%', textAlign: 'left', display: 'flex', alignItems: 'center', gap: 6,
          background: '#0D0F14', border: `1px solid ${open ? '#C8A96E' : '#2A3245'}`,
          borderRadius: 6, padding: '7px 10px', color: selectedLabel ? '#E2E8F0' : '#4A5568',
          cursor: 'pointer', minHeight: 32,
        }}
      >
        <div style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {selectedLabel || placeholder}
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

          <div style={{ overflow: 'auto', padding: 4 }}>
            {filtered.length === 0 ? (
              <div style={{ color: '#4A5568', fontSize: 11.5, padding: '8px 10px' }}>Sin resultados.</div>
            ) : (
              filtered.map(o => {
                const active = o.value === value
                return (
                  <div
                    key={o.value}
                    onClick={() => select(o.value)}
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
                      width: 14, height: 14, borderRadius: '50%', flexShrink: 0,
                      border: `1px solid ${active ? '#60A5FA' : '#3A4358'}`,
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                    }}>
                      {active && <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#60A5FA' }} />}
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