#!/bin/sh
# სერვერზე უკვე მომუშავე Caddy-ს ამატებს ახალ მისამართს. არსებულ ჩანაწერებს არ ცვლის.
#   ./add-caddy.sh new.dashtaxi.online
set -eu
cd "$(dirname "$0")"
D=${1:?"მიუთითე დომენი, მაგ.: ./add-caddy.sh new.dashtaxi.online"}
case $D in *[!a-z0-9.-]*) echo "არასწორი დომენი"; exit 1;; esac
F=${CADDYFILE:-/etc/caddy/Caddyfile}
PORT=$(sed -n 's/^APP_PORT=//p' .env 2>/dev/null)
[ -n "$PORT" ] || { echo "ჯერ გაუშვი ./deploy.sh"; exit 1; }
RE=$(printf '%s' "$D" | sed 's/\./\\./g')
if grep -rqE "^([^#]*[[:space:],/])?${RE}([[:space:],:{]|\$)" "$(dirname "$F")"; then
  echo "Caddy-ის კონფიგურაციაში $D უკვე წერია, არაფერი შევცვალე."; exit 1
fi
cp "$F" "$F.before-dashtaxi"
printf '\n%s {\n\treverse_proxy 127.0.0.1:%s\n}\n' "$D" "$PORT" >> "$F"
if caddy validate --config "$F" --adapter caddyfile && systemctl reload caddy; then
  echo "მზადაა: https://$D"
else
  cp "$F.before-dashtaxi" "$F"; systemctl reload caddy || true
  echo "ვერ ჩაირთო, ძველი კონფიგურაცია აღვადგინე."; exit 1
fi
