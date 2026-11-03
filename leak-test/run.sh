#!/bin/sh
# Runs a full publish with the uploader sealed off from everything but Tor,
# records every packet it sends, and fails if anything else left. Needs Docker
# and a working connection to the Tor network. Takes a few minutes, mostly
# waiting for the new onion service to be reachable.
set -e
cd "$(dirname "$0")"

[ -f ../packages/authorship/artifacts/semaphore-16.zkey ] || (cd .. && npm run fetch-artifacts)

rm -rf out && mkdir -p out
trap 'docker compose down -v --remove-orphans >/dev/null 2>&1' EXIT

docker compose build
docker compose run --rm setup
docker compose up -d seeder tor-client
docker compose up -d uploader sniffer

status=$(docker wait "$(docker compose ps -aq uploader)")
docker compose logs uploader seeder

docker compose stop sniffer
docker compose run --rm --no-deps -v "$PWD/out:/out" setup sh leak-test/analyze.sh

[ "$status" = 0 ] || { echo "FAIL: the publish itself failed (exit $status)"; exit 1; }
