from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.core.database import Base, engine
from app.core.migrations import ensure_schema
from app.api import assets, research, mt5, calibration

# Crear tablas nuevas + migrar columnas nuevas en tablas existentes
Base.metadata.create_all(bind=engine)
ensure_schema(engine)

app = FastAPI(
    title="Leonidas Research Engine",
    description="Motor de investigación histórica de mercados — Nivel 1",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(assets.router, prefix="/api")
app.include_router(research.router, prefix="/api")
app.include_router(mt5.router, prefix="/api")
app.include_router(calibration.router, prefix="/api")


@app.get("/")
def root():
    return {"status": "Leonidas Research Engine v1.0 — online"}


@app.get("/health")
def health():
    return {"status": "ok"}
