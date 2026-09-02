"""
Motor de calibración automática.

Reemplaza la calibración manual punto-por-punto contra TradingView por una
auditoría automática y con cobertura total: para un asset/timeframe/período,
recalcula cada indicador con la implementación de referencia
(reference_indicators.py) sobre EXACTAMENTE los mismos datos OHLC que ya usa
Leonidas (los mismos que se importaron de MT5), y compara vela por vela.

Por qué esto es correcto y la comparación contra TradingView no lo era:
  - Misma fuente de datos en ambos lados -> una discrepancia es, por
    descarte, un error de implementación, no una diferencia de feed/bróker.
  - Cobertura total del período (miles de velas), no 10-20 puntos elegidos
    a mano.
  - Cero transcripción manual -> cero error humano en la lectura del dato.
"""
from typing import List, Dict, Any, Optional
from sqlalchemy.orm import Session

from app.services.research_engine import load_candles, compute_indicators
from app.services.reference_indicators import compute_reference, NON_STANDARD_NOTES

ALL_INDICATORS = [
    "rsi_14", "rsi_7", "rsi_21",
    "rsi_14_wilder", "rsi_7_wilder", "rsi_21_wilder",
    "ema_20", "ema_50", "ema_100", "ema_200",
    "sma_20", "sma_50", "sma_200",
    "atr_14", "atr_20", "atr_14_avg",
]

DEFAULT_TOLERANCE = 0.001  # diferencia absoluta máxima aceptable por punto


def run_calibration(db: Session, asset_id: int, timeframe: str,
                     period_start: str, period_end: str,
                     indicators: Optional[List[str]] = None,
                     tolerance: float = DEFAULT_TOLERANCE) -> List[Dict[str, Any]]:

    df = load_candles(db, asset_id, timeframe, period_start, period_end)
    if df.empty:
        return [{"error": "No se encontraron datos para el período solicitado."}]

    df = compute_indicators(df)
    indicators = indicators or ALL_INDICATORS

    results = []
    for name in indicators:
        if name not in df.columns:
            results.append({"indicator": name, "error": "No calculado por Leonidas (nombre inválido)."})
            continue

        try:
            ref = compute_reference(df, name)
        except ValueError as e:
            results.append({"indicator": name, "error": str(e)})
            continue

        leo = df[name]
        both_valid = leo.notna() & ref.notna()
        n = int(both_valid.sum())

        if n == 0:
            results.append({
                "indicator": name,
                "error": "Sin puntos comparables (warm-up insuficiente para este período).",
            })
            continue

        diff = (leo[both_valid] - ref[both_valid]).abs()
        within = diff <= tolerance

        worst_idx = diff.sort_values(ascending=False).head(5).index
        worst_cases = [{
            "timestamp": str(ts),
            "leonidas": round(float(leo[ts]), 6),
            "referencia": round(float(ref[ts]), 6),
            "diff": round(float(diff[ts]), 6),
        } for ts in worst_idx]

        results.append({
            "indicator":            name,
            "n_points":             n,
            "mean_abs_diff":        round(float(diff.mean()), 6),
            "max_abs_diff":         round(float(diff.max()), 6),
            "pct_within_tolerance": round(float(within.mean() * 100), 2),
            "tolerance":            tolerance,
            "status":               "pass" if bool(within.all()) else "fail",
            "worst_cases":          worst_cases,
            "note":                 NON_STANDARD_NOTES.get(name),
        })

    return results
