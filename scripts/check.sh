#!/bin/sh
# სერვერის შემოწმება. არაფერს ცვლის; პაროლებს და პირად მონაცემებს არ აჩვენებს.  ./scripts/check.sh
cd "$(dirname "$0")/.." || exit 1
PSQL=${PSQL:-docker compose exec -T db psql -U postgres -d dash}
env_of() { sed -n "s/^$1=//p" .env 2>/dev/null; }
DOMAIN=$(env_of DOMAIN); PORT=$(env_of APP_PORT)

echo "== კოდი"; git log --oneline -1
echo "== კონტეინერები"; docker compose --profile routing --profile caddy ps -a --format '{{.Service}}: {{.Status}}'

echo "== საიტი"
curl -fsS -m 10 -o /dev/null "http://127.0.0.1:${PORT:-3000}/api/config" && echo "შიგნიდან: მუშაობს" || echo "შიგნიდან: არ პასუხობს"
for h in "${DOMAIN:-dashtaxi.online}" "www.${DOMAIN:-dashtaxi.online}"; do
  echo "https://$h: $(curl -s -o /dev/null -m 15 -w '%{http_code}' "https://$h/")"
done

echo "== ბაზა"
$PSQL -At <<'SQL'
SELECT 'მძღოლები: ' || coalesce(string_agg(status || ' ' || n, ', '), '0') FROM (SELECT status, count(*) n FROM drivers GROUP BY status ORDER BY status) x;
SELECT 'შეკვეთები: ' || coalesce(string_agg(status || ' ' || n, ', '), '0') FROM (SELECT status, count(*) n FROM orders GROUP BY status ORDER BY status) x;
SELECT 'ბოლო შეკვეთა: ' || coalesce(to_char(max(created_at) AT TIME ZONE 'Asia/Tbilisi', 'YYYY-MM-DD HH24:MI'), 'არ არის') FROM orders;
SELECT 'ადგილები: ' || count(*) || ', ფიქსირებული ფასით: ' || count(*) FILTER (WHERE prices <> '{}') FROM places;
SELECT 'მისამართები: ' || count(*) FROM addresses;
SELECT 'დისპეტჩერის ნომერი: ' || CASE WHEN EXISTS (SELECT 1 FROM settings WHERE key='dispatcher_phone' AND value <> '') THEN 'შეყვანილია' ELSE 'ცარიელია' END;
SQL

echo "== მარშრუტის სერვერი"
OSRM=${OSRM_DATA:-/root/dashtaxi-osrm}
LOG=${ROUTING_LOG:-/root/dashtaxi-routing.log}
last_log() { [ -f "$LOG" ] && tail -n 4 "$LOG" | cut -c1-100; }
if [ -f "$OSRM.lock" ] && ! flock -n "$OSRM.lock" true; then
  echo "აგება მიმდინარეობს, დაელოდე:"; last_log
elif [ ! -f "$OSRM/current/georgia.osrm.mldgr" ]; then
  echo "რუკა არ არის აგებული და აგება არ მიმდინარეობს"; last_log
elif docker compose exec -T app wget -qO- -T 5 'http://osrm:5000/nearest/v1/driving/44.0914,41.5953' 2>/dev/null | grep -q '"Ok"'; then
  echo "მუშაობს"
else
  echo "რუკა აგებულია, მაგრამ სერვერი არ პასუხობს:"; docker compose --profile routing logs --tail 4 osrm 2>&1 | cut -c1-100
fi

echo "== საკუთარი რუკა"
TILES=${TILES_DATA:-/root/dashtaxi-tiles}
TLOG=${TILES_LOG:-/root/dashtaxi-tiles.log}
tiles_log() { [ -f "$TLOG" ] && sed 's/\x1b\[[0-9;]*m//g' "$TLOG" | grep -E '^[0-9]/3|ERR|Exception|OutOfMemory|curl:' | grep -v '^[[:space:]]' | tail -n 3; }
if [ -f "$TILES.lock" ] && ! flock -n "$TILES.lock" true; then
  echo "აგება მიმდინარეობს, დაელოდე:"; tiles_log
elif [ ! -s "$TILES/georgia.pmtiles" ]; then
  echo "ჯერ არ არის აგებული (რუკა დროებით გარე სერვისიდან ჩანს)"; tiles_log
elif curl -fs -m 10 -o /dev/null "http://127.0.0.1:${PORT:-3000}/api/tiles"; then
  echo "მუშაობს საკუთარი სერვერიდან: $(du -h "$TILES/georgia.pmtiles" | cut -f1), აგებულია $(date -r "$TILES/georgia.pmtiles" +%F)"
else
  echo "ფაილი აგებულია, მაგრამ საიტი ვერ კითხულობს"
fi

echo "== ავტომატური დავალებები"
if [ -f /etc/cron.d/dashtaxi ]; then
  for s in backup.sh watchdog.sh import-addresses.sh setup-routing.sh setup-tiles.sh; do
    grep -q "$PWD/scripts/$s" /etc/cron.d/dashtaxi && echo "$s: არის" || echo "$s: აკლია"
  done
else
  echo "/etc/cron.d/dashtaxi არ არის: გაუშვი ./deploy.sh"
fi
echo "cron: $(systemctl is-active cron 2>/dev/null)"
F=$(ls -1t /root/dashtaxi-backups/dash-*.sql.gz 2>/dev/null | head -1)
echo "ბოლო ასლი: ${F:-არ არის}"
echo "სერვერის გარეთ ბოლოს წაღებული: $(cat /root/dashtaxi-backups/.offsite 2>/dev/null || echo არასდროს)"

echo "== სერვერი"
echo "ჩართვისას თავისით ეშვება: docker $(systemctl is-enabled docker 2>/dev/null), caddy $(systemctl is-enabled caddy 2>/dev/null)"
df -h / | awk 'NR==2 {print "დისკი: " $3 " / " $2}'
free -m | awk '/^Mem:/ {print "მეხსიერება: " $3 " / " $2 " MB"} /^Swap:/ {print "swap: " $3 " / " $2 " MB"}'
[ -f /var/run/reboot-required ] && echo "reboot: საჭიროა" || echo "reboot: არ სჭირდება"
