import pandas as pd
import numpy as np
from typing import List, Dict, Any, Optional
from sqlalchemy.orm import Session
from app.models.models import Candle, Asset
from datetime import datetime
from app.services.risk_engine import run_risk_model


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
        "spread": c.spread,
        "tick_volume": c.tick_volume,
        "real_volume": c.real_volume,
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
    #
    # OJO: pandas.ewm(alpha=1/period, adjust=False) arranca la recurrencia
    # exponencial desde el PRIMER dato de toda la serie (índice 0), no desde
    # una media simple de los primeros `period` valores como hace el Wilder
    # clásico. min_periods=period solo oculta el resultado hasta esa
    # posición con NaN, pero el valor interno ya viene "contaminado" por el
    # arranque en el índice 0 — nunca converge del todo con el Wilder real,
    # y la diferencia es más grande justo cerca del warm-up (calibrado y
    # confirmado con reference_indicators.py: sin este fix, la calibración
    # automática marca rsi_*_wilder como FAIL).
    #
    # Fix: sembrar la recurrencia con la media simple de los primeros
    # `period` valores (Wilder real) y recién ahí arrancar el EWM de pandas,
    # reiniciado en esa posición en vez de en el índice 0.
    def _wilder_avg(series: pd.Series, period: int) -> pd.Series:
        """
        Siembra el suavizado de Wilder con la media simple de los primeros
        `period` valores VÁLIDOS (saltea el NaN inicial de gain/loss, que
        no es una pérdida/ganancia real sino la ausencia de dato previo).

        series.iloc[:period].mean() sin este cuidado promedia sobre
        `period - 1` valores (pandas descarta el NaN inicial en el .mean()
        pero sigue dividiendo por la cantidad de valores no-nulos, que es
        una menos de las necesarias) — desfase de a uno que se propaga a
        toda la serie por la recurrencia. Confirmado con la calibración
        automática contra reference_indicators.py.
        """
        avg = pd.Series(np.nan, index=series.index)
        valid_mask = series.notna().values
        if valid_mask.sum() < period:
            return avg

        start = int(np.argmax(valid_mask))       # primera posición con dato válido
        seed_end = start + period
        if seed_end > len(series):
            return avg

        seed = series.iloc[start:seed_end].mean()
        tail = series.iloc[seed_end - 1:].copy()
        tail.iloc[0] = seed
        avg.iloc[seed_end - 1:] = tail.ewm(alpha=1 / period, adjust=False).mean()
        return avg

    for period in [14, 7, 21]:
        avg_gain = _wilder_avg(gain, period)
        avg_loss = _wilder_avg(loss, period)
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


