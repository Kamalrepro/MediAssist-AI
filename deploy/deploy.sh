#!/usr/bin/env sh
# One-command deploy/update on the server: builds the frontend, rebuilds the API and rolls the stack.
set -eu
cd "$(dirname "$0")/.."
git pull --ff-only
(cd frontend && npm ci && npm run build)
DC="docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env"
$DC build api
# Migrations run once here, not in every replica (replicas start with RUN_MIGRATIONS=0).
$DC up -d redis
$DC run --rm --no-deps api alembic upgrade head
$DC up -d --scale api="${API_REPLICAS:-3}"
sleep 10
curl -fsS "https://$(grep ^DOMAIN= deploy/.env | cut -d= -f2)/api/ready" && echo " <- deploy healthy"
