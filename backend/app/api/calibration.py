from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from typing import List, Optional
from pydantic import BaseModel
from datetime import datetime
from app.core.database import get_db
from app.models.models import CalibrationCheck, Asset
from app.services.research_engine import get_indicator_value_at

router = APIRouter(prefix="/calibration", tags=["calibration"])


class CalibrationCreate(BaseModel):
    asset_id: int
    timeframe: str
    indicator: str
    timestamp: str  # "2026-03-02 10:00:00"
    tradingview_value: Optional[float] = None
    notes: Optional[str] = None


class CalibrationOut(BaseModel):
    id: int
    asset_id: int
    timeframe: str
    indicator: str
    timestamp: datetime
    tradingview_value: Optional[float] = None
    leonidas_value: Optional[float] = None
    notes: Optional[str] = None
    created_at: datetime

    class Config:
        from_attributes = True


@router.get("/", response_model=List[CalibrationOut])
def list_checks(db: Session = Depends(get_db)):
    return db.query(CalibrationCheck).order_by(CalibrationCheck.timestamp).all()


@router.post("/", response_model=CalibrationOut)
def create_check(data: CalibrationCreate, db: Session = Depends(get_db)):
    """
    Crea un punto de calibración. El valor de Leonidas se calcula automáticamente
    a partir del motor (misma lógica que el research), no se carga a mano —
    así se evita transcribir mal el número.
    """
    asset = db.query(Asset).filter(Asset.id == data.asset_id).first()
    if not asset:
        raise HTTPException(status_code=404, detail="Asset no encontrado.")

    ts = datetime.fromisoformat(data.timestamp)

    leonidas_value = get_indicator_value_at(
        db, data.asset_id, data.timeframe, data.indicator, ts,
    )

    check = CalibrationCheck(
        asset_id=data.asset_id,
        timeframe=data.timeframe,
        indicator=data.indicator,
        timestamp=ts,
        tradingview_value=data.tradingview_value,
        leonidas_value=leonidas_value,
        notes=data.notes,
    )
    db.add(check)
    db.commit()
    db.refresh(check)
    return check


@router.get("/lookup")
def lookup_value(asset_id: int, timeframe: str, indicator: str, timestamp: str,
                  db: Session = Depends(get_db)):
    """Vista previa: qué valor tiene Leonidas para esa vela, sin guardar nada todavía."""
    ts = datetime.fromisoformat(timestamp)
    value = get_indicator_value_at(db, asset_id, timeframe, indicator, ts)
    return {"leonidas_value": value}


@router.delete("/{check_id}")
def delete_check(check_id: int, db: Session = Depends(get_db)):
    c = db.query(CalibrationCheck).filter(CalibrationCheck.id == check_id).first()
    if not c:
        raise HTTPException(status_code=404, detail="Registro no encontrado.")
    db.delete(c)
    db.commit()
    return {"deleted": check_id}
