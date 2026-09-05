import React from 'react'

/**
 * Grupo de botones tipo pastilla para elegir 1 de N opciones (reemplaza
 * radios/checkboxes sueltos para este tipo de selección chica y fija).
 * options: [{ value, label }]
 */
export default function SegmentedControl({ options, value, onChange }) {
  return (
    <div style={{ display: 'flex', gap: 4, fontFamily: 'JetBrains Mono', fontSize: 11.5 }}>
      {options.map(o => {
        const active = value === o.value
        return (
          <button
            key={o.value}
            type="button"
            onClick={() => onChange(o.value)}
            style={{
              flex: 1, padding: '6px 8px', borderRadius: 5, cursor: 'pointer',
              border: `1px solid ${active ? '#C8A96E' : '#2A3245'}`,
              background: active ? '#C8A96E' : '#0D0F14',
              color: active ? '#0D0F14' : '#8892A4',
              fontWeight: active ? 700 : 400,
            }}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}
