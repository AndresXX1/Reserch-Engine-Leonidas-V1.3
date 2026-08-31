from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from typing import Optional
from datetime import datetime
from pydantic import BaseModel
from app.core.database import get_db
from app.services.mt5_connector import (
    check_mt5_connection,
    get_mt5_symbols,
    download_from_mt5,
)

router = APIRouter(prefix="/mt5", tags=["mt5"])


class DownloadRequest(BaseModel):
    symbol: str
    timeframe: str
    bars: int = 5000
    date_from: Optional[str] = None  # "2022-01-01"
    date_to: Optional[str] = None    # "2024-12-31"


@router.get("/status")
def mt5_status():
    """Verifica si MT5 está abierto y conectado."""
    return check_mt5_connection()


@router.get("/symbols")
def mt5_symbols(search: str = ""):
    """Lista símbolos disponibles en el broker activo."""
    return get_mt5_symbols(search)


@router.post("/download")
def mt5_download(data: DownloadRequest, db: Session = Depends(get_db)):
    """Descarga histórico desde MT5 y lo guarda en la DB."""
    date_from = datetime.fromisoformat(data.date_from) if data.date_from else None
    date_to = datetime.fromisoformat(data.date_to) if data.date_to else None

    result = download_from_mt5(
        db=db,
        symbol=data.symbol.upper(),
        timeframe=data.timeframe,
        bars=data.bars,
        date_from=date_from,
        date_to=date_to,
    )

    return result
