#!/usr/bin/env bash
# Runs the integration tests against a throwaway API and database (see docker-compose.yml).
# The development stack and its database are not touched.
#
#   ./run.sh                      run everything
#   ./run.sh src/tests/auth.test.ts   arguments are passed on to vitest
#   BUILD=1 ./run.sh              rebuild the API image first, e.g. after a Ruby update
#   KEEP=1 ./run.sh               leave the stack running afterwards
set -euo pipefail

cd "$(dirname "$0")"

export API_PORT="${API_PORT:-38101}"
export API_BASE_URL="http://localhost:$API_PORT"
HOST_UID="$(id -u)"
HOST_GID="$(id -g)"
export HOST_UID HOST_GID

cleanup() {
  status=$?
  if [ "$status" -ne 0 ]; then
    echo "==> Failed. Last API log lines:" >&2
    docker compose logs --tail 100 apir >&2 || true
  fi
  if [ -z "${KEEP:-}" ]; then
    docker compose down --volumes >/dev/null 2>&1 || true
  fi
  exit "$status"
}
trap cleanup EXIT

if [ -n "${BUILD:-}" ]; then
  echo "==> Building the API image..."
  docker compose build --pull apir
fi

echo "==> Starting a fresh API stack..."
docker compose down --volumes >/dev/null 2>&1 || true
docker compose up -d

if [ ! -d node_modules ]; then
  echo "==> Installing dependencies..."
  npm ci
fi

echo "==> Waiting for the API..."
for i in $(seq 1 180); do
  if curl -sfL -o /dev/null "$API_BASE_URL/health"; then
    break
  fi
  if [ -z "$(docker compose ps -q --status running apir)" ]; then
    echo "The API stopped while starting" >&2
    exit 1
  fi
  if [ "$i" -eq 180 ]; then
    echo "The API did not become healthy in time" >&2
    exit 1
  fi
  sleep 1
done

echo "==> Seeding test data..."
docker compose exec -T mysql mysql -uroot dime < src/helpers/seed.sql

echo "==> Checking types..."
npm run generate-types
npx tsc --noEmit

echo "==> Running integration tests..."
npx vitest run "$@"
