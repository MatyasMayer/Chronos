#!/bin/sh
# Copy this folder out of the repo first, then run it there (Git Bash on Windows). Starts a throwaway PostgreSQL 18 on port 54866.
# pg_dump and pg_restore are not in embedded-postgres: unpack the PostgreSQL 18 binaries zip into ./edb for t7 "restored backup" and t8.
set -e; cd "$(dirname "$0")"; ROOT=$(pwd -W 2>/dev/null || pwd)
(cd spike && npm ci && npm rebuild); (cd p8 && npm ci && npm rebuild)
BIN=$(ls -d "$ROOT"/spike/node_modules/@embedded-postgres/*/native/bin)
printf 'chronos' > pw.txt
"$BIN/initdb" -D "$ROOT/pgdata" -U chronos --pwfile=pw.txt -A scram-sha-256 -E UTF8 --locale=C > /dev/null
"$BIN/pg_ctl" -D "$ROOT/pgdata" -o "-p 54866 -c listen_addresses=127.0.0.1" -l pg.log -w start > /dev/null 2>&1
(cd spike && node reset.mjs p7 p8 && cd p7 && npx prisma migrate deploy && npx prisma generate)
echo 'DATABASE_URL="postgres://chronos:chronos@127.0.0.1:54866/p8"' > p8/.env
(cd p8 && DO_NOT_TRACK=1 npx prisma db migrate --yes)
(cd spike && mkdir -p dist logs && sh build.sh && npx playwright-core install webkit)
echo "ready. Stop with: $BIN/pg_ctl -D $ROOT/pgdata stop -m fast"
