"""
Implementación de referencia INDEPENDIENTE de los indicadores.

Objetivo: auditar research_engine.compute_indicators() sin comparar contra
una fuente de datos externa (TradingView, bróker, etc.), que introduce una
variable que no se puede controlar (feed distinto, símbolo distinto, spread
distinto). En su lugar, esto recalcula el mismo indicador, con la misma
definición matemática, pero con un CAMINO DE CÓDIGO totalmente distinto:

  - research_engine usa pandas vectorizado: .rolling().mean(), .ewm(...).mean()
  - este módulo usa recurrencia explícita, vela por vela, con loops en numpy

Corriendo ambos sobre el MISMO DataFrame (las mismas velas que ya se
importaron de MT5), cualquier diferencia solo puede deberse a un error de
implementación en uno de los dos lados — nunca a una diferencia de fuente de
precios. Eso es justamente lo que separa "¿está bien programado el motor?"
de "¿coincide con lo que muestra tal o cual plataforma?" (esa segunda
pregunta no tiene una respuesta única en forex/CFDs, porque cada bróker y
cada feed de TradingView puede tener un OHLC ligeramente distinto).

Este módulo es intencionalmente "poco elegante" (loops en vez de vectores):
la claridad y la independencia del camino de código importan más acá que
la performance.
"""
import numpy as np
import pandas as pd


def _sma_loop(values: np.ndarray, period: int) -> np.ndarray:
    """
    Media móvil simple por suma deslizante explícita.
    Nota: si la ventana deslizante contiene algún NaN de warm-up (p. ej. al
    encadenar un SMA sobre otra serie que ya empieza con NaNs, como
    atr_14_avg = SMA(SMA(TR))), esa posición se deja en NaN en vez de
    contaminar la suma acumulada para siempre (bug real detectado al
    correr esta calibración contra datos sintéticos: sin este chequeo,
    atr_14_avg quedaba en NaN en toda la serie).
    """
    n = len(values)
    out = np.full(n, np.nan)
    for i in range(n):
        if i < period - 1:
            continue
        window = values[i - period + 1: i + 1]
        if np.any(np.isnan(window)):
            continue
        out[i] = window.sum() / period
    return out


def _ema_loop(values: np.ndarray, period: int) -> np.ndarray:
    """EMA clásica por recurrencia: EMA_t = alpha*v_t + (1-alpha)*EMA_{t-1}."""
    n = len(values)
    out = np.full(n, np.nan)
    alpha = 2.0 / (period + 1)
    prev = None
    for i in range(n):
        v = values[i]
        if np.isnan(v):
            continue
        prev = v if prev is None else (alpha * v + (1 - alpha) * prev)
        out[i] = prev
    return out


def _wilder_smoothing_loop(values: np.ndarray, period: int) -> np.ndarray:
    """
    Suavizado de Wilder por recurrencia explícita (NO usa .ewm de pandas,
    que es la vía que usa research_engine.py):
        seed   = promedio simple de los primeros `period` valores VÁLIDOS
                 (se saltea cualquier NaN inicial, p. ej. el primer valor de
                 un delta de precio, que no existe)
        avg[i] = (avg[i-1]*(period-1) + values[i]) / period

    Bug real que esto evita: si se promedian ciegamente los primeros
    `period` valores del array (incluyendo un NaN inicial convertido a 0),
    el seed queda mal calculado y la recurrencia entera arrastra ese error
    (decae geométricamente pero no desaparece del todo en el rango
    calibrado). Hay que arrancar el seed en el primer índice realmente
    válido, igual que hace `gain.rolling(period).mean()` / la versión
    corregida del motor.
    """
    n = len(values)
    out = np.full(n, np.nan)
    valid = ~np.isnan(values)
    if valid.sum() < period:
        return out

    start = int(np.argmax(valid))       # primer índice con dato válido
    seed_end = start + period
    if seed_end > n:
        return out

    seed = float(np.mean(values[start:seed_end]))
    seed_idx = seed_end - 1
    out[seed_idx] = seed
    prev = seed
    for i in range(seed_idx + 1, n):
        v = values[i]
        if np.isnan(v):
            continue
        prev = (prev * (period - 1) + v) / period
        out[i] = prev
    return out


