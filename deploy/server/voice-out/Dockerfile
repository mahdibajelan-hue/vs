FROM python:3.13-slim
ARG PIP_INDEX_URL=https://pypi.org/simple
RUN pip install --no-cache-dir --disable-pip-version-check piper-tts==1.9.3 onnxruntime==1.32.0 numpy==2.6.0 lameenc==1.9.0
COPY say.py reading.py g2p.py check.py words.tsv sentences.tsv persian-g2p-tiny.safetensors /app/
USER 65534:65534
ENV PYTHONDONTWRITEBYTECODE=1 OMP_NUM_THREADS=2 OPENBLAS_NUM_THREADS=2 MALLOC_ARENA_MAX=2
CMD ["python", "/app/say.py"]
