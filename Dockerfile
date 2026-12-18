FROM node:24-bookworm-slim AS ui
WORKDIR /web
COPY web/package*.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

FROM python:3.12-slim-bookworm
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 && rm -rf /var/lib/apt/lists/*
COPY --from=ghcr.io/astral-sh/uv:latest /uv /bin/uv
COPY pyproject.toml uv.lock README.md ./
COPY src/ src/
RUN uv sync --locked --no-dev
ENV PATH="/app/.venv/bin:$PATH" PUBLIC_DEMO=1
COPY data/manifest.json data/manifest.json
RUN python -c "from nasa_rag.library import encoder; encoder()"
COPY data/demo.enc data/demo.enc
COPY --from=ui /web/dist web/dist
CMD ["sh","-c","python -m nasa_rag.snapshot && exec uvicorn nasa_rag.api:app --host 0.0.0.0 --port ${PORT:-10000} --limit-concurrency 12"]
