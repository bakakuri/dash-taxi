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
[ -f /root/dashtaxi-osrm/current/georgia.osrm.mldgr ] && echo "რუკა აგებულია" || echo "რუკა არ არის აგებული"
docker compose exec -T app wget -qO- -T 5 'http://osrm:5000/nearest/v1/driving/44.0914,41.5953' 2>/dev/null | grep -q '"Ok"' && echo "პასუხობს" || echo "არ პასუხობს (მარშრუტი საჯარო სერვისიდან მოდის)"

echo "== ავტომატური დავალებები"
if [ -f /etc/cron.d/dashtaxi ]; then
  for s in backup.sh watchdog.sh import-addresses.sh setup-routing.sh; do
    grep -q "$PWD/scripts/$s" /etc/cron.d/dashtaxi && echo "$s: არის" || echo "$s: აკლია"
  done
else
  echo "/etc/cron.d/dashtaxi არ არის: გაუშვი ./deploy.sh"
fi
echo "cron: $(systemctl is-active cron 2>/dev/null)"
F=$(ls -1t /root/dashtaxi-backups/dash-*.sql.gz 2>/dev/null | head -1)
echo "ბოლო ასლი: ${F:-არ არის}"

echo "== სერვერი"
echo "ჩართვისას თავისით ეშვება: docker $(systemctl is-enabled docker 2>/dev/null), caddy $(systemctl is-enabled caddy 2>/dev/null)"
df -h / | awk 'NR==2 {print "დისკი: " $3 " / " $2}'
free -m | awk '/^Mem:/ {print "მეხსიერება: " $3 " / " $2 " MB"}'
[ -f /var/run/reboot-required ] && echo "reboot: საჭიროა" || echo "reboot: არ სჭირდება"
