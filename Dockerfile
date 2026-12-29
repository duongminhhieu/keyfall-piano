FROM python:3.13-slim-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY requirements.txt .
RUN python -m venv .venv && .venv/bin/pip install --no-cache-dir -r requirements.txt && .venv/bin/pip download --no-cache-dir --no-deps basic-pitch==0.4.0 -d .venv
COPY server.py piano.py arrangement.js imports.js piano-worker.js viva.json index.html osmd.js studio.js notation.js practice.js flower-dance.json alice-piano.json test_keyfall.py ./
ENV PORT=10000 OPENBLAS_NUM_THREADS=1 PYTHONUNBUFFERED=1
USER 10001:10001
RUN .venv/bin/python test_keyfall.py
CMD [".venv/bin/python","server.py"]
