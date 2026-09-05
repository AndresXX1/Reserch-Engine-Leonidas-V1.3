from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from typing import List, Optional, Dict, Any
from pydantic import BaseModel
from datetime import datetime
from app.core.database import get_db
from app.models.models import Research, Asset, RobustnessRun
from app.services.research_engine import run_research, build_chart_data, run_robustness

router = APIRouter(prefix="/research", tags=["research"])


class ConditionSchema(BaseModel):
    indicator: str
    operator: str
    value: Optional[float] = None
    compare_to: Optional[str] = None


class RiskConfigSchema(BaseModel):
    """
    Config del modelo de riesgo: convierte cada señal en una operación
    simulada. Ver docstring de risk_engine.py para las decisiones de diseño
    (misma entrada para todos los horizontes, resolución de conflicto
    SL/TP, señales vs operaciones ejecutadas, todo expresado en R).
    """
    enabled: bool = False
    direction: str = "long"          # "long" | "short" | "both"
    initial_capital: float = 10000
    risk_per_trade_pct: float = 1.0
    sl_mode: str = "atr"             # "none" | "pct" | "atr"
    sl_value: float = 1.5            # múltiplo de ATR o % según sl_mode
    tp_mode: str = "atr"             # "none" | "pct" | "atr"
    tp_value: float = 2.0
    use_spread: bool = True
    commission_pct: float = 0.0      # % del precio de entrada, round-trip
    slippage_pct: float = 0.0        # ídem
    allow_overlapping_trades: bool = False


class ResearchCreate(BaseModel):
    name: str
    asset_id: int
    timeframe: str
    period_start: str  # "2010-01-01"
    period_end: str    # "2026-01-01"
    conditions: List[ConditionSchema]
    horizons: List[int]
    mode: str = "event"  # "event" o "occurrence"
    notes: Optional[str] = None
    risk: Optional[RiskConfigSchema] = None


class ResearchOut(BaseModel):
    id: int
    name: str
    asset_id: int
    timeframe: str
    period_start: datetime
    period_end: datetime
    conditions: List[Dict]
    horizons: List[int]
    results: Optional[Dict] = None
    mode: str
    occurrences_count: int
    created_at: datetime
    notes: Optional[str] = None

    class Config:
        from_attributes = True


@router.get("/", response_model=List[ResearchOut])
def list_researches(db: Session = Depends(get_db)):
    return db.query(Research).order_by(Research.created_at.desc()).all()


