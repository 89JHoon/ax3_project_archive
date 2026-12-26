FROM python:3.11-slim
WORKDIR /app
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 APP_ENV=production PORT=8000
COPY requirements.txt .
RUN python -m pip install --no-cache-dir -r requirements.txt
COPY main.py .
COPY src ./src
USER 10001:10001
CMD ["sh","-c","exec python -m uvicorn main:app --host 0.0.0.0 --port \"$PORT\""]
