from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form
from sqlalchemy.orm import Session
from typing import List
import tempfile, os
from app.core.database import get_db
from app.models.models import Asset, Candle
from pydantic import BaseModel
from app.services.data_importer import import_csv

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
    asset = db.query(Asset).filter(Asset.id == asset_id).first()
    if not asset:
        raise HTTPException(status_code=404, detail="Asset no encontrado.")

    candles = db.query(Candle).filter(Candle.asset_id == asset_id).all()
    if not candles:
        return {"asset": asset.symbol, "candles": 0}

    timeframes = list(set(c.timeframe for c in candles))
    timestamps = [c.timestamp for c in candles]

    return {
        "asset": asset.symbol,
        "candles": len(candles),
        "timeframes": timeframes,
        "from": min(timestamps).isoformat(),
        "to": max(timestamps).isoformat(),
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
