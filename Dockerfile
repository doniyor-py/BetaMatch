# Two stages: Node builds the React app, then a slim Python image runs FastAPI,
# which serves that build. Node and node_modules never reach the final image.

# --- Stage 1: build the frontend ---------------------------------------------
FROM node:22-slim AS frontend
WORKDIR /app/frontend
# Dependency lists first: Docker caches each step, so `npm ci` only runs again
# when they change, not on every code change.
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# --- Stage 2: the server -----------------------------------------------------
FROM python:3.12-slim
# No .pyc files in the image, and logs show up right away instead of buffered.
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1
WORKDIR /app/backend
COPY backend/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/app ./app
# main.py looks for the build in ../frontend/dist, next to backend/.
COPY --from=frontend /app/frontend/dist /app/frontend/dist

# Don't run as root: a bug in the app then can't touch the rest of the system.
RUN useradd --create-home betamatch
USER betamatch

# The host says which port to listen on in $PORT (8000 if it doesn't).
# One process on purpose: rooms live in its memory, so a second worker or
# instance would not see the first one's rooms.
# `exec` makes uvicorn the main process, so it gets the stop signal and shuts
# down cleanly. --forwarded-allow-ips trusts the host's proxy to say the
# visitor came over https. --ws-max-size is in bytes: players send short
# messages, and uvicorn would accept 16 MB, enough to run out of memory.
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --forwarded-allow-ips '*' --ws-max-size 8192"]