def _summarize_returns(returns: List[float], mfe_list: List[float], mae_list: List[float]) -> Dict[str, Any]:
    """Arma el diccionario de métricas resumen a partir de una lista de retornos ya calculados."""
    if not returns:
        return {"cases": 0}

    returns_arr = np.array(returns)
    positive = int((returns_arr > 0).sum())
    negative = int((returns_arr <= 0).sum())

    return {
        "cases":         len(returns),
        "positive_count": positive,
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


def _returns_for_positions(df: pd.DataFrame, positions: List[int],
                            horizon: int) -> tuple:
    """
    Retornos/MFE/MAE crudos (listas de Python) para un conjunto de
    posiciones y un horizonte puntual. Entrada en open[t+1], salida en
    close[t+horizonte] (evita lookahead bias). Se usa tanto para la
    condición evaluada como para el baseline (con positions = TODAS las
    posiciones posibles del dataset).
    """
    returns, mfe_list, mae_list = [], [], []
    for pos in positions:
        entry_pos = pos + 1
        exit_pos = pos + horizon
        if exit_pos >= len(df):
            continue

        entry_price = df["open"].iloc[entry_pos]
        exit_price = df["close"].iloc[exit_pos]
        ret = (exit_price - entry_price) / entry_price * 100
        returns.append(ret)

        future_slice = df.iloc[entry_pos: exit_pos + 1]
        if future_slice.empty:
            continue
        mfe_list.append((future_slice["high"].max() - entry_price) / entry_price * 100)
        mae_list.append((future_slice["low"].min() - entry_price) / entry_price * 100)

    return returns, mfe_list, mae_list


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
        returns, mfe_list, mae_list = _returns_for_positions(df, positions, horizon)
        results[f"+{horizon}"] = _summarize_returns(returns, mfe_list, mae_list)
    return results


def analyze_baseline(df: pd.DataFrame, horizons: List[int]) -> Dict[str, Any]:
    """
    Outcomes "sin condición": qué pasa en promedio si entrás en CUALQUIER
    vela del período, para los mismos horizontes, con la misma lógica de
    entrada/salida (open[t+1] -> close[t+horizonte]) que analyze_outcomes.

    Sirve de punto de comparación: si el resultado de una condición no es
    mejor que esto, la condición no está aportando ningún edge — solo está
    reflejando el drift general del activo en ese período. Usa TODAS las
    posiciones posibles del dataset (miles de puntos), no una muestra, así
    que es en la práctica la distribución de referencia "verdadera" para
    ese activo/timeframe/período.

    Vectorizado con numpy (sliding_window_view para MFE/MAE) porque acá sí
    puede haber miles de posiciones — un loop en Python por posición sería
    mucho más lento que en analyze_outcomes (que solo recorre unos pocos
    eventos).
    """
    from numpy.lib.stride_tricks import sliding_window_view

    n = len(df)
    opens = df["open"].values
    closes = df["close"].values
    highs = df["high"].values
    lows = df["low"].values

    results = {}
    for horizon in horizons:
        n_positions = n - horizon  # posiciones pos = 0..n-horizon-1 válidas
        if n_positions <= 0:
            results[f"+{horizon}"] = {"cases": 0}
            continue

        entry_price = opens[1: n_positions + 1]
        exit_price = closes[horizon: n]
        returns_arr = (exit_price - entry_price) / entry_price * 100

        high_windows = sliding_window_view(highs[1:], window_shape=horizon)[:n_positions]
        low_windows = sliding_window_view(lows[1:], window_shape=horizon)[:n_positions]
        mfe_arr = (high_windows.max(axis=1) - entry_price) / entry_price * 100
        mae_arr = (low_windows.min(axis=1) - entry_price) / entry_price * 100

        results[f"+{horizon}"] = _summarize_returns(
            list(returns_arr), list(mfe_arr), list(mae_arr)
        )
        # se guardan los arrays crudos para el test de significancia (no se serializan)
        results[f"+{horizon}"]["_raw_returns"] = returns_arr

    return results


def compute_significance(condition_summary: Dict[str, Any], condition_returns: List[float],
                          baseline_summary: Dict[str, Any], baseline_returns: np.ndarray) -> Dict[str, Any]:
    """
    Compara la condición contra el baseline sin condición:

    - p_value_mean_return: test de Welch (varianzas distintas) sobre si el
      retorno medio de la condición difiere del retorno medio del baseline.
    - p_value_positive_pct: test binomial sobre si la tasa de % positivo de
      la condición difiere de la tasa base del activo en ese período.
    - ci_positive_pct: intervalo de confianza (Wilson, 95%) del % positivo
      de la condición — el rango real, dado el tamaño de muestra, no el
      número puntual.
    - significant: True si AMBOS p-values son < 0.05 (retorno Y frecuencia
      distinguibles del azar). Con muestras chicas esto casi siempre da
      False, que es la señal correcta: "todavía no hay evidencia suficiente".
    - insufficient_sample: True si hay menos de 30 casos (regla práctica
      mínima para que un test de proporciones/medias tenga algo de poder).
    """
    from scipy import stats

    cases = condition_summary.get("cases", 0)
    out = {
        "p_value_mean_return": None,
        "p_value_positive_pct": None,
        "ci_positive_pct_low": None,
        "ci_positive_pct_high": None,
        "significant": False,
        "insufficient_sample": cases < 30,
    }

    if cases < 2 or baseline_summary.get("cases", 0) < 2:
        return out

    # Welch's t-test: retorno medio de la condición vs retorno medio del baseline
    t_res = stats.ttest_ind(condition_returns, baseline_returns, equal_var=False)
    out["p_value_mean_return"] = round(float(t_res.pvalue), 4)

    # Test binomial: tasa de % positivo de la condición vs tasa base del activo
    baseline_p = baseline_summary["positive_count"] / baseline_summary["cases"]
    baseline_p = min(max(baseline_p, 1e-6), 1 - 1e-6)  # evitar p=0 o p=1 exactos
    binom_res = stats.binomtest(condition_summary["positive_count"], cases, baseline_p)
    out["p_value_positive_pct"] = round(float(binom_res.pvalue), 4)

    ci = binom_res.proportion_ci(confidence_level=0.95, method="wilson")
    out["ci_positive_pct_low"] = round(float(ci.low) * 100, 2)
    out["ci_positive_pct_high"] = round(float(ci.high) * 100, 2)

    out["significant"] = (
        out["p_value_mean_return"] is not None and out["p_value_mean_return"] < 0.05
        and out["p_value_positive_pct"] is not None and out["p_value_positive_pct"] < 0.05
    )

    return out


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


def run_robustness(db: Session, asset_ids: List[int], timeframes: List[str],
                    period_start: str, period_end: str,
                    conditions: List[Dict], horizons: List[int],
                    mode: str = "event") -> Dict[str, Any]:
    """
    Corre la MISMA condición en varias combinaciones de activo/timeframe
    (mismo período), para ver si el patrón se sostiene en general o es
    específico de un solo recorte de datos. Reutiliza run_research por cada
    combinación, y arma un resumen por horizonte: cuántas combinaciones
    dieron lift positivo, cuántas fueron estadísticamente significativas, y
    el lift promedio entre todas (ponderado por nada — es un promedio
    simple, cada activo pesa igual, para no dejar que un activo con mucha
    más historia domine el promedio).
    """
    per_asset_results = []

    for asset_id in asset_ids:
        for timeframe in timeframes:
            engine_result = run_research(
                db=db, asset_id=asset_id, timeframe=timeframe,
                period_start=period_start, period_end=period_end,
                conditions=conditions, horizons=horizons, mode=mode,
            )
            asset = db.query(Asset).filter(Asset.id == asset_id).first()
            per_asset_results.append({
                "asset_id": asset_id,
                "symbol": asset.symbol if asset else str(asset_id),
                "timeframe": timeframe,
                "error": engine_result.get("error"),
                "occurrences_count": engine_result.get("occurrences_count"),
                "outcomes": engine_result.get("outcomes"),
            })

    # Resumen agregado por horizonte
    summary = {}
    for horizon in horizons:
        key = f"+{horizon}"
        lifts, significant_count, positive_lift_count, valid_count = [], 0, 0, 0

        for r in per_asset_results:
            outcome = (r.get("outcomes") or {}).get(key)
            if not outcome or outcome.get("cases", 0) == 0 or outcome.get("lift_mean_return") is None:
                continue
            valid_count += 1
            lifts.append(outcome["lift_mean_return"])
            if outcome["lift_mean_return"] > 0:
                positive_lift_count += 1
            if outcome.get("significance", {}).get("significant"):
                significant_count += 1

        summary[key] = {
            "combinations_evaluated": valid_count,
            "combinations_with_positive_lift": positive_lift_count,
            "combinations_significant": significant_count,
            "avg_lift_mean_return": round(float(np.mean(lifts)), 4) if lifts else None,
            "consistency_pct": round(positive_lift_count / valid_count * 100, 1) if valid_count else None,
        }

    return {
        "per_asset_results": per_asset_results,
        "summary": summary,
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
                 mode: str = "event", risk_config: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    """
    Pipeline completo:
    1. Cargar datos
    2. Calcular indicadores
    3. Evaluar condiciones (máscara booleana)
    4. Extraer eventos o ocurrencias según modo
    5. Analizar resultados con entrada en open[t+1]
    6. Comparar contra el baseline sin condición (mismo activo/período) y
       calcular significancia estadística de esa comparación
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

    baseline_raw = analyze_baseline(df, horizons)

    outcomes = {}
    for horizon in horizons:
        key = f"+{horizon}"
        returns, mfe_list, mae_list = _returns_for_positions(df, positions, horizon)
        condition_summary = _summarize_returns(returns, mfe_list, mae_list)

        baseline_summary = {k: v for k, v in baseline_raw.get(key, {}).items() if not k.startswith("_")}
        baseline_returns = baseline_raw.get(key, {}).get("_raw_returns")

        entry = dict(condition_summary)
        entry["baseline"] = baseline_summary if baseline_summary.get("cases", 0) > 0 else None

        if condition_summary.get("cases", 0) > 0 and baseline_summary.get("cases", 0) > 0:
            entry["lift_mean_return"] = round(
                condition_summary["mean_return"] - baseline_summary["mean_return"], 4
            )
            entry["lift_positive_pct"] = round(
                condition_summary["positive_pct"] - baseline_summary["positive_pct"], 2
            )
            entry["significance"] = compute_significance(
                condition_summary, returns, baseline_summary, baseline_returns
            )
        else:
            entry["lift_mean_return"] = None
            entry["lift_positive_pct"] = None
            entry["significance"] = None

        # positive_count es un detalle interno para el test estadístico, no aporta al usuario
        entry.pop("positive_count", None)
        if entry.get("baseline"):
            entry["baseline"].pop("positive_count", None)

        outcomes[key] = entry

    sample_occurrences = []
    for pos in positions[:20]:
        sample_occurrences.append(str(df.index[pos]))

    result = {
        "total_candles":       len(df),
        "total_occurrences":   total_occurrences,   # velas donde condición es True
        "occurrences_count":   len(positions),       # eventos independientes
        "mode":                mode,
        "sample_occurrences":  sample_occurrences,
        "outcomes":            outcomes,
    }

    if risk_config and risk_config.get("enabled"):
        asset = db.query(Asset).filter(Asset.id == asset_id).first()
        asset_point = asset.point if asset else None
        result["risk"] = run_risk_model(df, positions, horizons, risk_config, asset_point)
        result["risk"]["spread_data_available"] = bool(asset_point) and "spread" in df.columns and bool(df["spread"].notna().any())

    return result
