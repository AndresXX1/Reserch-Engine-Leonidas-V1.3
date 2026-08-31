from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from typing import List, Optional, Dict, Any
from pydantic import BaseModel
from datetime import datetime
from app.core.database import get_db
from app.models.models import Research, Asset
from app.services.research_engine import run_research, build_chart_data

router = APIRouter(prefix="/research", tags=["research"])


class ConditionSchema(BaseModel):
    indicator: str
    operator: str
    value: Optional[float] = None
    compare_to: Optional[str] = None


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
