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
> `rsi_N_wilder` usa el suavizado original de Wilder (EWM con α=1/N), que es
> el método que usa TradingView por defecto. Se mantienen ambos en paralelo
> para poder auditar cuál coincide con la fuente de referencia antes de
> calibrar el motor (ver Fase 2 del roadmap de v1.1).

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
