#!/usr/bin/env bash
# Farin PMIS — the elevation model of the route planner (Copernicus GLO-90) hosted on this server, so the analyses
# (profiles, cross slope, cost surfaces) do not depend on an outside elevation service.
#
#   bash /opt/farin-src/deploy/server/dem-iran.sh
#
# What it does:
#   1. downloads the Copernicus DEM GLO-90 tiles (1° × 1° GeoTIFF, public on AWS Open Data) that cover Iran
#      (about 1 GB; tiles already downloaded are kept, so a stopped run can simply be started again)
#   2. with GDAL (Ubuntu's gdal-bin package, installed if missing) joins them, encodes the heights as «terrarium» RGB
#      (height = R·256 + G + B/256 − 32768, the encoding MapLibre also reads) and cuts web map tiles, zoom 0-10
#      (about 60-90 m per pixel, the resolution of the data itself), into /var/www/farin-tiles/dem
#   3. writes /var/www/farin-tiles/dem/meta.json — the app reads the heights from these tiles from then on
# Caddy already serves /var/www/farin-tiles at /tiles/ (deploy/server/basemap-iran.sh); if not, run that script first.
# Data: Copernicus DEM © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by
# the European Union and ESA.
# Messages are in English: the Windows console that runs ssh cannot show Persian text.
set -euo pipefail

TILES=${TILES:-/var/www/farin-tiles}
WORK=${WORK:-/opt/farin-dem}
LON0=${LON0:-44}; LON1=${LON1:-63}; LAT0=${LAT0:-25}; LAT1=${LAT1:-39}   # 1° tiles: SW corners, inclusive
MAXZOOM=${MAXZOOM:-10}
BASE=https://copernicus-dem-90m.s3.amazonaws.com

say()  { printf '\n\033[1;36m==> %s\033[0m\n' "$*"; }
ok()   { printf '\033[1;32m    ✔ %s\033[0m\n' "$*"; }
die()  { printf '\n\033[1;31m✘ %s\033[0m\n' "$*"; exit 1; }
[ "$(id -u)" = 0 ] || die "Run as root."
mkdir -p "$WORK/src" "$TILES"
free_mb=$(df -Pm "$WORK" | awk 'NR==2{print $4}')
[ "${SKIP_SPACE_CHECK:-}" = 1 ] || [ "$free_mb" -ge 6000 ] || die "Only ${free_mb} MB free; about 6000 MB are needed while building (about 1.5 GB remain)."

say "1/3 Copernicus GLO-90 tiles for Iran (${LON0}-${LON1}E, ${LAT0}-${LAT1}N)"
code=$(curl -s -o /dev/null -m 30 -I -w '%{http_code}' "$BASE/Copernicus_DSM_COG_30_N35_00_E051_00_DEM/Copernicus_DSM_COG_30_N35_00_E051_00_DEM.tif" || true)
[ "$code" = 200 ] || die "$BASE did not answer from this server (HTTP $code). If it is blocked here, download the tiles on another
    computer into $WORK/src (file names as on the bucket) and run this script again: it uses what is there."
n=0; got=0
for lat in $(seq "$LAT0" "$LAT1"); do for lon in $(seq "$LON0" "$LON1"); do
  name=$(printf 'Copernicus_DSM_COG_30_N%02d_00_E%03d_00_DEM' "$lat" "$lon")
  n=$((n + 1))
  [ -s "$WORK/src/$name.tif" ] && { got=$((got + 1)); continue; }
  # a tile that is all sea does not exist on the bucket (404): skipped
  if curl -sf -m 300 --retry 3 -o "$WORK/src/$name.tif.part" "$BASE/$name/$name.tif"; then
    mv -f "$WORK/src/$name.tif.part" "$WORK/src/$name.tif"; got=$((got + 1)); printf '.'
  else rm -f "$WORK/src/$name.tif.part"; fi
done; done
echo
ok "$got of $n tiles present ($(du -sh "$WORK/src" | cut -f1))"
[ "$got" -gt 0 ] || die "No tile downloaded."

