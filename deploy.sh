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

busy() { awk -v p="$(printf ':%04X' "$1")" '$4=="0A" && index($2,p) {f=1} END {exit !f}' /proc/net/tcp*; }

# პირველ გაშვებაზე ვარჩევთ რეჟიმს. სერვერზე არსებულ საიტებს არაფერს ვუცვლით.
if ! grep -q '^COMPOSE_PROFILES=' .env; then
  PORT=3000
  while busy "$PORT"; do PORT=$((PORT + 1)); done
  if busy 80 || busy 443; then PROFILE=; else PROFILE=caddy; fi
  printf 'APP_PORT=%s\nCOMPOSE_PROFILES=%s\n' "$PORT" "$PROFILE" >> .env
fi

chmod 600 .env   # პაროლებს მხოლოდ root უნდა კითხულობდეს

# განახლებამდე ვინახავთ ბაზის ასლს.
if [ -n "$(docker compose ps -q db 2>/dev/null)" ]; then ./scripts/backup.sh; fi

docker compose up -d --build
docker compose ps

# ყოველი განახლება ძველ აწყობას ტოვებს და 20 GB დისკი ივსება. ვშლით მხოლოდ უსახელო (გამოუყენებელ) image-ებს
# და build-ქეშს, რომელიც 3 დღეა არ გამოყენებულა. ბაზა, ასლები და რუკის ფაილები არ იშლება.
docker image prune -f || echo "ძველი image-ების გასუფთავება ვერ მოხერხდა."
docker builder prune -f --filter until=72h || echo "build-ქეშის გასუფთავება ვერ მოხერხდა."

if grep -q '^COMPOSE_PROFILES=$' .env && command -v caddy >/dev/null; then
  echo "საიტი ჩართულია შიდა პორტზე. დომენის მისაბმელად: ./add-caddy.sh <დომენი> (იხ. README)"
elif grep -q '^COMPOSE_PROFILES=$' .env; then
  PORT=$(sed -n 's/^APP_PORT=//p' .env)
  cat > nginx-dashtaxi.conf <<CONF
server {
    listen 80;
    server_name dashtaxi.online www.dashtaxi.online;
    location / {
        proxy_pass http://127.0.0.1:$PORT;
        proxy_set_header Host \$host;
        proxy_set_header X-Forwarded-For \$remote_addr;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }
}
CONF
  echo "80/443 დაკავებულია: საიტი ჩართულია 127.0.0.1:$PORT-ზე. არსებულ ვებსერვერს დაამატე nginx-dashtaxi.conf (იხ. README)."
fi

# მისამართების ბაზა პირველ ჯერზე აქ ივსება (რამდენიმე წუთი), შემდეგ თვეში ერთხელ.
for i in 1 2 3 4 5 6 7 8 9 10; do curl -fsS -m 10 "http://127.0.0.1:$(sed -n 's/^APP_PORT=//p' .env)/api/config" >/dev/null 2>&1 && break; sleep 3; done
if [ "$(docker compose exec -T db psql -U postgres -d dash -Atc "SELECT count(*) FROM addresses WHERE source='osm'" 2>/dev/null)" = "0" ]; then
  ./scripts/import-addresses.sh || echo "მისამართები ვერ ჩაიტვირთა. მოგვიანებით გაუშვი: ./scripts/import-addresses.sh"
fi

# საკუთარი მარშრუტის სერვერი: პირველ ჯერზე აიგება (10-30 წუთი), შემდეგ თვეში ერთხელ განახლდება.
if [ -f /root/dashtaxi-osrm/current/georgia.osrm.mldgr ]; then
  docker compose --profile routing up -d osrm
else
  if ./scripts/setup-routing.sh; then echo "საკუთარი მარშრუტის სერვერი ჩართულია."
  else echo "საკუთარი მარშრუტის სერვერი ვერ აეწყო. მოგვიანებით გაუშვი: ./scripts/setup-routing.sh bg"; fi
fi

# საკუთარი რუკის ფილები: პირველ ჯერზე ფონზე აიგება, მანამდე რუკა გარე სერვისიდან ჩანს.
if [ ! -s /root/dashtaxi-tiles/georgia.pmtiles ]; then
  ./scripts/setup-tiles.sh bg || echo "რუკის ფილების აგება ვერ დაიწყო. გაუშვი: ./scripts/setup-tiles.sh bg"
fi

# ყოველდღიური ასლი და საიტის მეთვალყურე.
if [ -d /etc/cron.d ] && [ -w /etc/cron.d ]; then
  command -v crontab >/dev/null || apt-get install -y cron
  printf '17 3 * * * root %s/scripts/backup.sh >>/var/log/dashtaxi.log 2>&1\n*/5 * * * * root %s/scripts/watchdog.sh >>/var/log/dashtaxi.log 2>&1\n41 4 3 * * root %s/scripts/import-addresses.sh >>/var/log/dashtaxi.log 2>&1\n23 3 4 * * root %s/scripts/setup-routing.sh >>/var/log/dashtaxi.log 2>&1\n17 2 5 * * root %s/scripts/setup-tiles.sh >>/var/log/dashtaxi.log 2>&1\n' "$PWD" "$PWD" "$PWD" "$PWD" "$PWD" > /etc/cron.d/dashtaxi
  chmod 644 /etc/cron.d/dashtaxi
  echo "ბაზის ასლი ყოველდღე: /root/dashtaxi-backups"
fi
