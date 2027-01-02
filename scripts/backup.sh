#!/bin/sh
# ბაზის ასლი. ინახება ბოლო 14 ცალი.  აღდგენა: README.
# --stdout: ახალი ასლი პირდაპირ გამოსავალზე, სერვერის გარეთ წასაღებად (იხ. offsite-backup.sh).
set -eu
cd "$(dirname "$0")/.."
D=${BACKUP_DIR:-/root/dashtaxi-backups}
umask 077
mkdir -p "$D"
dump() { docker compose exec -T db pg_dump -U postgres --clean --if-exists dash; }
if [ "${1:-}" = --stdout ]; then
  T=$(mktemp "$D/.send.XXXXXX")
  trap 'rm -f "$T"' EXIT
  dump > "$T"
  gzip -c "$T"
  date '+%F %H:%M' > "$D/.offsite" # ბოლოს როდის წაიღეს (check.sh აჩვენებს)
  exit 0
fi
F="$D/dash-$(date +%F-%H%M).sql"
dump > "$F.tmp" || { rm -f "$F.tmp"; echo "$(date) ასლი ვერ შეიქმნა"; exit 1; }
gzip -f "$F.tmp" && mv "$F.tmp.gz" "$F.gz"
ls -1t "$D"/dash-*.sql.gz | tail -n +15 | xargs -r rm -f
echo "$(date) ასლი: $F.gz"
