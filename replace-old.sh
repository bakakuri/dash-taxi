#!/bin/sh
# dashtaxi.online-ზე ძველ საიტს ახლით ცვლის.
#   ./replace-old.sh           გადართვა: ძველი ჩერდება, ასლი ინახება /root/dashtaxi-old-ში
#   ./replace-old.sh --delete  ძველი საიტის ფაილების საბოლოო წაშლა (ასლი რჩება)
set -eu
cd "$(dirname "$0")"
F=${CADDYFILE:-/etc/caddy/Caddyfile}
B=${BACKUP_DIR:-/root/dashtaxi-old}
UNITS=${UNIT_DIR:-/etc/systemd/system}
OLD_PORT=4173

if [ "${1:-}" = "--delete" ]; then
  [ -f "$B/app.tar.gz" ] || { echo "ასლი არ არსებობს, არაფერი წავშალე."; exit 1; }
  DIR=$(cat "$B/dir")
  case $DIR in /*/*) ;; *) echo "საეჭვო საქაღალდე: $DIR, არაფერი წავშალე."; exit 1;; esac
  case "$(pwd)/" in "$DIR"/*) echo "საქაღალდე ახალ პროექტს შეიცავს, არ ვშლი."; exit 1;; esac
  UNIT=$(cat "$B/unit")
  rm -rf -- "$DIR"
  [ -n "$UNIT" ] && rm -f -- "$UNITS/$UNIT" && systemctl daemon-reload
  echo "ძველი საიტი წაიშალა: $DIR. ასლი: $B/app.tar.gz"
  exit 0
fi

PORT=$(sed -n 's/^APP_PORT=//p' .env 2>/dev/null)
[ -n "$PORT" ] && curl -fsS --retry 40 --retry-delay 3 --retry-all-errors "http://127.0.0.1:$PORT/api/config" >/dev/null ||
  { echo "ახალი საიტი არ პასუხობს (ჯერ ./deploy.sh). ძველს არ შევეხე."; exit 1; }
mkdir -p "$B" && chmod 700 "$B"

# ვპოულობთ ძველ პროცესს, მის სერვისს და საქაღალდეს.
PID=$(ss -ltnpH "sport = :$OLD_PORT" | sed -n 's/.*pid=\([0-9]*\).*/\1/p' | head -1)
UNIT=; DIR=
if [ -n "$PID" ]; then
  DIR=$(readlink "/proc/$PID/cwd" || true)
  UNIT=$(sed -n 's#.*/\([^/]*\.service\)$#\1#p' "/proc/$PID/cgroup" | head -1)
  case $UNIT in pm2*|user@*|caddy*|docker*|ssh*) UNIT=;; esac
  case $DIR in /*/*)
    tar -czf "$B/app.tar.gz" --exclude=node_modules -C "$DIR" .
    [ -n "$UNIT" ] && cp "$UNITS/$UNIT" "$B/" 2>/dev/null || true ;;
    *) DIR= ;;
  esac
fi
printf '%s\n' "$DIR" > "$B/dir"; printf '%s\n' "$UNIT" > "$B/unit"

cp "$F" "$B/Caddyfile.old"
python3 - "$F" "$PORT" <<'PY'
import re, sys
path, port = sys.argv[1], sys.argv[2]
out, block, depth = [], [], 0
for line in open(path).read().split('\n'):
    block.append(line)
    depth += line.count('{') - line.count('}')
    if depth == 0:
        head = next((l for l in block if l.strip()), '').split('{')[0].strip()
        # ძველი ბლოკები, რომლებსაც ახლები ცვლის
        if not (head == 'dashtaxi.online' or re.fullmatch(r'http://[0-9.]+', head)):
            out += block
        block = []
out += block
text = '\n'.join(out).strip()
text += '''

dashtaxi.online {
	encode gzip
	header Strict-Transport-Security "max-age=31536000"
	reverse_proxy 127.0.0.1:%s
}
''' % port
if 'www.dashtaxi.online' not in text:
    text += '\nwww.dashtaxi.online {\n\tredir https://dashtaxi.online{uri} permanent\n}\n'
open(path, 'w').write(text)
PY
if ! { caddy validate --config "$F" --adapter caddyfile >/dev/null 2>&1 && systemctl reload caddy; }; then
  cp "$B/Caddyfile.old" "$F"; systemctl reload caddy || true
  echo "ვერ გადაირთო, ძველი კონფიგურაცია აღვადგინე."; exit 1
fi
if [ -n "$UNIT" ]; then systemctl disable --now "$UNIT"; echo "ძველი სერვისი გაჩერდა: $UNIT"
else echo "ძველი პროცესი ავტომატურად ვერ გავაჩერე (PID: ${PID:-არ არის}). გამომიგზავნე ეს ტექსტი."; fi
echo "მზადაა: https://dashtaxi.online   ძველის საქაღალდე: ${DIR:-ვერ ვიპოვე}, ასლი: $B"
