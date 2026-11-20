# One image = the whole app: the FastAPI backend serves the built React website too,
# so there is a single URL, no CORS and no "frontend points at the wrong backend" setup.

# ---- 1) build the website ----------------------------------------------------
FROM node:22-slim AS web
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY index.html vite.config.js ./
COPY src ./src
RUN npm run build

# ---- 2) API + built website --------------------------------------------------
FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    ENVIRONMENT=production \
    FRONTEND_DIST=/app/dist

WORKDIR /app/backend
COPY backend/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/app ./app
COPY --from=web /app/dist /app/dist

# SQLite data lives here by default. Mount a volume/disk on /data to keep it across deploys.
ENV DATABASE_URL=sqlite:////data/healthsnap.db
RUN mkdir -p /data
VOLUME ["/data"]

EXPOSE 8000
# $PORT is provided by hosts such as Render / Railway / Fly; 8000 otherwise.
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --proxy-headers --forwarded-allow-ips='*'"]
