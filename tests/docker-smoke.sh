#!/usr/bin/env bash
set -euo pipefail

for tool in docker curl python3; do
  command -v "$tool" >/dev/null || { echo "Fehlt: $tool" >&2; exit 1; }
done
docker compose version >/dev/null
docker info --format '{{.ServerVersion}}' >/dev/null

root="$(cd -- "$(dirname -- "$0")/.." && pwd)"
scratch="$(mktemp -d)"
chmod 700 "$scratch"
project="feeddeck-smoke-$(python3 -c 'import secrets; print(secrets.token_hex(6))')"
password="$(python3 -c 'import secrets; print(secrets.token_hex(24))')"
cp "$root/Dockerfile" "$root/compose.yaml" "$root/.dockerignore" "$root/apache-patchdeck.conf" "$scratch/"
cp -r "$root/public" "$root/app" "$scratch/"
# Docker wählt einen freien Host-Port aus; das Produktionsprojekt bleibt unberührt.
python3 - "$scratch/compose.yaml" <<'PY'
from pathlib import Path
import sys
p=Path(sys.argv[1])
s=p.read_text()
old='"127.0.0.1:8080:80"'
if s.count(old)!=1:
    raise SystemExit('Smoke-Test: Host-Port in compose.yaml nicht eindeutig')
p.write_text(s.replace(old,'"127.0.0.1::80"'))
PY
(umask 077; printf 'PATCHDECK_USER=smoke\nPATCHDECK_PASSWORD=%s\n' "$password" > "$scratch/.env")
cd "$scratch"
dc(){ docker compose -p "$project" "$@"; }
cleanup(){
  local rc=$?
  if ((rc)); then dc logs --no-color --tail=80 >&2 || true; fi
  dc down --volumes --remove-orphans >/dev/null 2>&1 || true
  cd /
  rm -rf -- "$scratch"
  exit "$rc"
}
trap cleanup EXIT
wait_ready(){
  local endpoint
  endpoint="$(dc port patchdeck 80)"
  if [[ ! "$endpoint" =~ ^127\.0\.0\.1:[0-9]+$ ]]; then
    echo "Unerwarteter Host-Port: $endpoint" >&2; return 1
  fi
  base="http://$endpoint"
  for ((i=0;i<30;i++)); do
    if [[ "$(curl -fsS --max-time 2 "$base/healthz" 2>/dev/null || true)" == ok ]]; then return 0; fi
    sleep 1
  done
  echo 'Container wurde nicht bereit.' >&2; return 1
}
get(){ curl -fsS --max-time 12 --user "smoke:$password" "$base$1"; }
patch(){ curl -fsS --max-time 10 --user "smoke:$password" -X PATCH -H 'Content-Type: application/json' --data "$1" "$base/api/state"; }
verify_state(){
  python3 -c 'import sys,json; s=json.load(sys.stdin); assert s["terms"]=="nginx: 4"; assert s["read"]==["https://example.test/one"]'
}
dc up --build -d
wait_ready
for path in / /api/state /app.js; do
  test "$(curl -sS --max-time 8 -o /dev/null -w '%{http_code}' "$base$path")" = 401
done
get / > index.html
grep -q '<title>TechDeck' index.html
get /shared-state.js > shared-state.js
grep -q 'createSharedStore' shared-state.js
get /feed/ubuntu > feed.xml
grep -q '<rss' feed.xml
patch '{"terms":"nginx: 4"}' >/dev/null
patch '{"read":{"add":["https://example.test/one"]}}' >/dev/null
get /api/state | verify_state
dc up -d --force-recreate --no-deps patchdeck
wait_ready
get /api/state | verify_state
echo 'Docker-Smoke-Test bestanden: Build, Start, Anmeldung, Live-Feed und SQLite nach Neuerstellung.'