say "2/3 Terrarium encoding and web tiles (zoom 0-$MAXZOOM; this takes a while)"
if ! command -v gdal2tiles.py >/dev/null || ! command -v gdal_calc.py >/dev/null; then
  DEBIAN_FRONTEND=noninteractive apt-get install -y -q gdal-bin python3-gdal >/dev/null \
    || { apt-get update -q >/dev/null; DEBIAN_FRONTEND=noninteractive apt-get install -y -q gdal-bin python3-gdal >/dev/null; } || die "GDAL did not install (apt-get install gdal-bin python3-gdal)."
fi
ok "$(gdalinfo --version)"
rm -rf "$WORK/out" && mkdir -p "$WORK/out"
(
  cd "$WORK"
  ls src/*.tif > list.txt
  gdalbuildvrt -q -input_file_list list.txt -vrtnodata -32768 dem.vrt
  # heights in Web Mercator first (bilinear on heights, never on the encoded colours)
  gdalwarp -q -overwrite -t_srs EPSG:3857 -r bilinear -dstnodata -32768 -co TILED=YES -co COMPRESS=DEFLATE -co BIGTIFF=YES -multi -wo NUM_THREADS=ALL_CPUS dem.vrt dem3857.tif
  # sea and missing values become 0 m
  gdal_calc.py --quiet --overwrite -A dem3857.tif --outfile=h.tif --calc='where(A<-1000,0,A)+32768' --type=Float32 --NoDataValue=none --co=TILED=YES --co=COMPRESS=DEFLATE --co=BIGTIFF=YES
  gdal_calc.py --quiet --overwrite -A h.tif --outfile=r.tif --calc='floor(A/256)' --type=Byte --NoDataValue=none --co=TILED=YES --co=COMPRESS=DEFLATE
  gdal_calc.py --quiet --overwrite -A h.tif --outfile=g.tif --calc='floor(A)-floor(A/256)*256' --type=Byte --NoDataValue=none --co=TILED=YES --co=COMPRESS=DEFLATE
  gdal_calc.py --quiet --overwrite -A h.tif --outfile=b.tif --calc='floor((A-floor(A))*256)' --type=Byte --NoDataValue=none --co=TILED=YES --co=COMPRESS=DEFLATE
  gdalbuildvrt -q -separate rgb.vrt r.tif g.tif b.tif
  # nearest neighbour only: averaging encoded colours would give wrong heights
  gdal2tiles.py -q --xyz -z 0-"$MAXZOOM" -r near -w none --processes="$(nproc)" rgb.vrt out
) || die "GDAL stopped (see the message above)."
[ -n "$(find "$WORK/out/$MAXZOOM" -name '*.png' -print -quit 2>/dev/null)" ] || die "No tiles were written."
ok "$(find "$WORK/out" -name '*.png' | wc -l) tiles"

say "3/3 Publishing at /tiles/dem/"
rm -rf "$TILES/dem.new" && mv "$WORK/out" "$TILES/dem.new"
printf '{"encoding":"terrarium","source":"Copernicus DEM GLO-90","built":"%s","maxzoom":%s,"bbox":[%s,%s,%s,%s]}\n' \
  "$(date -u +%F)" "$MAXZOOM" "$LON0" "$LAT0" "$((LON1 + 1))" "$((LAT1 + 1))" > "$TILES/dem.new/meta.json"
rm -rf "$TILES/dem.old"; [ -d "$TILES/dem" ] && mv "$TILES/dem" "$TILES/dem.old"
mv "$TILES/dem.new" "$TILES/dem" && rm -rf "$TILES/dem.old"
chmod -R a+rX "$TILES/dem"
rm -f "$WORK"/*.tif "$WORK"/*.vrt "$WORK/list.txt"   # the downloaded tiles in $WORK/src are kept for a rebuild
ok "done - $(du -sh "$TILES/dem" | cut -f1) in $TILES/dem; the route planner now reads heights from this server"
grep -q 'handle_path /tiles/\*' /etc/caddy/Caddyfile 2>/dev/null || echo "    note: /tiles/ is not served yet - run deploy/server/basemap-iran.sh once."