@router.get("/{research_id}", response_model=ResearchOut)
def get_research(research_id: int, db: Session = Depends(get_db)):
    r = db.query(Research).filter(Research.id == research_id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Investigación no encontrada.")
    return r


@router.post("/run")
def run_new_research(data: ResearchCreate, db: Session = Depends(get_db)):
    """Ejecuta una investigación y guarda los resultados."""
    asset = db.query(Asset).filter(Asset.id == data.asset_id).first()
    if not asset:
        raise HTTPException(status_code=404, detail="Asset no encontrado.")

    conditions_dict = [c.model_dump(exclude_none=True) for c in data.conditions]

    engine_result = run_research(
        db=db,
        asset_id=data.asset_id,
        timeframe=data.timeframe,
        period_start=data.period_start,
        period_end=data.period_end,
        conditions=conditions_dict,
        horizons=data.horizons,
        mode=data.mode,
        risk_config=data.risk.model_dump() if data.risk else None,
    )

    if "error" in engine_result:
        raise HTTPException(status_code=400, detail=engine_result["error"])

    research = Research(
        name=data.name,
        asset_id=data.asset_id,
        timeframe=data.timeframe,
        period_start=datetime.fromisoformat(data.period_start),
        period_end=datetime.fromisoformat(data.period_end),
        conditions=conditions_dict,
        horizons=data.horizons,
        results=engine_result,
        occurrences_count=engine_result.get("occurrences_count", 0),
        mode=data.mode,
        notes=data.notes,
    )

    db.add(research)
    db.commit()
    db.refresh(research)

    return {
        "research_id": research.id,
        "name": research.name,
        **engine_result,
    }


@router.get("/{research_id}/chart")
def get_research_chart(research_id: int, db: Session = Depends(get_db)):
    """
    Payload para el gráfico auditor: todas las velas del período,
    series de los indicadores usados en la condición, y cada evento
    detectado con su valor de indicador, precio y outcome a +1/+5/+10/+20.
    """
    r = db.query(Research).filter(Research.id == research_id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Investigación no encontrada.")

    data = build_chart_data(db, r)

    if "error" in data:
        raise HTTPException(status_code=400, detail=data["error"])

    return data


@router.delete("/{research_id}")
def delete_research(research_id: int, db: Session = Depends(get_db)):
    r = db.query(Research).filter(Research.id == research_id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Investigación no encontrada.")
    db.delete(r)
    db.commit()
    return {"deleted": research_id}


# ─────────────────────────────────────────────────────────────────────────
# ROBUSTEZ: la misma condición corrida en varios activos/timeframes, para
# ver si el patrón se sostiene en general o es específico de un solo
# recorte de datos.
# ─────────────────────────────────────────────────────────────────────────

class RobustnessCreate(BaseModel):
    name: str
    asset_ids: List[int]
    timeframes: List[str]
    period_start: str
    period_end: str
    conditions: List[ConditionSchema]
    horizons: List[int]
    mode: str = "event"


class RobustnessOut(BaseModel):
    id: int
    name: str
    conditions: List[Dict]
    horizons: List[int]
    mode: str
    period_start: datetime
    period_end: datetime
    asset_ids: List[int]
    timeframes: List[str]
    per_asset_results: Optional[List[Dict]] = None
    summary: Optional[Dict] = None
    created_at: datetime

    class Config:
        from_attributes = True


@router.post("/robustness/run", response_model=RobustnessOut)
def run_robustness_endpoint(data: RobustnessCreate, db: Session = Depends(get_db)):
    if not data.asset_ids or not data.timeframes:
        raise HTTPException(status_code=400, detail="Hace falta al menos un activo y un timeframe.")

    for asset_id in data.asset_ids:
        if not db.query(Asset).filter(Asset.id == asset_id).first():
            raise HTTPException(status_code=404, detail=f"Asset {asset_id} no encontrado.")

    conditions_dict = [c.model_dump(exclude_none=True) for c in data.conditions]

    result = run_robustness(
        db=db,
        asset_ids=data.asset_ids,
        timeframes=data.timeframes,
        period_start=data.period_start,
        period_end=data.period_end,
        conditions=conditions_dict,
        horizons=data.horizons,
        mode=data.mode,
    )

    run = RobustnessRun(
        name=data.name,
        conditions=conditions_dict,
        horizons=data.horizons,
        mode=data.mode,
        period_start=datetime.fromisoformat(data.period_start),
        period_end=datetime.fromisoformat(data.period_end),
        asset_ids=data.asset_ids,
        timeframes=data.timeframes,
        per_asset_results=result["per_asset_results"],
        summary=result["summary"],
    )
    db.add(run)
    db.commit()
    db.refresh(run)
    return run


@router.get("/robustness/runs", response_model=List[RobustnessOut])
def list_robustness_runs(db: Session = Depends(get_db), limit: int = 100):
    return (
        db.query(RobustnessRun)
        .order_by(RobustnessRun.created_at.desc())
        .limit(limit)
        .all()
    )


@router.get("/robustness/runs/{run_id}", response_model=RobustnessOut)
def get_robustness_run(run_id: int, db: Session = Depends(get_db)):
    r = db.query(RobustnessRun).filter(RobustnessRun.id == run_id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Corrida de robustez no encontrada.")
    return r


@router.delete("/robustness/runs/{run_id}")
def delete_robustness_run(run_id: int, db: Session = Depends(get_db)):
    r = db.query(RobustnessRun).filter(RobustnessRun.id == run_id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Corrida de robustez no encontrada.")
    db.delete(r)
    db.commit()
    return {"deleted": run_id}
