import pandas as pd
import numpy as np
from typing import List, Dict, Any
from sqlalchemy.orm import Session
from app.models.models import Candle, Asset
from datetime import datetime


def load_candles(db: Session, asset_id: int, timeframe: str,
                 start: str, end: str) -> pd.DataFrame:
    """Carga velas de la DB y las convierte a DataFrame."""
    if isinstance(start, str):
        start = datetime.fromisoformat(start)
    if isinstance(end, str):
        end = datetime.fromisoformat(end)

    candles = (
        db.query(Candle)
        .filter(
            Candle.asset_id == asset_id,
            Candle.timeframe == timeframe,
            Candle.timestamp >= start,
            Candle.timestamp <= end,
        )
        .order_by(Candle.timestamp)
        .all()
    )

    if not candles:
        return pd.DataFrame()

    df = pd.DataFrame([{
        "timestamp": c.timestamp,
        "open": c.open,
        "high": c.high,
        "low": c.low,
        "close": c.close,
        "volume": c.volume,
    } for c in candles])

    df.set_index("timestamp", inplace=True)
    return df


def compute_indicators(df: pd.DataFrame) -> pd.DataFrame:
    """Calcula indicadores técnicos sobre el DataFrame."""
    delta = df["close"].diff()
    gain = delta.clip(lower=0)
    loss = (-delta.clip(upper=0))

    # RSI — método actual de Leonidas (media móvil simple de ganancias/pérdidas)
    for period in [14, 7, 21]:
        gain_sma = gain.rolling(period).mean()
        loss_sma = loss.rolling(period).mean()
        rs = gain_sma / loss_sma
        df[f"rsi_{period}"] = 100 - (100 / (1 + rs))

    # RSI — suavizado de Wilder (el original / el que usa TradingView por defecto).
    # avg_gain[i] = (avg_gain[i-1]*(period-1) + gain[i]) / period  ->  EWM con alpha = 1/period.
    # Se agrega en paralelo (no reemplaza rsi_N) para poder auditar cuál coincide
    # con TradingView antes de calibrar el motor.
    for period in [14, 7, 21]:
        avg_gain = gain.ewm(alpha=1 / period, adjust=False, min_periods=period).mean()
        avg_loss = loss.ewm(alpha=1 / period, adjust=False, min_periods=period).mean()
        rs_wilder = avg_gain / avg_loss
        df[f"rsi_{period}_wilder"] = 100 - (100 / (1 + rs_wilder))

    # EMAs
    for period in [20, 50, 100, 200]:
        df[f"ema_{period}"] = df["close"].ewm(span=period, adjust=False).mean()

    # SMAs
    for period in [20, 50, 200]:
        df[f"sma_{period}"] = df["close"].rolling(period).mean()

    # ATR
    high_low = df["high"] - df["low"]
    high_close = (df["high"] - df["close"].shift()).abs()
    low_close = (df["low"] - df["close"].shift()).abs()
    tr = pd.concat([high_low, high_close, low_close], axis=1).max(axis=1)
    df["atr_14"] = tr.rolling(14).mean()
    df["atr_20"] = tr.rolling(20).mean()
    df["atr_14_avg"] = df["atr_14"].rolling(20).mean()

    return df


def evaluate_condition(df: pd.DataFrame, condition: Dict) -> pd.Series:
    """Evalúa una condición sobre el DataFrame."""
    indicator = condition["indicator"]
    operator = condition["operator"]

    if indicator not in df.columns:
        raise ValueError(f"Indicador '{indicator}' no disponible.")

    series = df[indicator]

    if "compare_to" in condition and condition["compare_to"]:
        compare_col = condition["compare_to"]
        if compare_col not in df.columns:
            raise ValueError(f"Indicador de comparación '{compare_col}' no disponible.")
        other = df[compare_col]
    else:
        other = float(condition["value"])

    ops = {
        "<":  series < other,
        "<=": series <= other,
        ">":  series > other,
        ">=": series >= other,
        "==": series == other,
    }

    if operator not in ops:
        raise ValueError(f"Operador '{operator}' no soportado.")

    return ops[operator]


def find_occurrences(df: pd.DataFrame, conditions: List[Dict]) -> pd.Series:
    """
    Encuentra todas las posiciones donde se cumplen TODAS las condiciones.
    Retorna una Serie booleana (True = condición activa en esa vela).
    """
    if df.empty:
        return pd.Series(dtype=bool)

    mask = pd.Series([True] * len(df), index=df.index)
    for cond in conditions:
        mask = mask & evaluate_condition(df, cond)

    return mask


