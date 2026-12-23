from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env", env_file_encoding="utf-8", extra="ignore"
    )

    sqlserver_conn_str: str = (
        "DRIVER={ODBC Driver 18 for SQL Server};SERVER=localhost,1433;"
        "DATABASE=core_emas_rag;UID=sa;PWD=YourStrong!Passw0rd;TrustServerCertificate=yes"
    )
    llm_base_url: str = "http://127.0.0.1:20128/v1"
    llm_api_key: str = "sk-a7c722451614d0f8-as68cw-07c89a3f"
    llm_model: str = "coremas-model"

    embedding_base_url: str = ""
    embedding_model: str = ""

    top_k_hybrid: int = 8
    min_confidence_score: float = 0.25
    service_code: str = "mint-service"


settings = Settings()
