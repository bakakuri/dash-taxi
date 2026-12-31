#!/bin/sh
# ბაზის ასლი. ინახება ბოლო 14 ცალი.  აღდგენა: README.
set -eu
cd "$(dirname "$0")/.."
D=${BACKUP_DIR:-/root/dashtaxi-backups}
umask 077
mkdir -p "$D"
F="$D/dash-$(date +%F-%H%M).sql"
docker compose exec -T db pg_dump -U postgres --clean --if-exists dash > "$F.tmp" || { rm -f "$F.tmp"; echo "$(date) ასლი ვერ შეიქმნა"; exit 1; }
gzip -f "$F.tmp" && mv "$F.tmp.gz" "$F.gz"
ls -1t "$D"/dash-*.sql.gz | tail -n +15 | xargs -r rm -f
echo "$(date) ასლი: $F.gz"