def reference_rsi(close: pd.Series, period: int, wilder: bool) -> pd.Series:
    delta = close.diff().values  # delta[0] es NaN: no hay dato previo para esa vela
    gain = np.where(delta > 0, delta, 0.0)
    loss = np.where(delta < 0, -delta, 0.0)
    # Restaurar el NaN inicial (np.where con NaN en la condición cae al
    # "else" y lo pisa con 0.0 -> hay que corregirlo a mano para que
    # _sma_loop / _wilder_smoothing_loop lo traten como dato faltante,
    # no como una ganancia/pérdida real de valor cero).
    gain[0] = np.nan
    loss[0] = np.nan

    if wilder:
        avg_gain = _wilder_smoothing_loop(gain, period)
        avg_loss = _wilder_smoothing_loop(loss, period)
    else:
        avg_gain = _sma_loop(gain, period)
        avg_loss = _sma_loop(loss, period)

    with np.errstate(divide="ignore", invalid="ignore"):
        rs = avg_gain / avg_loss
        rsi = 100 - (100 / (1 + rs))
    return pd.Series(rsi, index=close.index)


def reference_sma(series: pd.Series, period: int) -> pd.Series:
    return pd.Series(_sma_loop(series.values.astype(float), period), index=series.index)


def reference_ema(series: pd.Series, period: int) -> pd.Series:
    return pd.Series(_ema_loop(series.values.astype(float), period), index=series.index)


def reference_atr(df: pd.DataFrame, period: int) -> pd.Series:
    """
    True Range + media móvil simple del TR (misma definición que usa
    Leonidas para atr_14/atr_20: SMA del TR, no el suavizado de Wilder que
    usan la mayoría de las plataformas por defecto — ver nota en
    compute_reference).
    """
    high = df["high"].values
    low = df["low"].values
    close = df["close"].values
    n = len(df)
    tr = np.full(n, np.nan)
    for i in range(n):
        if i == 0:
            tr[i] = high[i] - low[i]
        else:
            tr[i] = max(
                high[i] - low[i],
                abs(high[i] - close[i - 1]),
                abs(low[i] - close[i - 1]),
            )
    atr = _sma_loop(tr, period)
    return pd.Series(atr, index=df.index)


def compute_reference(df: pd.DataFrame, indicator: str) -> pd.Series:
    """Despacha al cálculo de referencia correspondiente según el nombre de columna."""
    close = df["close"]

    if indicator.startswith("rsi_"):
        rest = indicator[len("rsi_"):]
        wilder = rest.endswith("_wilder")
        period = int(rest.replace("_wilder", ""))
        return reference_rsi(close, period, wilder)

    if indicator.startswith("ema_"):
        period = int(indicator.split("_")[1])
        return reference_ema(close, period)

    if indicator.startswith("sma_") and indicator != "sma_20_of_atr":
        period = int(indicator.split("_")[1])
        return reference_sma(close, period)

    if indicator in ("atr_14", "atr_20"):
        period = int(indicator.split("_")[1])
        return reference_atr(df, period)

    if indicator == "atr_14_avg":
        atr14 = reference_atr(df, 14)
        return reference_sma(atr14, 20)

    raise ValueError(f"No hay implementación de referencia para '{indicator}'.")


# Indicadores que Leonidas define de forma no estándar (a propósito) y que
# por lo tanto NO se espera que coincidan con lo que muestran otras
# plataformas por defecto. Se calibran igual (contra su propia definición),
# pero conviene dejarlo explícito para no confundir "distinto por diseño"
# con "bug".
NON_STANDARD_NOTES = {
    "rsi_14": "RSI con SMA de ganancias/pérdidas. La mayoría de las plataformas (incluyendo TradingView por defecto) usan suavizado de Wilder: comparar mejor rsi_14_wilder si el objetivo es igualar TradingView.",
    "rsi_7": "Ídem rsi_14: variante SMA, no Wilder.",
    "rsi_21": "Ídem rsi_14: variante SMA, no Wilder.",
    "atr_14": "ATR con SMA del True Range. La mayoría de las plataformas usan suavizado de Wilder (RMA) para el ATR, no SMA. Es una definición válida pero no es la que verías por defecto en TradingView/MT5.",
    "atr_20": "Ídem atr_14: SMA del TR, no Wilder.",
}
