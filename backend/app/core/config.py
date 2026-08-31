from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    DATABASE_URL: str = "postgresql+psycopg://postgres:512364@localhost:5432/leonidas_db"

    class Config:
        env_file = ".env"


settings = Settings()