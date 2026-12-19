# Image backend reproductible : Python 3.12, uv, utilisateur non root.
FROM python:3.12-slim-bookworm

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=never \
    PATH="/app/.venv/bin:${PATH}" \
    HOME=/home/app \
    HF_HOME=/app/data/.cache/huggingface \
    TORCH_HOME=/app/data/.cache/torch \
    XDG_CACHE_HOME=/app/data/.cache

# Dependances systeme (OpenCV/OpenCLIP, compilation eventuelle, healthcheck).
# Check-Date desactive : l'horloge de la VM Docker peut etre legerement en retard
# sur les miroirs Debian ("Release file is not valid yet"). Les signatures GPG
# des depots restent verifiees.
RUN apt-get -o Acquire::Check-Valid-Until=false -o Acquire::Check-Date=false update \
    && apt-get install -y --no-install-recommends \
    build-essential \
    ca-certificates \
    curl \
    libffi-dev \
    libgl1 \
    libglib2.0-0 \
    libgomp1 \
    libsm6 \
    libssl-dev \
    libxext6 \
    libxrender1 \
    && rm -rf /var/lib/apt/lists/*

# Utilisateur non privilegie.
RUN useradd --create-home --shell /usr/sbin/nologin app

# Installer uv (version alignee avec le uv.lock du depot).
COPY --from=ghcr.io/astral-sh/uv:0.14.0 /uv /uvx /usr/local/bin/

WORKDIR /app

# Installer d'abord les dependances pour beneficier du cache Docker.
# PyTorch est installe en version CPU-only : le conteneur n'a pas de GPU et les
# libs CUDA NVIDIA (plusieurs Go) faisaient exploser l'espace disque du runner CI.
COPY pyproject.toml uv.lock ./
RUN uv export --frozen --no-dev --no-hashes --no-emit-project -o /tmp/requirements.txt \
    && grep -Ev '^(nvidia-|triton==)' /tmp/requirements.txt > /tmp/requirements-cpu.txt \
    && uv venv /app/.venv --python 3.12 \
    && uv pip install --python /app/.venv/bin/python --torch-backend cpu --no-cache \
        -r /tmp/requirements-cpu.txt \
    && rm -f /tmp/requirements.txt /tmp/requirements-cpu.txt

# Copier le code applicatif avec le bon proprietaire.
COPY --chown=app:app . .

RUN chmod +x /app/scripts/entrypoint.sh \
    && mkdir -p /app/data/.cache/torch /app/data/.cache/huggingface /app/fixtures \
    && chown -R app:app /app/data /app/fixtures

USER app

EXPOSE 3001

ENTRYPOINT ["/app/scripts/entrypoint.sh"]
CMD ["python", "-m", "src.main"]
