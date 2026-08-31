import React, { useState } from 'react'

const STEPS = [
  {
    tab: 'data',
    title: 'Paso 1 — Conectar MetaTrader 5',
    icon: '⬡',
    description: 'Leonidas toma los datos históricos directamente desde tu MT5 abierto. No necesitás exportar ni cargar archivos.',
    steps: [
      { label: 'Abrí MetaTrader 5', detail: 'Tiene que estar corriendo en tu PC con una cuenta activa (demo o real).' },
      { label: 'Verificá el estado', detail: 'En la pestaña "Datos" vas a ver el broker, cuenta y servidor detectados automáticamente.' },
      { label: 'Buscá el símbolo', detail: 'Escribí el nombre del par: EURUSD, XAUUSD, BTCUSD, etc. La lista viene del broker que tengas conectado en MT5.' },
      { label: 'Configurá la descarga', detail: 'Elegí la temporalidad (H1, D1, M15…) y cuántas velas querés. 5000 velas en H1 son aproximadamente 7 meses.' },
      { label: 'Descargá', detail: 'Leonidas guarda los datos en la base de datos local. Podés descargar varios símbolos y temporalidades.' },
    ],
    tip: 'Cada broker tiene nombres distintos para los símbolos. Si EURUSD no aparece, probá con EURUSDm o EURUSD.pro.',
  },
  {
    tab: 'research',
    title: 'Paso 2 — Definir condiciones',
    icon: '◈',
    description: 'Una condición es la pregunta que le hacés al histórico. Podés combinar múltiples condiciones con AND.',
    steps: [
      { label: 'Elegí el activo y temporalidad', detail: 'Tiene que coincidir con los datos que descargaste. Si bajaste EURUSD H1, seleccioná eso.' },
      { label: 'Definí el período', detail: 'El rango de fechas sobre el que Leonidas va a buscar. Más largo = más ocurrencias = más confianza estadística.' },
      { label: 'Seleccioná los horizontes', detail: 'Cuántas velas hacia el futuro querés medir. +1 es la vela siguiente, +10 son 10 velas después del evento.' },
      { label: 'Construí las condiciones', detail: 'Combinaciones posibles: RSI(14) < 30, Close > EMA(200), ATR(14) > ATR promedio. Podés agregar varias con AND.' },
    ],
    examples: [
      { label: 'Sobreventa simple', conditions: 'RSI(14) < 30' },
      { label: 'Sobreventa con tendencia', conditions: 'RSI(14) < 30  AND  Close > EMA(200)' },
      { label: 'Alta volatilidad', conditions: 'ATR(14) > ATR(14) Promedio' },
      { label: 'Cruce de medias', conditions: 'Close > EMA(20)  AND  Close < EMA(50)' },
    ],
    tip: 'Comenzá con una sola condición. Luego agregás filtros y comparás si mejoran o empeoran los resultados.',
  },
  {
    tab: 'research',
    title: 'Paso 3 — Interpretar los resultados',
    icon: '▦',
    description: 'Leonidas muestra qué ocurrió históricamente cada vez que se cumplieron tus condiciones. No predice — mide.',
    metrics: [
      { name: '% Positivo / Negativo', detail: 'De todas las ocurrencias, en qué porcentaje el precio subió o bajó en ese horizonte.' },
      { name: 'Retorno medio', detail: 'Promedio de todos los retornos. Sensible a casos extremos.' },
      { name: 'Mediana', detail: 'El retorno del caso del medio. Más representativa que el promedio si hay valores extremos.' },
      { name: 'MFE (Max Favorable)', detail: 'El máximo movimiento a favor que tuvo el precio en esas velas. Cuánto "espacio" hubo disponible.' },
      { name: 'MAE (Max Adverso)', detail: 'El máximo movimiento en contra. Cuánto "riesgo" enfrentó la posición antes de resolverse.' },
      { name: 'Mejor / Peor caso', detail: 'Los extremos absolutos. Útil para entender la dispersión real de resultados.' },
    ],
    tip: '% positivo alto no significa que la condición sea rentable. También importa cuánto gana cuando gana vs cuánto pierde cuando pierde.',
  },
  {
    tab: 'history',
    title: 'Paso 4 — Comparar y explorar',
    icon: '⊞',
    description: 'El valor real de Leonidas está en comparar versiones de una misma idea.',
    steps: [
      { label: 'Ejecutá variaciones', detail: 'Probá RSI < 30, luego RSI < 25, luego RSI < 20. Guardá cada una con un nombre distinto.' },
      { label: 'Compará en el historial', detail: 'En la pestaña Historial podés ver todas tus investigaciones y seleccionar cualquiera para revisar sus resultados.' },
      { label: 'Agregá filtros', detail: 'Si RSI < 30 tiene 2000 ocurrencias, probá agregar Close > EMA(200) y fijate si los 900 casos restantes tienen mejor tasa de éxito.' },
      { label: 'Cambiá el horizonte', detail: 'Una condición puede ser débil a 1 vela pero fuerte a 10 velas. Explorá todos los horizontes.' },
    ],
    tip: 'Cuantas más ocurrencias tiene una condición, más confianza podés tener en las estadísticas. Con menos de 30 casos los números son poco confiables.',
  },
]

