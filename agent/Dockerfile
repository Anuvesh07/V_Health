FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    MEMORY_DB_PATH=/data/caller-memory.sqlite3

WORKDIR /app
RUN pip install --no-cache-dir uv
COPY pyproject.toml ./
RUN uv sync --no-dev
COPY src ./src
VOLUME ["/data"]
CMD ["uv", "run", "python", "src/agent.py", "start"]
