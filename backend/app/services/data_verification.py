"""
Verificación de integridad de datos descargados.

No confía en el "candles_imported" que devuelve el importador de MT5 (ese
número solo dice cuántas filas se INTENTARON guardar) — audita
directamente lo que quedó en la base: cantidad real de velas, huecos
temporales sospechosos (más allá de los fines de semana, que son
normales en forex/CFDs), timestamps duplicados y valores OHLC
inconsistentes (ej. high menor que low).
"""
from typing import Dict, Any
from sqlalchemy.orm import Session
from sqlalchemy import func, or_
from app.models.models import Candle

# Duración de una vela en horas, por timeframe
TIMEFRAME_HOURS = {
    "M1": 1 / 60, "M5": 5 / 60, "M15": 15 / 60, "M30": 30 / 60,
    "H1": 1, "H4": 4, "D1": 24, "W1": 168,
}


def verify_candles(db: Session, asset_id: int, timeframe: str) -> Dict[str, Any]:
    tf_hours = TIMEFRAME_HOURS.get(timeframe.upper())
    if tf_hours is None:
        return {"error": f"Timeframe '{timeframe}' no reconocido."}

    timestamps = [
        row[0] for row in (
            db.query(Candle.timestamp)
            .filter(Candle.asset_id == asset_id, Candle.timeframe == timeframe)
            .order_by(Candle.timestamp)
            .all()
        )
    ]
    total = len(timestamps)

    if total == 0:
        return {
            "timeframe": timeframe, "total_candles": 0, "from": None, "to": None,
            "duplicate_timestamps": 0, "gaps": [], "gaps_count": 0,
            "estimated_missing_candles": 0, "possible_holiday_gaps": [], "possible_holiday_gaps_count": 0,
            "bad_ohlc_candles": 0, "status": "sin_datos",
        }

    # Timestamps duplicados (misma vela guardada más de una vez)
    duplicate_timestamps = (
        db.query(Candle.timestamp)
        .filter(Candle.asset_id == asset_id, Candle.timeframe == timeframe)
        .group_by(Candle.timestamp)
        .having(func.count(Candle.id) > 1)
        .count()
    )

    # Huecos temporales: cualquier salto más grande de lo esperado entre
    # dos velas consecutivas.
    #
    # Se descartan dos tipos de huecos EXPLICABLES, que no son un problema
    # de los datos sino comportamiento normal del mercado:
    #  1. Cierre de fin de semana (viernes/sábado -> domingo/lunes, hasta ~72hs).
    #  2. Cierres cortos aislados (<=30hs) en medio de la semana: en la
    #     práctica esto casi siempre es un feriado (Navidad, Año Nuevo, etc.
    #     no todos caen fin de semana) o una ventana de muy baja liquidez sin
    #     ticks — comportamiento normal del bróker, no un bug de importación.
    #     Se listan aparte como informativos, NO como "problema", porque
    #     marcarlos igual que un hueco real generaba falsos positivos
    #     constantes (confirmado con datos reales: Navidad y Año Nuevo
    #     aparecían como "HAY PROBLEMAS" sin serlo).
    #
    # Solo un salto largo (>30hs) que no sea cierre de fin de semana se
    # considera una anomalía real — ahí sí es más probable que sea un
    # bróker caído, un error de importación, o datos genuinamente faltantes.
    gaps = []
    possible_holiday_gaps = []
    estimated_missing = 0
    tolerance_hours = tf_hours * 1.5
    HOLIDAY_LIKE_THRESHOLD_HOURS = 30

    for i in range(1, total):
        prev, curr = timestamps[i - 1], timestamps[i]
        delta_hours = (curr - prev).total_seconds() / 3600
        if delta_hours <= tolerance_hours:
            continue

        is_weekend_close = delta_hours <= 72 and prev.weekday() in (4, 5)  # vie/sáb
        if is_weekend_close:
            continue

        missing = max(round(delta_hours / tf_hours) - 1, 1)
        gap_entry = {
            "from": prev.isoformat(),
            "to": curr.isoformat(),
            "hours": round(delta_hours, 1),
            "estimated_missing_candles": missing,
        }

        if delta_hours <= HOLIDAY_LIKE_THRESHOLD_HOURS:
            possible_holiday_gaps.append(gap_entry)
        else:
            gaps.append(gap_entry)
            estimated_missing += missing

    gaps.sort(key=lambda g: -g["estimated_missing_candles"])
    possible_holiday_gaps.sort(key=lambda g: -g["estimated_missing_candles"])

    # Sanity check de OHLC: high debe ser el máximo y low el mínimo de la vela
    bad_ohlc = (
        db.query(func.count(Candle.id))
        .filter(
            Candle.asset_id == asset_id, Candle.timeframe == timeframe,
            or_(
                Candle.high < Candle.low,
                Candle.high < Candle.open,
                Candle.high < Candle.close,
                Candle.low > Candle.open,
                Candle.low > Candle.close,
            ),
        )
        .scalar()
    ) or 0

    status = "ok" if (duplicate_timestamps == 0 and len(gaps) == 0 and bad_ohlc == 0) else "issues_found"

    return {
        "timeframe": timeframe,
        "total_candles": total,
        "from": timestamps[0].isoformat(),
        "to": timestamps[-1].isoformat(),
        "duplicate_timestamps": duplicate_timestamps,
        "gaps": gaps[:20],   # huecos REALMENTE anómalos (>30hs, no fin de semana)
        "gaps_count": len(gaps),
        "estimated_missing_candles": estimated_missing,
        "possible_holiday_gaps": possible_holiday_gaps[:20],  # informativo: probable feriado/baja liquidez
        "possible_holiday_gaps_count": len(possible_holiday_gaps),
        "bad_ohlc_candles": int(bad_ohlc),
        "status": status,
    }
