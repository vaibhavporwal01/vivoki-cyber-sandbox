from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "sqlite:///./vivoki_sandbox.db"
    cors_origins: str = "http://localhost:3000"
    # Also allow Vercel production and preview URLs (https://<anything>.vercel.app)
    cors_origin_regex: str = r"https://.*\.vercel\.app"
    groq_api_key: str = ""
    groq_model: str = "llama-3.3-70b-versatile"
    groq_timeout_sec: float = 15.0

    @property
    def sqlalchemy_url(self) -> str:
        """Hosts like Render/Heroku hand out postgres:// URLs; SQLAlchemy needs the
        driver spelled out (psycopg 3)."""
        url = self.database_url
        for prefix in ("postgres://", "postgresql://"):
            if url.startswith(prefix):
                return "postgresql+psycopg://" + url[len(prefix):]
        return url

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def llm_enabled(self) -> bool:
        return bool(self.groq_api_key)


@lru_cache
def get_settings() -> Settings:
    return Settings()