def extract_events(mask: pd.Series, mode: str = "event") -> List[int]:
    """
    Extrae posiciones según el modo:

    - "occurrence": cada vela donde la condición es True (comportamiento anterior)
    - "event": solo la PRIMERA vela de cada serie consecutiva (evento nuevo)

    Usar "event" evita contar el mismo episodio de mercado múltiples veces.
    """
    positions = []
    mask_values = mask.values

    if mode == "occurrence":
        positions = [i for i, v in enumerate(mask_values) if v]

    elif mode == "event":
        for i, v in enumerate(mask_values):
            if v:
                # Solo contar si la vela anterior NO cumplía la condición
                if i == 0 or not mask_values[i - 1]:
                    positions.append(i)

    return positions


def analyze_outcomes(df: pd.DataFrame, positions: List[int],
                     horizons: List[int]) -> Dict[str, Any]:
    """
    Para cada evento/ocurrencia, mide qué pasó en los horizontes solicitados.

    ENTRADA: open de la vela t+1 (evita lookahead bias).
    SALIDA:  close de la vela t+horizonte.
    MFE:     máximo high entre t+1 y t+horizonte.
    MAE:     mínimo low entre t+1 y t+horizonte.
    """
    results = {}

    for horizon in horizons:
        returns = []
        mfe_list = []
        mae_list = []

        for pos in positions:
            entry_pos = pos + 1          # Entramos al open de la siguiente vela
            exit_pos  = pos + horizon    # Salimos al close de la vela t+horizonte

            if exit_pos >= len(df):
                continue

            # Precio de entrada: open de t+1 (precio real de mercado)
            entry_price = df["open"].iloc[entry_pos]

            # Precio de salida: close de t+horizonte
            exit_price = df["close"].iloc[exit_pos]

            ret = (exit_price - entry_price) / entry_price * 100
            returns.append(ret)

            # MFE y MAE sobre el rango de velas futuras
            future_slice = df.iloc[entry_pos: exit_pos + 1]
            if future_slice.empty:
                continue

            best_high  = future_slice["high"].max()
            worst_low  = future_slice["low"].min()

            mfe = (best_high  - entry_price) / entry_price * 100
            mae = (worst_low  - entry_price) / entry_price * 100

            mfe_list.append(mfe)
            mae_list.append(mae)

        if not returns:
            results[f"+{horizon}"] = {"cases": 0}
            continue

        returns_arr = np.array(returns)
        positive = (returns_arr > 0).sum()
        negative = (returns_arr <= 0).sum()

        results[f"+{horizon}"] = {
            "cases":         len(returns),
            "positive_pct":  round(float(positive / len(returns) * 100), 2),
            "negative_pct":  round(float(negative / len(returns) * 100), 2),
            "mean_return":   round(float(returns_arr.mean()), 4),
            "median_return": round(float(np.median(returns_arr)), 4),
            "best_case":     round(float(returns_arr.max()), 4),
            "worst_case":    round(float(returns_arr.min()), 4),
            "std_dev":       round(float(returns_arr.std()), 4),
            "mfe_avg":       round(float(np.mean(mfe_list)), 4) if mfe_list else None,
            "mae_avg":       round(float(np.mean(mae_list)), 4) if mae_list else None,
        }

    return results


_PRICE_COLUMNS = ("open", "high", "low", "close", "volume")


def _indicators_from_conditions(conditions: List[Dict]) -> List[str]:
    """Extrae, en orden estable, los indicadores (no-precio) usados por las condiciones."""
    names = []
    for cond in conditions:
        for key in ("indicator", "compare_to"):
            name = cond.get(key)
            if name and name not in _PRICE_COLUMNS and name not in names:
                names.append(name)
    return names


