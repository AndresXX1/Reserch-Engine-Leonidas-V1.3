import pandas as pd
from typing import Dict
from sqlalchemy.orm import Session
from app.models.models import Asset, Candle
from datetime import datetime


def import_csv(db: Session, file_path: str, symbol: str,
               timeframe: str, date_col: str = "timestamp") -> Dict:
    """
    Importa datos históricos desde un CSV.

    Columnas esperadas: timestamp, open, high, low, close, volume (opcional)
    """
    from typing import Dict

    df = pd.read_csv(file_path, parse_dates=[date_col])
    df.columns = [c.lower().strip() for c in df.columns]

    required = {"open", "high", "low", "close"}
    missing = required - set(df.columns)
    if missing:
        return {"error": f"Columnas faltantes: {missing}"}

    # Buscar o crear el asset
    asset = db.query(Asset).filter(Asset.symbol == symbol).first()
    if not asset:
        asset = Asset(symbol=symbol, name=symbol)
        db.add(asset)
        db.flush()

    # Eliminar velas existentes para ese asset/timeframe si se reimporta
    db.query(Candle).filter(
        Candle.asset_id == asset.id,
        Candle.timeframe == timeframe
    ).delete()

    date_column = date_col if date_col in df.columns else "timestamp"
    candles = []
    for _, row in df.iterrows():
        ts = row[date_column]
        if pd.isna(ts):
            continue
        candles.append(Candle(
            asset_id=asset.id,
            timeframe=timeframe,
            timestamp=ts,
            open=float(row["open"]),
            high=float(row["high"]),
            low=float(row["low"]),
            close=float(row["close"]),
            volume=float(row["volume"]) if "volume" in row and not pd.isna(row["volume"]) else 0,
        ))

    db.bulk_save_objects(candles)
    db.commit()

    return {
        "symbol": symbol,
        "timeframe": timeframe,
        "candles_imported": len(candles),
        "from": str(df[date_column].min()),
        "to": str(df[date_column].max()),
    }
