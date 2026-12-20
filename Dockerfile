FROM node:24-bookworm-slim AS client
WORKDIR /app
COPY package*.json tsconfig.json ./
RUN npm ci
COPY web web
COPY data data
COPY sql sql
ENV VITE_USE_API=true
RUN npm run build

FROM python:3.12-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY api api
COPY data data
COPY sql sql
COPY --from=client /app/dist dist
USER 10001
EXPOSE 8000
CMD ["sh","-c","python -m api.db && exec uvicorn api.main:app --host 0.0.0.0 --port 8000"]
