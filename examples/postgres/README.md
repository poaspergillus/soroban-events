# Postgres example
Needs Postgres and Node 22.12+.
```bash
docker run -d --name pg -e POSTGRES_PASSWORD=pg -p 5432:5432 postgres:17
export DATABASE_URL=postgres://postgres:pg@localhost:5432/postgres
export RPC_URL=https://soroban-testnet.stellar.org
npm install
npm start
```
Kill and restart: resumes from checkpoint, dedupe by event id. Postgres and Redis integration run in CI.