def build_chart_data(db: Session, research) -> Dict[str, Any]:
    """
    Construye el payload para el "auditor visual": todas las velas del
    período (no solo las que cumplen la condición), las series de los
    indicadores usados en las condiciones, y cada evento detectado con su
    valor de indicador, precio y outcome fijo a +1/+5/+10/+20 velas.

    Esto reutiliza exactamente la misma lógica (compute_indicators,
    find_occurrences, extract_events) que run_research, para garantizar que
    lo que se ve en el gráfico sea lo mismo que produjo las estadísticas.
    """
    df = load_candles(
        db, research.asset_id, research.timeframe,
        research.period_start.isoformat(), research.period_end.isoformat(),
    )

    if df.empty:
        return {"error": "No se encontraron datos para el período de esta investigación."}

    df = compute_indicators(df)

    conditions = research.conditions or []
    indicator_names = _indicators_from_conditions(conditions)

    mask = find_occurrences(df, conditions)
    positions = extract_events(mask, mode=research.mode or "event")

    FIXED_HORIZONS = [1, 5, 10, 20]

    def to_epoch(ts) -> int:
        # lightweight-charts espera epoch seconds (UTC)
        return int(pd.Timestamp(ts).timestamp())

    candles = [{
        "time": to_epoch(ts),
        "open": round(float(r.open), 6),
        "high": round(float(r.high), 6),
        "low": round(float(r.low), 6),
        "close": round(float(r.close), 6),
    } for ts, r in df.iterrows()]

    indicators: Dict[str, List[Dict[str, Any]]] = {}
    for name in indicator_names:
        if name not in df.columns:
            continue
        col = df[name]
        indicators[name] = [
            {"time": to_epoch(ts), "value": round(float(v), 6)}
            for ts, v in col.items() if pd.notna(v)
        ]

    events = []
    for pos in positions:
        ts = df.index[pos]
        row = df.iloc[pos]

        indicator_values = {}
        for name in indicator_names:
            v = row.get(name)
            indicator_values[name] = round(float(v), 6) if pd.notna(v) else None

        entry_pos = pos + 1
        entry_price = float(df["open"].iloc[entry_pos]) if entry_pos < len(df) else None

        outcomes = {}
        for horizon in FIXED_HORIZONS:
            exit_pos = pos + horizon
            if entry_price is None or exit_pos >= len(df):
                outcomes[f"+{horizon}"] = None
                continue
            exit_price = float(df["close"].iloc[exit_pos])
            outcomes[f"+{horizon}"] = round((exit_price - entry_price) / entry_price * 100, 4)

        events.append({
            "index":            int(pos),
            "time":             to_epoch(ts),
            "timestamp":        str(ts),
            "price": {
                "open":  round(float(row.open), 6),
                "high":  round(float(row.high), 6),
                "low":   round(float(row.low), 6),
                "close": round(float(row.close), 6),
            },
            "indicator_values": indicator_values,
            "outcomes":         outcomes,
        })

    return {
        "research_id":      research.id,
        "asset_id":         research.asset_id,
        "timeframe":        research.timeframe,
        "conditions":       conditions,
        "mode":             research.mode,
        "indicator_names":  indicator_names,
        "total_candles":    len(df),
        "candles":          candles,
        "indicators":       indicators,
        "events":           events,
    }


def get_indicator_value_at(db: Session, asset_id: int, timeframe: str,
                            indicator: str, timestamp, lookback: int = 500):
    """
    Devuelve el valor que calcula Leonidas para `indicator` en la vela exacta
    de `timestamp`, recalculando los indicadores con suficiente historial
    previo (lookback) para que el warm-up del indicador sea correcto.
    Retorna None si no hay una vela exactamente en ese timestamp.
    """
    if isinstance(timestamp, str):
        timestamp = datetime.fromisoformat(timestamp)

    candles = (
        db.query(Candle)
        .filter(
            Candle.asset_id == asset_id,
            Candle.timeframe == timeframe,
            Candle.timestamp <= timestamp,
        )
        .order_by(Candle.timestamp.desc())
        .limit(lookback)
        .all()
    )

    if not candles:
        return None

    candles = list(reversed(candles))
    df = pd.DataFrame([{
        "timestamp": c.timestamp, "open": c.open, "high": c.high,
        "low": c.low, "close": c.close, "volume": c.volume,
    } for c in candles])
    df.set_index("timestamp", inplace=True)

    last_ts = df.index[-1]
    if pd.Timestamp(last_ts) != pd.Timestamp(timestamp):
        return None  # no hay vela exacta en esa fecha/hora para este timeframe

    df = compute_indicators(df)

    if indicator not in df.columns:
        return None

    val = df[indicator].iloc[-1]
    return round(float(val), 6) if pd.notna(val) else None


def run_research(db: Session, asset_id: int, timeframe: str,
                 period_start: str, period_end: str,
                 conditions: List[Dict], horizons: List[int],
                 mode: str = "event") -> Dict[str, Any]:
    """
    Pipeline completo:
    1. Cargar datos
    2. Calcular indicadores
    3. Evaluar condiciones (máscara booleana)
    4. Extraer eventos o ocurrencias según modo
    5. Analizar resultados con entrada en open[t+1]
    """
    df = load_candles(db, asset_id, timeframe, period_start, period_end)

    if df.empty:
        return {"error": "No se encontraron datos para el período solicitado."}

    df = compute_indicators(df)

    mask = find_occurrences(df, conditions)

    # Ocurrencias totales (velas donde la condición es True)
    total_occurrences = int(mask.sum())

    # Eventos independientes (primera vela de cada episodio)
    positions = extract_events(mask, mode=mode)

    outcomes = analyze_outcomes(df, positions, horizons)

    sample_occurrences = []
    for pos in positions[:20]:
        sample_occurrences.append(str(df.index[pos]))

    return {
        "total_candles":       len(df),
        "total_occurrences":   total_occurrences,   # velas donde condición es True
        "occurrences_count":   len(positions),       # eventos independientes
        "mode":                mode,
        "sample_occurrences":  sample_occurrences,
        "outcomes":            outcomes,
    }
