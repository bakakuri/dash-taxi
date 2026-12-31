#!/bin/sh
# საკუთარი მარშრუტის სერვერი (OSRM) საქართველოს რუკაზე.  ./scripts/setup-routing.sh
# „./scripts/setup-routing.sh bg“ ფონზე აგებს: SSH კავშირის გაწყვეტა აღარ აჩერებს.
set -eu
cd "$(dirname "$0")/.."
URL=${OSM_URL:-https://download.geofabrik.de/europe/georgia/georgia-latest.osm.pbf}
DIR=${OSRM_DATA:-/root/dashtaxi-osrm}
IMAGE=ghcr.io/project-osrm/osrm-backend:v26.11.0-debian
LOG=${ROUTING_LOG:-/root/dashtaxi-routing.log}
LOCK=$DIR.lock

mkdir -p "$DIR"
if [ "${1:-}" = bg ]; then
  flock -n "$LOCK" true || { echo "აგება უკვე მიმდინარეობს. ნახე: ./scripts/check.sh"; exit 0; }
  # რაც მაშინვე ჩავარდებოდა, აქვე გამოჩნდეს.
  docker pull -q "$IMAGE"
  docker run --rm "$IMAGE" test -f /opt/car.lua || { echo "გამოსახულებაში /opt/car.lua არ არის."; exit 1; }
  # „ssh -t“ გათიშვისას ტერმინალის პროცესებს კლავს: აგება ცალკე სესიაში გადადის.
  trap '' HUP
  setsid nohup ./scripts/setup-routing.sh >"$LOG" 2>&1 </dev/null &
  sleep 3
  if flock -n "$LOCK" true; then echo "აგება არ დაიწყო:"; tail -n 5 "$LOG"; exit 1; fi
  echo "აგება ფონზე მიმდინარეობს (10-30 წუთი). ნახე: ./scripts/check.sh"
  tail -n 2 "$LOG"
  exit 0
fi
# ერთდროულად ორი აგება ერთმანეთს გააფუჭებდა.
exec 9>"$LOCK"
flock -n 9 || { echo "აგება უკვე მიმდინარეობს."; exit 1; }
FREE=$(df -Pk "$DIR" | awk 'NR==2 {print int($4/1024)}')
[ "$FREE" -ge 4000 ] || { echo "დისკზე ადგილი ცოტაა (${FREE} MB), საჭიროა დაახლოებით 4 GB."; exit 1; }

rm -rf "$DIR/build"
mkdir "$DIR/build"
echo "1/4 რუკის ჩამოტვირთვა"
curl -fsSL --retry 3 -o "$DIR/build/georgia.osm.pbf" "$URL"
docker pull -q "$IMAGE"
run() { docker run --rm -v "$DIR/build:/data" "$IMAGE" "$@"; }
serve() { [ ! -f "$DIR/current/georgia.osrm.mldgr" ] || docker compose --profile routing up -d --force-recreate osrm; }

# აგებას მეხსიერება სჭირდება, ამიტომ ძველი სერვერი ჩერდება; ამ დროს მარშრუტი საჯარო სერვისიდან მოდის.
# თუ აგება ჩავარდა, ძველი ისევ ირთვება.
docker compose --profile routing stop osrm >/dev/null 2>&1 || true
trap serve EXIT
echo "2/4 გზების ამოღება"
run osrm-extract --threads 1 -p /opt/car.lua /data/georgia.osm.pbf
echo "3/4 დაყოფა"
run osrm-partition --threads 1 /data/georgia.osrm
echo "4/4 მორგება"
run osrm-customize --threads 1 /data/georgia.osrm
[ -f "$DIR/build/georgia.osrm.mldgr" ] || { echo "აგება ვერ დასრულდა."; exit 1; }
rm -f "$DIR/build/georgia.osm.pbf"

rm -rf "$DIR/old"
[ ! -d "$DIR/current" ] || mv "$DIR/current" "$DIR/old"
mv "$DIR/build" "$DIR/current"
rm -rf "$DIR/old"
echo "$(date) საკუთარი მარშრუტის სერვერი მზადაა"
