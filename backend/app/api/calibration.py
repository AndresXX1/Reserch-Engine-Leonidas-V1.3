from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from typing import List, Optional
from pydantic import BaseModel
from datetime import datetime
from app.core.database import get_db
from app.models.models import CalibrationCheck, CalibrationRun, Asset
from app.services.research_engine import get_indicator_value_at
from app.services.calibration_engine import run_calibration, ALL_INDICATORS, DEFAULT_TOLERANCE

router = APIRouter(prefix="/calibration", tags=["calibration"])


# ─────────────────────────────────────────────────────────────────────────
# CALIBRACIÓN AUTOMÁTICA (esto es "la calibración" real)
# ─────────────────────────────────────────────────────────────────────────

class CalibrationRunRequest(BaseModel):
    asset_id: int
    timeframe: str
    period_start: str
    period_end: str
    indicators: Optional[List[str]] = None   # default: todos
    tolerance: float = DEFAULT_TOLERANCE


class WorstCase(BaseModel):
    timestamp: str
    leonidas: float
    referencia: float
    diff: float


class CalibrationRunOut(BaseModel):
    id: int
    asset_id: int
    timeframe: str
    period_start: datetime
    period_end: datetime
    indicator: str
    tolerance: float
    n_points: int
    mean_abs_diff: float
    max_abs_diff: float
    pct_within_tolerance: float
    status: str
    note: Optional[str] = None
    worst_cases: Optional[List[WorstCase]] = None
    created_at: datetime

    class Config:
        from_attributes = True


@router.get("/indicators")
def list_calibratable_indicators():
    """Indicadores para los que existe una implementación de referencia independiente."""
    return {"indicators": ALL_INDICATORS}


@router.post("/run", response_model=List[CalibrationRunOut])
def run_calibration_endpoint(data: CalibrationRunRequest, db: Session = Depends(get_db)):
    """
    Corre la calibración automática: recalcula cada indicador con una
    implementación de referencia independiente sobre los mismos datos OHLC
    ya importados, compara vela por vela, y guarda un CalibrationRun por
    indicador. No requiere ningún dato externo (TradingView, etc.).
    """
    asset = db.query(Asset).filter(Asset.id == data.asset_id).first()
    if not asset:
        raise HTTPException(status_code=404, detail="Asset no encontrado.")

    results = run_calibration(
        db=db,
        asset_id=data.asset_id,
        timeframe=data.timeframe,
        period_start=data.period_start,
        period_end=data.period_end,
        indicators=data.indicators,
        tolerance=data.tolerance,
    )

    if len(results) == 1 and "error" in results[0] and "indicator" not in results[0]:
        raise HTTPException(status_code=400, detail=results[0]["error"])

    saved = []
    for r in results:
        if "error" in r:
            # Indicador inválido o sin datos suficientes: no se guarda, se informa aparte.
            continue
        run = CalibrationRun(
            asset_id=data.asset_id,
            timeframe=data.timeframe,
            period_start=datetime.fromisoformat(data.period_start),
            period_end=datetime.fromisoformat(data.period_end),
            indicator=r["indicator"],
            tolerance=r["tolerance"],
            n_points=r["n_points"],
            mean_abs_diff=r["mean_abs_diff"],
            max_abs_diff=r["max_abs_diff"],
            pct_within_tolerance=r["pct_within_tolerance"],
            status=r["status"],
            note=r.get("note"),
            worst_cases=r["worst_cases"],
        )
        db.add(run)
        saved.append(run)

    db.commit()
    for run in saved:
        db.refresh(run)

    return saved


@router.get("/runs", response_model=List[CalibrationRunOut])
def list_calibration_runs(db: Session = Depends(get_db), limit: int = 200):
    return (
        db.query(CalibrationRun)
        .order_by(CalibrationRun.created_at.desc())
        .limit(limit)
        .all()
    )


@router.delete("/runs/{run_id}")
def delete_calibration_run(run_id: int, db: Session = Depends(get_db)):
    r = db.query(CalibrationRun).filter(CalibrationRun.id == run_id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Registro no encontrado.")
    db.delete(r)
    db.commit()
    return {"deleted": run_id}


# ─────────────────────────────────────────────────────────────────────────
# NOTAS VISUALES OPCIONALES (legacy: comparación manual contra otra
# plataforma. NO valida el motor — ver docstring de CalibrationCheck.)
# ─────────────────────────────────────────────────────────────────────────

class CalibrationNoteCreate(BaseModel):
    asset_id: int
    timeframe: str
    indicator: str
    timestamp: str
    external_value: Optional[float] = None
    notes: Optional[str] = None


class CalibrationNoteOut(BaseModel):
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


@router.get("/notes", response_model=List[CalibrationNoteOut])
def list_notes(db: Session = Depends(get_db)):
    return db.query(CalibrationCheck).order_by(CalibrationCheck.timestamp).all()


@router.post("/notes", response_model=CalibrationNoteOut)
def create_note(data: CalibrationNoteCreate, db: Session = Depends(get_db)):
    asset = db.query(Asset).filter(Asset.id == data.asset_id).first()
    if not asset:
        raise HTTPException(status_code=404, detail="Asset no encontrado.")

    ts = datetime.fromisoformat(data.timestamp)
    leonidas_value = get_indicator_value_at(db, data.asset_id, data.timeframe, data.indicator, ts)

    note = CalibrationCheck(
        asset_id=data.asset_id,
        timeframe=data.timeframe,
        indicator=data.indicator,
        timestamp=ts,
        tradingview_value=data.external_value,
        leonidas_value=leonidas_value,
        notes=data.notes,
    )
    db.add(note)
    db.commit()
    db.refresh(note)
    return note


@router.get("/notes/lookup")
def lookup_note_value(asset_id: int, timeframe: str, indicator: str, timestamp: str,
                       db: Session = Depends(get_db)):
    ts = datetime.fromisoformat(timestamp)
    value = get_indicator_value_at(db, asset_id, timeframe, indicator, ts)
    return {"leonidas_value": value}


@router.delete("/notes/{note_id}")
def delete_note(note_id: int, db: Session = Depends(get_db)):
    c = db.query(CalibrationCheck).filter(CalibrationCheck.id == note_id).first()
    if not c:
        raise HTTPException(status_code=404, detail="Registro no encontrado.")
    db.delete(c)
    db.commit()
    return {"deleted": note_id}
