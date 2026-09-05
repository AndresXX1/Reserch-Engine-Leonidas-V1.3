# Leonidas Research Engine — v1.0

> "No decirle al mercado qué debería hacer. Preguntarle qué hizo."

---

## Stack

| Capa | Tecnología |
|------|-----------|
| Backend | Python 3.10+ · FastAPI · SQLAlchemy |
| Base de datos | PostgreSQL |
| Frontend | React 18 · Vite · JavaScript |

---

## Instalación rápida

```bash
# 1. Clonar / posicionarse en el directorio
cd leonidas

# 2. Dar permisos de ejecución
chmod +x setup.sh run_backend.sh run_frontend.sh

# 3. Ejecutar setup (instala todo)
./setup.sh

# 4. Terminal 1 — Levantar backend
./run_backend.sh

# 5. Terminal 2 — Levantar frontend
./run_frontend.sh
```

Acceder a: http://localhost:5173

API docs (Swagger): http://localhost:8000/docs

---

## Flujo de uso

### 1. Importar datos históricos

En la pestaña **Datos**, importá un archivo CSV con el histórico de precios.

**Formato esperado:**

```csv
timestamp,open,high,low,close,volume
2020-01-02 00:00:00,1.12100,1.12250,1.11980,1.12150,5000
2020-01-02 01:00:00,1.12150,1.12300,1.12050,1.12200,4800
...
```

### 2. Crear una investigación

En la pestaña **Nueva Investigación**:

- Elegí el activo y temporalidad
- Definí el período (ej: 2020-01-01 → 2024-12-31)
- Seleccioná los horizontes (velas hacia el futuro a analizar)
- Construí las condiciones

**Ejemplos de condiciones:**

```
RSI(14) < 30
RSI(14) < 30 AND Close > EMA(200)
ATR(14) > ATR(14) Promedio
```

### 3. Analizar resultados

Los resultados muestran, para cada horizonte:

- **% Positivo / Negativo**: cuántas veces el precio subió/bajó
- **Retorno medio / mediana**: promedio y mediana de los retornos
- **MFE**: máximo movimiento favorable promedio
- **MAE**: máximo movimiento adverso promedio
- **Mejor / Peor caso**: casos extremos

---

## Indicadores disponibles

> **Nota sobre RSI**: `rsi_N` usa una media móvil simple de ganancias/pérdidas.
> `rsi_N_wilder` usa el suavizado original de Wilder (sembrado con la media
> simple de los primeros N valores válidos, luego recurrencia), que es el
> método que usa TradingView por defecto. Se mantienen ambos en paralelo:
> uno es una variante simplificada a propósito, el otro busca igualar la
> fuente de referencia. Ambos quedan cubiertos por la calibración automática
> (ver sección siguiente).

| Indicador | Columna |
|-----------|---------|
| RSI 14 | `rsi_14` |
| RSI 7 | `rsi_7` |
| RSI 21 | `rsi_21` |
| RSI 14 (Wilder) | `rsi_14_wilder` |
| RSI 7 (Wilder) | `rsi_7_wilder` |
| RSI 21 (Wilder) | `rsi_21_wilder` |
| EMA 20/50/100/200 | `ema_20`, `ema_50`, etc. |
| SMA 20/50/200 | `sma_20`, `sma_50`, etc. |
| ATR 14/20 | `atr_14`, `atr_20` |
| ATR 14 promedio | `atr_14_avg` |
| OHLCV | `open`, `high`, `low`, `close`, `volume` |

---

## Modelo de riesgo

Los outcomes en % de `research_engine` miden solo movimiento de precio.
El modelo de riesgo va un paso más allá: convierte cada evento en una
**operación simulada** (misma entrada que ya se usaba, `open[t+1]`) con
SL, TP y costos reales, y expresa el resultado en **R-múltiplos**
(riesgo definido por la distancia al stop) en vez de en % o en moneda —
así no hace falta modelar tamaño de lote/valor de pip por instrumento.

Decisiones de diseño (ver docstring de `risk_engine.py` para el detalle):

- **Misma entrada, todos los horizontes**: se simula un solo camino de
  precio por evento; en cada horizonte se reporta el estado de esa misma
  operación en ese punto (cerrada por SL/TP si ya se activó antes, o
  marcada a mercado si sigue abierta).
- **Conflicto SL/TP en la misma vela**: sin datos de tick no se puede
  saber cuál se tocó primero — se asume el escenario conservador (SL
  primero).
- **Señales detectadas vs. operaciones ejecutadas**: por defecto, una
  señal nueva no abre operación si la anterior sigue abierta.
- **Costos reales**: usa el spread histórico de MT5 (ver más abajo),
  más comisión y slippage configurables.

**Requisito de datos**: el spread y el `point` del símbolo (para convertir
el spread de puntos a precio) recién se guardan a partir de esta versión.
Los activos descargados antes no lo tienen — hay que volver a descargarlos
desde MT5 para que el modelo de riesgo pueda aplicar costos reales
(si no hay `point`/`spread` disponibles, corre igual pero sin ese costo,
y lo avisa explícitamente en el resultado con `spread_data_available`).

Se activa opcionalmente al correr una investigación, mandando un objeto
`risk` en `POST /api/research/run`:

