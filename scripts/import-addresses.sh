#!/bin/sh
# საქართველოს მისამართების ჩატვირთვა საკუთარ ბაზაში.  ./scripts/import-addresses.sh
set -eu
cd "$(dirname "$0")/.."
URL=${OSM_URL:-https://download.geofabrik.de/europe/georgia/georgia-latest.osm.pbf}
PSQL=${PSQL:-docker compose exec -T db psql -U postgres -d dash}
command -v osmium >/dev/null || apt-get install -y osmium-tool || { apt-get update && apt-get install -y osmium-tool; }
D=$(mktemp -d /var/tmp/dt-osm.XXXXXX)
trap 'rm -rf "$D"' EXIT
IN=${OSM_FILE:-$D/all.osm.pbf}
[ -n "${OSM_FILE:-}" ] || curl -fL --retry 3 -o "$IN" "$URL"
osmium tags-filter -o "$D/some.pbf" "$IN" nwr/name nwr/addr:housenumber
osmium export -f geojsonseq --index-type=sparse_file_array,"$D/nodes.idx" -o "$D/all.geojsonseq" "$D/some.pbf"
python3 scripts/addresses.py < "$D/all.geojsonseq" > "$D/addresses.tsv"
N=$(wc -l < "$D/addresses.tsv")
[ "$N" -ge "${MIN_ROWS:-5000}" ] || { echo "ძალიან ცოტა ჩანაწერი ($N), ბაზა არ შევცვალე."; exit 1; }
{
  echo "BEGIN; DELETE FROM addresses WHERE source='osm';"
  echo 'COPY addresses(kind,name,alt,city,lat,lon,rank) FROM stdin;'
  cat "$D/addresses.tsv"
  printf '\\.\n'
  echo 'COMMIT; ANALYZE addresses;'
} | $PSQL -q -v ON_ERROR_STOP=1
echo "$(date) მისამართები ჩაიტვირთა: $N"
