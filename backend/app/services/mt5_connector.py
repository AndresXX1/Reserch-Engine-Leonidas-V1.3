"""
MT5 Connector — Leonidas Research Engine
Conecta con MetaTrader 5 abierto en la PC y descarga histórico.
Soporta cualquier broker automáticamente.
"""
import pandas as pd
from datetime import datetime
from typing import Optional
from sqlalchemy.orm import Session
from app.models.models import Asset, Candle

try:
    import MetaTrader5 as mt5
    MT5_AVAILABLE = True
except ImportError:
    MT5_AVAILABLE = False


# Mapa de timeframes string → constante MT5
TIMEFRAME_MAP = {
    "M1":  1,
    "M5":  5,
    "M15": 15,
    "M30": 30,
    "H1":  16385,
    "H4":  16388,
    "D1":  16408,
    "W1":  32769,
    "MN1": 49153,
}


def _get_mt5_timeframe(tf: str):
    if not MT5_AVAILABLE:
        return None
    map_ = {
        "M1":  mt5.TIMEFRAME_M1,
        "M5":  mt5.TIMEFRAME_M5,
        "M15": mt5.TIMEFRAME_M15,
        "M30": mt5.TIMEFRAME_M30,
        "H1":  mt5.TIMEFRAME_H1,
        "H4":  mt5.TIMEFRAME_H4,
        "D1":  mt5.TIMEFRAME_D1,
        "W1":  mt5.TIMEFRAME_W1,
        "MN1": mt5.TIMEFRAME_MN1,
    }
    return map_.get(tf.upper())


def check_mt5_connection() -> dict:
    """Verifica si MT5 está disponible y conectado."""
    if not MT5_AVAILABLE:
        return {
            "available": False,
            "error": "Librería MetaTrader5 no instalada. Corré: pip install MetaTrader5"
        }

    if not mt5.initialize():
        return {
            "available": False,
            "error": "No se pudo conectar con MT5. Asegurate de que MetaTrader 5 esté abierto."
        }

    info = mt5.terminal_info()
    account = mt5.account_info()

    mt5.shutdown()

    return {
        "available": True,
        "terminal": info.name if info else "MT5",
        "broker": account.company if account else "Desconocido",
        "account": account.login if account else None,
        "server": account.server if account else None,
        "currency": account.currency if account else None,
    }


def get_mt5_symbols(search: str = "") -> list:
    """Lista todos los símbolos disponibles en el broker conectado."""
    if not MT5_AVAILABLE:
        return []

    if not mt5.initialize():
        return []

    symbols = mt5.symbols_get()
    mt5.shutdown()

    if not symbols:
        return []

    result = []
    for s in symbols:
        if search.upper() in s.name.upper():
            result.append({
                "name": s.name,
                "description": s.description,
                "digits": s.digits,
                "spread": s.spread,
                "currency_base": s.currency_base,
                "currency_profit": s.currency_profit,
            })

    return result[:100]  # Máximo 100 resultados


def download_from_mt5(
    db: Session,
    symbol: str,
    timeframe: str,
    bars: int = 5000,
    date_from: Optional[datetime] = None,
    date_to: Optional[datetime] = None,
) -> dict:
    """
    Descarga histórico desde MT5 y lo guarda en la DB.

    Parámetros:
    - symbol: nombre exacto del símbolo en el broker (ej: EURUSD, EURUSDm)
    - timeframe: M1, M5, M15, M30, H1, H4, D1, W1
    - bars: cantidad de velas a descargar (si no se especifica fecha)
    - date_from / date_to: rango de fechas alternativo
    """
    if not MT5_AVAILABLE:
        return {"error": "Librería MetaTrader5 no instalada. Corré: pip install MetaTrader5"}

    if not mt5.initialize():
        return {"error": "No se pudo conectar con MT5. Asegurate de que esté abierto."}

    try:
        tf = _get_mt5_timeframe(timeframe)
        if tf is None:
            return {"error": f"Timeframe '{timeframe}' no soportado."}

        # Descargar velas
        if date_from and date_to:
            rates = mt5.copy_rates_range(symbol, tf, date_from, date_to)
        else:
            rates = mt5.copy_rates_from_pos(symbol, tf, 0, bars)

        if rates is None or len(rates) == 0:
            error = mt5.last_error()
            return {"error": f"No se obtuvieron datos para {symbol}. Error MT5: {error}"}

        df = pd.DataFrame(rates)
        df["time"] = pd.to_datetime(df["time"], unit="s")

        # Guardar en DB
        asset = db.query(Asset).filter(Asset.symbol == symbol).first()
        symbol_info = mt5.symbol_info(symbol)
        if not asset:
            asset = Asset(symbol=symbol, name=symbol)
            db.add(asset)
            db.flush()

        # point = valor de 1 punto en precio (ej 0.00001 para EURUSD 5 dígitos).
        # Sin esto no se puede convertir el spread (que MT5 da en puntos) a un
        # costo real en precio para el modelo de riesgo.
        if symbol_info:
            asset.point = float(symbol_info.point)
            asset.digits = int(symbol_info.digits)

        # Eliminar velas existentes para reimportar limpio
        db.query(Candle).filter(
            Candle.asset_id == asset.id,
            Candle.timeframe == timeframe
        ).delete()

        candles = []
        for _, row in df.iterrows():
            tick_vol = float(row.get("tick_volume", 0))
            candles.append(Candle(
                asset_id=asset.id,
                timeframe=timeframe,
                timestamp=row["time"],
                open=float(row["open"]),
                high=float(row["high"]),
                low=float(row["low"]),
                close=float(row["close"]),
                volume=tick_vol,   # legacy: se sigue llenando igual que antes, no rompe nada existente
                tick_volume=tick_vol,
                real_volume=float(row.get("real_volume", 0)),
                spread=float(row.get("spread", 0)),  # en PUNTOS, tal cual lo da MT5
            ))

        db.bulk_save_objects(candles)
        db.commit()

        return {
            "symbol": symbol,
            "timeframe": timeframe,
            "candles_imported": len(candles),
            "from": str(df["time"].min()),
            "to": str(df["time"].max()),
            "broker": mt5.account_info().company if mt5.account_info() else "Desconocido",
            "point": asset.point,
            "spread_captured": "spread" in df.columns,
        }

    finally:
        mt5.shutdown()
