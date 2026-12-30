#!/bin/sh
# სერვერზე უკვე მომუშავე Caddy-ს ამატებს dashtaxi.online-ს. სხვა საიტებს არ ცვლის.
set -eu
cd "$(dirname "$0")"
F=${CADDYFILE:-/etc/caddy/Caddyfile}
PORT=$(sed -n 's/^APP_PORT=//p' .env 2>/dev/null)
[ -n "$PORT" ] || { echo "ჯერ გაუშვი ./deploy.sh"; exit 1; }
if grep -rq 'dashtaxi\.online' "$(dirname "$F")"; then
  echo "Caddy-ის კონფიგურაციაში dashtaxi.online უკვე წერია, არაფერი შევცვალე."; exit 1
fi
cp "$F" "$F.before-dashtaxi"
printf '\ndashtaxi.online {\n\treverse_proxy 127.0.0.1:%s\n}\n\nwww.dashtaxi.online {\n\tredir https://dashtaxi.online{uri} permanent\n}\n' "$PORT" >> "$F"
if caddy validate --config "$F" --adapter caddyfile && systemctl reload caddy; then
  echo "მზადაა: https://dashtaxi.online"
else
  cp "$F.before-dashtaxi" "$F"; systemctl reload caddy || true
  echo "ვერ ჩაირთო, ძველი კონფიგურაცია აღვადგინე."; exit 1
fi
