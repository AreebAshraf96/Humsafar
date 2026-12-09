FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    REQUEST_API_PORT=8080 \
    REQUESTS_DB=/data/requests.sqlite3

WORKDIR /service
COPY server.py ./server.py
RUN mkdir -p /data && useradd --system --uid 10001 --create-home service \
    && chown -R service:service /service /data

USER service
EXPOSE 8080
CMD ["python", "server.py"]
