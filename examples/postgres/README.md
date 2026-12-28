# Postgres example (experimental)
Needs Docker Postgres and Node 22+.
```bash
docker run -d --name pg -e POSTGRES_PASSWORD=dev -p 127.0.0.1:5432:5432 postgres:16
export DATABASE_URL=postgres://postgres:dev@localhost:5432/postgres
export RPC_URL=https://soroban-testnet.stellar.org
npm install
npm start
# kill it, run npm start again, it resumes from checkpoint
```
Not integration-tested in CI yet. Handler is idempotent by event id primary key.