```json
{
  "risk": {
    "enabled": true,
    "direction": "long",
    "initial_capital": 10000,
    "risk_per_trade_pct": 1.0,
    "sl_mode": "atr", "sl_value": 1.5,
    "tp_mode": "atr", "tp_value": 2.0,
    "use_spread": true,
    "commission_pct": 0.0, "slippage_pct": 0.0,
    "allow_overlapping_trades": false
  }
}
```

---

## Calibración

[#calibración](#calibración)

Antes de confiar en las estadísticas de una investigación, hay que confiar en
que el motor calcula bien los indicadores. La calibración **no** compara
contra TradingView ni contra ningún dato tipeado a mano — esas dos cosas
mezclan "¿el código está bien?" con "¿coincide el feed de precios de otra
plataforma?", que son preguntas distintas y en forex/CFDs la segunda no
tiene una respuesta única (cada bróker y cada feed de TradingView puede
tener un OHLC levemente distinto).

En cambio, la calibración recalcula cada indicador con una implementación de
referencia **independiente** (`reference_indicators.py`: recurrencia
explícita en loops, no el `rolling`/`ewm` vectorizado del motor) sobre
**exactamente los mismos datos OHLC** que ya se importaron de MT5, vela por
vela, para todo el período elegido. Como ambos lados parten de los mismos
datos, cualquier diferencia es por descarte un bug de implementación, nunca
una diferencia de fuente de precios.

**Cómo correrla:**

En la pestaña **Calibración**, elegí activo, timeframe, rango de fechas
(idealmente el mismo que vas a investigar), tolerancia y los indicadores a
auditar, y ejecutá. Por cada indicador se guarda un `CalibrationRun` con:
cantidad de velas comparadas, diferencia media/máxima absoluta, % dentro de
tolerancia, estado PASS/FAIL y las 5 velas con mayor diferencia (para
debug).

```
POST /api/calibration/run
{
  "asset_id": 1,
  "timeframe": "H1",
  "period_start": "2020-01-01",
  "period_end": "2024-12-31",
  "indicators": ["rsi_14_wilder", "atr_14"],
  "tolerance": 0.001
}
```

`GET /api/calibration/runs` lista el historial de corridas.

Queda también una sección secundaria de "nota visual" (legacy, bajo
`/api/calibration/notes`) para anotar a mano una comparación puntual contra
otra plataforma — pero es solo un chequeo de sanidad visual (¿los datos
importados de MT5 se parecen a la realidad del mercado?), no un mecanismo de
validación del motor.

---

## Estructura del proyecto

```
leonidas/
├── backend/
│   ├── app/
│   │   ├── api/
│   │   │   ├── assets.py      # Endpoints de activos
│   │   │   └── research.py    # Endpoints de investigación
│   │   ├── core/
│   │   │   ├── config.py      # Configuración
│   │   │   └── database.py    # Conexión PostgreSQL
│   │   ├── models/
│   │   │   └── models.py      # Modelos SQLAlchemy
│   │   ├── services/
│   │   │   ├── research_engine.py  # Motor central
│   │   │   └── data_importer.py    # Importador CSV
│   │   └── main.py            # App FastAPI
│   └── requirements.txt
└── frontend/
    └── src/
        ├── components/
        │   ├── ConditionBuilder.jsx  # Constructor de condiciones
        │   └── ResultsTable.jsx      # Tabla de resultados con heat bars
        ├── App.jsx            # Aplicación principal
        ├── api.js             # Cliente HTTP
        └── index.css          # Design system
```

---

## API Reference

### Assets

| Método | Endpoint | Descripción |
|--------|----------|-------------|
| GET | `/api/assets/` | Listar activos |
| POST | `/api/assets/` | Crear activo |
| GET | `/api/assets/{id}/summary` | Resumen de datos |
| POST | `/api/assets/import-csv` | Importar CSV |

### Research

| Método | Endpoint | Descripción |
|--------|----------|-------------|
| GET | `/api/research/` | Listar investigaciones |
| POST | `/api/research/run` | Ejecutar investigación |
| GET | `/api/research/{id}` | Obtener investigación |
| DELETE | `/api/research/{id}` | Eliminar investigación |

### Calibración

| Método | Endpoint | Descripción |
|--------|----------|-------------|
| GET | `/api/calibration/indicators` | Indicadores con implementación de referencia |
| POST | `/api/calibration/run` | Correr calibración automática (independiente, sobre los mismos datos ya importados) |
| GET | `/api/calibration/runs` | Historial de corridas |
| DELETE | `/api/calibration/runs/{id}` | Eliminar una corrida |
| GET / POST / DELETE | `/api/calibration/notes` | Nota visual manual (legacy, no valida el motor) |

---

## Qué hace Leonidas (Nivel 1)

✓ Buscar todas las ocurrencias de condiciones históricas  
✓ Analizar comportamiento posterior en múltiples horizontes  
✓ Calcular estadísticas: positivo%, retorno medio, MFE, MAE  
✓ Guardar y comparar investigaciones  
✓ Importar datos desde CSV  

## Qué NO hace (por diseño)

✗ No ejecuta operaciones automáticas  
✗ No gestiona capital  
✗ No predice el futuro  
✗ No afirma que una condición "funciona"  

---

*Leonidas presenta evidencia, no promesas.*