export default function ProductTour({ onClose }) {
  const [step, setStep] = useState(0)
  const current = STEPS[step]

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 1000,
      background: 'rgba(0,0,0,0.85)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      padding: 24,
    }}>
      <div style={{
        background: '#161B24', border: '1px solid #2A3245',
        borderRadius: 12, maxWidth: 640, width: '100%',
        maxHeight: '90vh', overflow: 'auto',
        boxShadow: '0 24px 80px rgba(0,0,0,0.6)',
      }}>
        {/* Header */}
        <div style={{
          padding: '20px 24px 16px',
          borderBottom: '1px solid #2A3245',
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <span style={{ fontFamily: 'JetBrains Mono', fontSize: 20, color: '#C8A96E' }}>
              {current.icon}
            </span>
            <span style={{ fontFamily: 'JetBrains Mono', fontSize: 13, fontWeight: 700, color: '#C8A96E' }}>
              LEONIDAS — Guía de uso
            </span>
          </div>
          <button onClick={onClose} style={{
            background: 'transparent', color: '#4A5568',
            border: '1px solid #2A3245', borderRadius: 4,
            padding: '4px 10px', fontSize: 12,
          }}>
            Cerrar
          </button>
        </div>

        {/* Progress */}
        <div style={{ display: 'flex', gap: 4, padding: '12px 24px 0' }}>
          {STEPS.map((_, i) => (
            <div key={i} onClick={() => setStep(i)} style={{
              flex: 1, height: 3, borderRadius: 2, cursor: 'pointer',
              background: i <= step ? '#C8A96E' : '#2A3245',
              transition: 'background 0.2s',
            }} />
          ))}
        </div>

        {/* Content */}
        <div style={{ padding: '20px 24px' }}>
          <h2 style={{
            fontFamily: 'JetBrains Mono', fontSize: 16, fontWeight: 700,
            color: '#E2E8F0', marginBottom: 8,
          }}>
            {current.title}
          </h2>
          <p style={{ color: '#8892A4', fontSize: 13, lineHeight: 1.7, marginBottom: 20 }}>
            {current.description}
          </p>

          {/* Steps list */}
          {current.steps && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 20 }}>
              {current.steps.map((s, i) => (
                <div key={i} style={{
                  display: 'flex', gap: 12, alignItems: 'flex-start',
                  padding: '10px 14px',
                  background: '#0D0F14', borderRadius: 6,
                  border: '1px solid #2A3245',
                }}>
                  <div style={{
                    fontFamily: 'JetBrains Mono', fontSize: 11, fontWeight: 700,
                    color: '#C8A96E', minWidth: 20, paddingTop: 1,
                  }}>
                    {i + 1}.
                  </div>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 3 }}>{s.label}</div>
                    <div style={{ color: '#8892A4', fontSize: 12, lineHeight: 1.6 }}>{s.detail}</div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Examples */}
          {current.examples && (
            <div style={{ marginBottom: 20 }}>
              <div style={{
                fontSize: 11, fontWeight: 700, letterSpacing: '0.08em',
                textTransform: 'uppercase', color: '#4A5568', marginBottom: 10,
              }}>
                Ejemplos de condiciones
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {current.examples.map((ex, i) => (
                  <div key={i} style={{
                    padding: '8px 14px', background: '#0D0F14',
                    borderRadius: 6, border: '1px solid #2A3245',
                  }}>
                    <div style={{ fontSize: 11, color: '#4A5568', marginBottom: 4 }}>{ex.label}</div>
                    <div style={{ fontFamily: 'JetBrains Mono', fontSize: 13, color: '#C8A96E' }}>
                      {ex.conditions}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Metrics */}
          {current.metrics && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 20 }}>
              {current.metrics.map((m, i) => (
                <div key={i} style={{
                  display: 'flex', gap: 12,
                  padding: '8px 14px', background: '#0D0F14',
                  borderRadius: 6, border: '1px solid #2A3245',
                }}>
                  <div style={{
                    fontFamily: 'JetBrains Mono', fontSize: 12,
                    color: '#C8A96E', minWidth: 140, flexShrink: 0,
                  }}>
                    {m.name}
                  </div>
                  <div style={{ color: '#8892A4', fontSize: 12, lineHeight: 1.6 }}>{m.detail}</div>
                </div>
              ))}
            </div>
          )}

          {/* Tip */}
          {current.tip && (
            <div style={{
              padding: '10px 14px',
              background: '#0D1A0D', border: '1px solid #1a4a1a',
              borderRadius: 6, fontSize: 12, color: '#4ADE80', lineHeight: 1.6,
            }}>
              <span style={{ fontWeight: 700 }}>💡 </span>{current.tip}
            </div>
          )}
        </div>

        {/* Footer nav */}
        <div style={{
          padding: '14px 24px',
          borderTop: '1px solid #2A3245',
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        }}>
          <div style={{ fontSize: 12, color: '#4A5568', fontFamily: 'JetBrains Mono' }}>
            {step + 1} / {STEPS.length}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            {step > 0 && (
              <button className="btn-secondary" onClick={() => setStep(s => s - 1)}
                style={{ fontSize: 12, padding: '6px 16px' }}>
                ← Anterior
              </button>
            )}
            {step < STEPS.length - 1 ? (
              <button className="btn-primary" onClick={() => setStep(s => s + 1)}
                style={{ fontSize: 12, padding: '6px 16px' }}>
                Siguiente →
              </button>
            ) : (
              <button className="btn-primary" onClick={onClose}
                style={{ fontSize: 12, padding: '6px 16px' }}>
                Empezar ✓
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
