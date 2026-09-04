from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form
from sqlalchemy.orm import Session
from sqlalchemy import func
from typing import List
import tempfile, os
from app.core.database import get_db
from app.models.models import Asset, Candle
from pydantic import BaseModel
from app.services.data_importer import import_csv
from app.services.data_verification import verify_candles

router = APIRouter(prefix="/assets", tags=["assets"])


class AssetCreate(BaseModel):
    symbol: str
    name: str = ""


class AssetOut(BaseModel):
    id: int
    symbol: str
    name: str | None

    class Config:
        from_attributes = True


@router.get("/", response_model=List[AssetOut])
def list_assets(db: Session = Depends(get_db)):
    return db.query(Asset).all()


@router.post("/", response_model=AssetOut)
def create_asset(data: AssetCreate, db: Session = Depends(get_db)):
    existing = db.query(Asset).filter(Asset.symbol == data.symbol).first()
    if existing:
        raise HTTPException(status_code=400, detail="Asset ya existe.")
    asset = Asset(symbol=data.symbol, name=data.name or data.symbol)
    db.add(asset)
    db.commit()
    db.refresh(asset)
    return asset


@router.get("/{asset_id}/summary")
def asset_summary(asset_id: int, db: Session = Depends(get_db)):
    """
    Desglosado POR TIMEFRAME (no un from/to mezclado entre todos): si tenés
    H1 y H4 del mismo activo, cada uno tiene su propio rango y cantidad,
    en vez de un mínimo/máximo global que confunde a cuál timeframe
    corresponde cada fecha.
    """
    asset = db.query(Asset).filter(Asset.id == asset_id).first()
    if not asset:
        raise HTTPException(status_code=404, detail="Asset no encontrado.")

    rows = (
        db.query(Candle.timeframe, func.count(Candle.id), func.min(Candle.timestamp), func.max(Candle.timestamp))
        .filter(Candle.asset_id == asset_id)
        .group_by(Candle.timeframe)
        .all()
    )

    if not rows:
        return {"asset": asset.symbol, "candles": 0, "by_timeframe": []}

    by_timeframe = [
        {"timeframe": tf, "candles": count, "from": tmin.isoformat(), "to": tmax.isoformat()}
        for tf, count, tmin, tmax in rows
    ]

    return {
        "asset": asset.symbol,
        "candles": sum(r["candles"] for r in by_timeframe),
        "timeframes": [r["timeframe"] for r in by_timeframe],
        "by_timeframe": by_timeframe,
    }


@router.get("/{asset_id}/verify")
def asset_verify(asset_id: int, timeframe: str, db: Session = Depends(get_db)):
    """
    Auditoría real de lo que quedó guardado en la base para ese
    activo/timeframe: cantidad de velas, huecos sospechosos (más allá de
    los fines de semana), duplicados y OHLC inconsistente. No confía en el
    número que devolvió el importador — cuenta lo que hay de verdad.
    """
    asset = db.query(Asset).filter(Asset.id == asset_id).first()
    if not asset:
        raise HTTPException(status_code=404, detail="Asset no encontrado.")

    result = verify_candles(db, asset_id, timeframe)
    if "error" in result:
        raise HTTPException(status_code=400, detail=result["error"])
    result["asset"] = asset.symbol
    return result


@router.get("/{asset_id}/chart")
def asset_chart(asset_id: int, timeframe: str, db: Session = Depends(get_db)):
    """
    Todas las velas descargadas para ese activo/timeframe, en el formato
    que espera lightweight-charts (time en segundos unix + OHLC), para
    poder abrir un gráfico y revisarlas visualmente — sin necesidad de que
    exista ninguna investigación asociada.
    """
    asset = db.query(Asset).filter(Asset.id == asset_id).first()
    if not asset:
        raise HTTPException(status_code=404, detail="Asset no encontrado.")

    candles = (
        db.query(Candle)
        .filter(Candle.asset_id == asset_id, Candle.timeframe == timeframe)
        .order_by(Candle.timestamp)
        .all()
    )

    return {
        "asset": asset.symbol,
        "timeframe": timeframe,
        "candles": [
            {
                "time": int(c.timestamp.timestamp()),
                "open": c.open, "high": c.high, "low": c.low, "close": c.close,
            }
            for c in candles
        ],
    }


@router.post("/import-csv")
async def import_csv_endpoint(
    file: UploadFile = File(...),
    symbol: str = Form(...),
    timeframe: str = Form(...),
    date_col: str = Form("timestamp"),
    db: Session = Depends(get_db),
):
    """Importa datos históricos desde CSV."""
    suffix = os.path.splitext(file.filename)[1]
    with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
        tmp.write(await file.read())
        tmp_path = tmp.name

    try:
        result = import_csv(db, tmp_path, symbol.upper(), timeframe, date_col)
    finally:
        os.unlink(tmp_path)

    if "error" in result:
        raise HTTPException(status_code=400, detail=result["error"])

    return result
