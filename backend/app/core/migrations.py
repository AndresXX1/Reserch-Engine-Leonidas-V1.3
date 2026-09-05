"""
Migración liviana de esquema.

Base.metadata.create_all() (usado en main.py) solo crea TABLAS que no
existen — nunca agrega columnas nuevas a una tabla que ya existe. Como
`assets` y `candles` son tablas viejas (existen desde v1.0), agregar
columnas nuevas al modelo SQLAlchemy no alcanza: hay que correr un ALTER
TABLE explícito para que las columnas nuevas aparezcan de verdad en la base.

Este módulo se corre una vez al arrancar el backend (ver main.py), es
idempotente (revisa qué columnas ya existen antes de agregar) y no borra
ni modifica datos existentes — las columnas nuevas quedan en NULL para las
filas viejas hasta que se vuelvan a descargar.
"""
from sqlalchemy import inspect, text
from sqlalchemy.engine import Engine

# columna -> tipo SQL (sintaxis válida tanto en PostgreSQL como en SQLite)
NEW_COLUMNS = {
    "assets": {
        "point": "FLOAT",
        "digits": "INTEGER",
    },
    "candles": {
        "tick_volume": "FLOAT",
        "real_volume": "FLOAT",
        "spread": "FLOAT",
    },
}


def ensure_schema(engine: Engine) -> None:
    inspector = inspect(engine)
    existing_tables = set(inspector.get_table_names())

    with engine.begin() as conn:
        for table, columns in NEW_COLUMNS.items():
            if table not in existing_tables:
                continue  # la tabla se crea sola con create_all(), no hay nada que migrar

            existing_columns = {c["name"] for c in inspector.get_columns(table)}
            for col_name, col_type in columns.items():
                if col_name in existing_columns:
                    continue
                conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {col_name} {col_type}"))
