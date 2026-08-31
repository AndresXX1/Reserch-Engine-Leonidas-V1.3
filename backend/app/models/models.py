from sqlalchemy import Column, Integer, String, Float, DateTime, JSON, ForeignKey, Text
from sqlalchemy.orm import relationship
from datetime import datetime
from app.core.database import Base


class Asset(Base):
    """Activo financiero (ej: EUR/USD, BTC/USD)"""
    __tablename__ = "assets"

    id = Column(Integer, primary_key=True, index=True)
    symbol = Column(String(20), unique=True, nullable=False)
    name = Column(String(100))
    created_at = Column(DateTime, default=datetime.utcnow)

    candles = relationship("Candle", back_populates="asset")
    researches = relationship("Research", back_populates="asset")


class Candle(Base):
    """Vela OHLCV individual"""
    __tablename__ = "candles"

    id = Column(Integer, primary_key=True, index=True)
    asset_id = Column(Integer, ForeignKey("assets.id"), nullable=False)
    timeframe = Column(String(10), nullable=False)  # H1, D1, M15, etc.
    timestamp = Column(DateTime, nullable=False)
    open = Column(Float, nullable=False)
    high = Column(Float, nullable=False)
    low = Column(Float, nullable=False)
    close = Column(Float, nullable=False)
    volume = Column(Float, default=0)

    asset = relationship("Asset", back_populates="candles")


class Research(Base):
    """Investigación: condiciones + período + resultados"""
    __tablename__ = "researches"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(200), nullable=False)
    asset_id = Column(Integer, ForeignKey("assets.id"), nullable=False)
    timeframe = Column(String(10), nullable=False)
    period_start = Column(DateTime, nullable=False)
    period_end = Column(DateTime, nullable=False)
    conditions = Column(JSON, nullable=False)   # Lista de condiciones
    horizons = Column(JSON, nullable=False)      # [1, 5, 10, 20]
    results = Column(JSON)                       # Resultados calculados
    mode = Column(String(20), default="event")
    occurrences_count = Column(Integer, default=0)
    created_at = Column(DateTime, default=datetime.utcnow)
    notes = Column(Text)

    asset = relationship("Asset", back_populates="researches")


class CalibrationCheck(Base):
    """
    Registro de calibración: un punto concreto (activo/timeframe/indicador/fecha)
    donde se anota el valor visto en TradingView y se compara contra el valor
    que calcula Leonidas para esa misma vela. Sirve para auditar el motor
    antes de confiar en las estadísticas que produce (Fase 2 del roadmap v1.1).
    """
    __tablename__ = "calibration_checks"

    id = Column(Integer, primary_key=True, index=True)
    asset_id = Column(Integer, ForeignKey("assets.id"), nullable=False)
    timeframe = Column(String(10), nullable=False)
    indicator = Column(String(50), nullable=False)
    timestamp = Column(DateTime, nullable=False)
    tradingview_value = Column(Float, nullable=True)
    leonidas_value = Column(Float, nullable=True)   # se completa solo, leído del motor
    notes = Column(Text)
    created_at = Column(DateTime, default=datetime.utcnow)

    asset = relationship("Asset")
