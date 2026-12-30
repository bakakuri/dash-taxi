#!/bin/sh
# Ubuntu/Debian VPS-ზე გაშვება და განახლება:  sudo ./deploy.sh
set -eu
cd "$(dirname "$0")"

command -v docker >/dev/null || curl -fsSL https://get.docker.com | sh

# მცირე მეხსიერებიან სერვერზე აწყობას swap სჭირდება.
if [ "$(awk '/MemTotal/{print int($2/1024)}' /proc/meminfo)" -lt 2500 ] && [ -z "$(swapon --noheadings)" ]; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

if [ ! -f .env ]; then
  umask 077
  ADMIN=$(openssl rand -hex 12)
  printf 'DOMAIN=dashtaxi.online\nDB_PASSWORD=%s\nADMIN_PASSWORD=%s\n' "$(openssl rand -hex 24)" "$ADMIN" > .env
  echo "ადმინის პაროლი (შეინახე): $ADMIN"
fi

docker compose up -d --build
docker compose ps
