# Build from the repository root: docker build -f apps/ai/Dockerfile .
FROM python:3.13-slim-bookworm
WORKDIR /app/apps/ai
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PYTHON_DOTENV_DISABLED=1 \
    AI_ENV=production \
    AI_HOST=0.0.0.0 \
    PORT=5000 \
    AI_LLM_PROVIDER=chatgpt \
    RAG_RETRIEVAL_PROVIDER=bm25_source_balanced \
    RAG_LIVE_SERVICES=true \
    RAG_CONTEXT_SELECTION=source_scoped \
    RAG_RUNTIME_CORPUS_FILE=./rag/runtime/curated-care-v1/corpus.json \
    RAG_KNOWLEDGE_DIR=/data/knowledge \
    XDG_DATA_HOME=/data \
    CV_WEIGHTS_DIR=/data/cv-weights
RUN apt-get update \
    && apt-get install -y --no-install-recommends libgomp1 libglib2.0-0 \
    && rm -rf /var/lib/apt/lists/*
COPY apps/ai/requirements-rag.lock.txt ./requirements-rag.lock.txt
COPY apps/ai/requirements-cv.txt ./requirements-cv.txt
RUN pip install --no-cache-dir -r requirements-rag.lock.txt -r requirements-cv.txt \
    && groupadd --gid 10001 salon \
    && useradd --uid 10001 --gid salon --create-home salon \
    && mkdir -p /data/RAGSalon /data/knowledge /data/cv-weights /app/apps/api/cv/weights \
    && chown -R salon:salon /data /app/apps/api/cv/weights \
    && chmod 700 /data/RAGSalon
COPY apps/ai/app ./app
COPY apps/ai/rag/runtime ./rag/runtime
COPY apps/api/cv/module_loader.py /app/apps/api/cv/module_loader.py
COPY apps/api/cv/01_klasifikasi /app/apps/api/cv/01_klasifikasi
COPY apps/api/cv/02_segmentasi /app/apps/api/cv/02_segmentasi
COPY apps/api/cv/03_geometri_satuan_kepala /app/apps/api/cv/03_geometri_satuan_kepala
COPY apps/api/cv/04_pipeline /app/apps/api/cv/04_pipeline
COPY apps/api/cv/weights/hair_segmentation.onnx /app/apps/api/cv/weights/hair_segmentation.onnx
COPY apps/api/cv/weights/person_segmentation_lraspp.onnx /app/apps/api/cv/weights/person_segmentation_lraspp.onnx
COPY apps/api/cv/experiments/partner-20261114-threeclass-corrected-seed42/weights/hair_type.onnx /app/apps/api/cv/experiments/partner-20261114-threeclass-corrected-seed42/weights/hair_type.onnx
USER salon
EXPOSE 5000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD python -c "import os,urllib.request; urllib.request.urlopen('http://127.0.0.1:'+os.environ['PORT']+'/ai/health',timeout=3)"
CMD ["sh", "-c", "exec python -m uvicorn app.main:app --host \"$AI_HOST\" --port \"$PORT\""]
