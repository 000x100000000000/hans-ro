FROM python:3.12-slim
WORKDIR /app
RUN pip install --no-cache-dir "psycopg[binary]>=3.2,<4"
COPY db.py game.py server.py schema.sql ./
COPY public/ ./public/
ENV COFFEE_HOST=0.0.0.0 COFFEE_PORT=8786 PYTHONUNBUFFERED=1
CMD ["python","server.py"]
