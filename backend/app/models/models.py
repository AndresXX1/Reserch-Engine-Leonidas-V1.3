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
    point = Column(Float, nullable=True)     # valor de 1 punto en precio (ej 0.00001 EURUSD, 0.01 XAUUSD)
                                              # se usa para convertir spread (en puntos, como lo da MT5) a precio real
    digits = Column(Integer, nullable=True)  # cantidad de decimales del símbolo, informativo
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
    volume = Column(Float, default=0)          # legacy: se sigue llenando = tick_volume, por compatibilidad
    tick_volume = Column(Float, nullable=True)  # cantidad de ticks/cambios de precio en la vela (lo que da MT5)
    real_volume = Column(Float, nullable=True)  # volumen real reportado por el bróker (no todos lo dan)
    spread = Column(Float, nullable=True)       # spread al cierre de la vela, EN PUNTOS (no en precio) —
                                                 # convertir a precio con Asset.point antes de usarlo en cálculos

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
    NOTA VISUAL OPCIONAL (no es el mecanismo de calibración real).

    Anteriormente esta tabla era "la calibración": se comparaba a mano un
    valor tipeado desde TradingView contra el valor de Leonidas. Se dejó de
    usar así por dos motivos: (1) el valor de TradingView se sigue tipeando
    a mano, con el error humano que eso implica, y (2) TradingView y MT5 no
    tienen por qué tener el mismo OHLC (feeds/brokers distintos), así que
    una diferencia acá puede ser un bug real o simplemente datos distintos
    — no se puede saber cuál sin más contexto.

    Se conserva solo como bitácora opcional de "esto se ve razonable a
    simple vista comparado con otra plataforma", NO como prueba de que el
    motor esté bien calibrado. Para eso ver CalibrationRun.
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


class RobustnessRun(Base):
    """
    Corre la MISMA condición sobre varios activos y/o timeframes en el mismo
    período, para ver si el patrón se repite en general o es específico de
    un solo recorte de datos. Un resultado que solo aparece en un
    activo/timeframe es mucho más sospechoso de ser ruido (o data snooping)
    que uno que se repite consistentemente en varios mercados.

    `per_asset_results` guarda, por cada asset_id/timeframe corrido, el
    mismo shape de "outcomes" que devuelve run_research (incluyendo
    baseline, lift y significancia) para cada horizonte.
    `summary` guarda, por horizonte, cuántos activos dieron lift positivo,
    cuántos fueron significativos, y el lift promedio entre todos.
    """
    __tablename__ = "robustness_runs"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(200), nullable=False)
    conditions = Column(JSON, nullable=False)
    horizons = Column(JSON, nullable=False)
    mode = Column(String(20), default="event")
    period_start = Column(DateTime, nullable=False)
    period_end = Column(DateTime, nullable=False)
    asset_ids = Column(JSON, nullable=False)     # lista de asset_id evaluados
    timeframes = Column(JSON, nullable=False)    # lista de timeframes evaluados
    per_asset_results = Column(JSON)             # detalle por asset/timeframe
    summary = Column(JSON)                       # agregado por horizonte
    created_at = Column(DateTime, default=datetime.utcnow)


class CalibrationRun(Base):
    """
    Calibración automática real: para un asset/timeframe/período, compara
    CADA valor que calcula Leonidas contra una implementación de referencia
    independiente (reference_indicators.py), corriendo sobre exactamente
    los mismos datos OHLC. Cero transcripción manual, cobertura total del
    período (no una muestra de 10-20 puntos).

    Si status == "fail", hay una discrepancia real de implementación
    (mismos datos de entrada en ambos lados) — no una diferencia de fuente
    de precios.
    """
    __tablename__ = "calibration_runs"

    id = Column(Integer, primary_key=True, index=True)
    asset_id = Column(Integer, ForeignKey("assets.id"), nullable=False)
    timeframe = Column(String(10), nullable=False)
    period_start = Column(DateTime, nullable=False)
    period_end = Column(DateTime, nullable=False)
    indicator = Column(String(50), nullable=False)
    tolerance = Column(Float, nullable=False)
    n_points = Column(Integer, nullable=False)
    mean_abs_diff = Column(Float, nullable=False)
    max_abs_diff = Column(Float, nullable=False)
    pct_within_tolerance = Column(Float, nullable=False)
    status = Column(String(10), nullable=False)  # "pass" | "fail"
    note = Column(Text)               # aclaración si el indicador es "no estándar por diseño"
    worst_cases = Column(JSON)        # top 5 velas con mayor diferencia, para debug
    created_at = Column(DateTime, default=datetime.utcnow)

    asset = relationship("Asset")
