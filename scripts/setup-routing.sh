#!/bin/sh
# საკუთარი მარშრუტის სერვერი (OSRM) საქართველოს რუკაზე.  ./scripts/setup-routing.sh
set -eu
cd "$(dirname "$0")/.."
URL=${OSM_URL:-https://download.geofabrik.de/europe/georgia/georgia-latest.osm.pbf}
DIR=${OSRM_DATA:-/root/dashtaxi-osrm}
IMAGE=ghcr.io/project-osrm/osrm-backend:26.11.0

mkdir -p "$DIR"
FREE=$(df -Pk "$DIR" | awk 'NR==2 {print int($4/1024)}')
[ "$FREE" -ge 4000 ] || { echo "დისკზე ადგილი ცოტაა (${FREE} MB), საჭიროა დაახლოებით 4 GB."; exit 1; }

rm -rf "$DIR/build"
mkdir "$DIR/build"
curl -fL --retry 3 -o "$DIR/build/georgia.osm.pbf" "$URL"
docker pull -q "$IMAGE"
run() { docker run --rm -v "$DIR/build:/data" "$IMAGE" "$@"; }
serve() { [ ! -f "$DIR/current/georgia.osrm.mldgr" ] || docker compose --profile routing up -d --force-recreate osrm; }

# აგებას მეხსიერება სჭირდება, ამიტომ ძველი სერვერი ჩერდება; ამ დროს მარშრუტი საჯარო სერვისიდან მოდის.
# თუ აგება ჩავარდა, ძველი ისევ ირთვება.
docker compose --profile routing stop osrm >/dev/null 2>&1 || true
trap serve EXIT
run osrm-extract --threads 1 -p /opt/car.lua /data/georgia.osm.pbf
run osrm-partition --threads 1 /data/georgia.osrm
run osrm-customize --threads 1 /data/georgia.osrm
[ -f "$DIR/build/georgia.osrm.mldgr" ] || { echo "აგება ვერ დასრულდა."; exit 1; }
rm -f "$DIR/build/georgia.osm.pbf"

rm -rf "$DIR/old"
[ ! -d "$DIR/current" ] || mv "$DIR/current" "$DIR/old"
mv "$DIR/build" "$DIR/current"
rm -rf "$DIR/old"
echo "$(date) საკუთარი მარშრუტის სერვერი მზადაა"
