#!/bin/sh
# საკუთარი რუკის ფილები საქართველოს რუკაზე (Planetiler).  ./scripts/setup-tiles.sh
# „./scripts/setup-tiles.sh bg“ ფონზე აგებს: SSH კავშირის გაწყვეტა აღარ აჩერებს.
set -eu
cd "$(dirname "$0")/.."
URL=${OSM_URL:-https://download.geofabrik.de/europe/georgia/georgia-latest.osm.pbf}
DIR=${TILES_DATA:-/root/dashtaxi-tiles}
IMAGE=ghcr.io/onthegomap/planetiler:0.10.2
LOG=${TILES_LOG:-/root/dashtaxi-tiles.log}
LOCK=$DIR.lock

mkdir -p "$DIR/sources"
chmod 755 "$DIR"
if [ "${1:-}" = bg ]; then
  flock -n "$LOCK" true || { echo "რუკის აგება უკვე მიმდინარეობს. ნახე: ./scripts/check.sh"; exit 0; }
  docker pull -q "$IMAGE"
  # „ssh -t“ გათიშვისას ტერმინალის პროცესებს კლავს: აგება ცალკე სესიაში გადადის.
  trap '' HUP
  setsid nohup ./scripts/setup-tiles.sh >"$LOG" 2>&1 </dev/null &
  sleep 3
  if flock -n "$LOCK" true; then echo "აგება არ დაიწყო:"; tail -n 5 "$LOG"; exit 1; fi
  echo "რუკის ფილების აგება ფონზე მიმდინარეობს (20-60 წუთი). ნახე: ./scripts/check.sh"
  tail -n 2 "$LOG"
  exit 0
fi
exec 9>"$LOCK"
flock -n 9 || { echo "რუკის აგება უკვე მიმდინარეობს."; exit 1; }
FREE=$(df -Pk "$DIR" | awk 'NR==2 {print int($4/1024)}')
[ "$FREE" -ge 4000 ] || { echo "დისკზე ადგილი ცოტაა (${FREE} MB), საჭიროა დაახლოებით 4 GB."; exit 1; }

echo "1/3 რუკის ჩამოტვირთვა (პირველ ჯერზე ზღვისა და საზღვრების ფაილებიც, დაახლოებით 1.5 GB)"
get() {
  [ -s "$DIR/sources/$1" ] && return
  curl -fsSL --retry 3 -o "$DIR/sources/$1.part" "$2"
  mv "$DIR/sources/$1.part" "$DIR/sources/$1"
}
get water-polygons-split-3857.zip https://osmdata.openstreetmap.de/download/water-polygons-split-3857.zip
get natural_earth_vector.sqlite.zip https://naciscdn.org/naturalearth/packages/natural_earth_vector.sqlite.zip
get lake_centerline.shp.zip https://github.com/acalcutt/osm-lakelines/releases/download/latest/lake_centerline.shp.zip
curl -fsSL --retry 3 -o "$DIR/sources/georgia.osm.pbf" "$URL"
docker pull -q "$IMAGE"
echo "2/3 ფილების აგება"
# საქართველოს რუკას 1 GB heap სჭირდება (512 MB არ ყოფნის); 1 GB RAM-იან სერვერზე დანარჩენს swap ფარავს.
rm -rf "$DIR/tmp"   # ჩავარდნილი აგების ნარჩენი დისკს არ უნდა იკავებდეს
docker run --rm --oom-score-adj=500 --cpu-shares=256 -e JAVA_TOOL_OPTIONS=-Xmx1g -v "$DIR:/data" "$IMAGE" \
  --osm_path=/data/sources/georgia.osm.pbf --download_dir=/data/sources --tmpdir=/data/tmp \
  --output=/data/build.pmtiles --force --languages=ka,en,ru,hy,az \
  --threads=2 --nodemap_type=sortedtable --nodemap_storage=mmap --multipolygon_geometry_storage=mmap
[ -s "$DIR/build.pmtiles" ] || { echo "აგება ვერ დასრულდა."; exit 1; }
echo "3/3 ჩართვა"
chmod 644 "$DIR/build.pmtiles"
mv "$DIR/build.pmtiles" "$DIR/georgia.pmtiles"
rm -rf "$DIR/tmp" "$DIR/sources/georgia.osm.pbf"
echo "$(date) საკუთარი რუკა მზადაა: $(du -h "$DIR/georgia.pmtiles" | cut -f1)"
