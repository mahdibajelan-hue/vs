#!/usr/bin/env bash
# Farin PMIS — the Iran base map of the route planner, hosted on this server (no outside map service at run time).
#
#   bash /opt/farin-src/deploy/server/basemap-iran.sh             first install, or a fresher map (run again any time)
#   MAXZOOM=15 bash /opt/farin-src/deploy/server/basemap-iran.sh  more street detail (about twice the size)
#
# What it does:
#   1. installs the pmtiles tool (from its GitHub release)
#   2. cuts Iran (with its border waters) out of the latest OpenStreetMap world build of Protomaps — only the needed
#      parts are downloaded, about 0.5-1.5 GB, into /var/www/farin-tiles/iran.pmtiles (a new file replaces the old
#      one only when it is complete)
#   3. the fonts (with Persian / Arabic letters) and map icons the style needs
#   4. makes sure Caddy serves them at /tiles/ (same address as the app, so nothing else is opened in the firewall)
# The map data is © OpenStreetMap contributors (ODbL); the app shows this credit on the map.
# Messages are in English: the Windows console that runs ssh cannot show Persian text.
set -euo pipefail

TILES=${TILES:-/var/www/farin-tiles}
MAXZOOM=${MAXZOOM:-14}
BBOX=${BBOX:-43.5,24.5,63.7,40.0}    # lon_min,lat_min,lon_max,lat_max — the same box the route check uses
WORK=${WORK:-/opt/farin-basemap}

say()  { printf '\n\033[1;36m==> %s\033[0m\n' "$*"; }
ok()   { printf '\033[1;32m    ✔ %s\033[0m\n' "$*"; }
die()  { printf '\n\033[1;31m✘ %s\033[0m\n' "$*"; exit 1; }
[ "$(id -u)" = 0 ] || die "Run as root."
mkdir -p "$TILES" "$WORK"

say "1/4 The pmtiles tool"
if ! command -v pmtiles >/dev/null; then
  tag=$(curl -sI -m 30 https://github.com/protomaps/go-pmtiles/releases/latest | sed -n 's|^[Ll]ocation: .*/tag/\(v[0-9.]*\).*|\1|p' | tr -d '\r')
  [ -n "$tag" ] || die "Could not reach GitHub to download the pmtiles tool - try again later."
  arch=$(uname -m); case "$arch" in x86_64) arch=x86_64 ;; aarch64|arm64) arch=arm64 ;; esac
  curl -sL -m 300 -o "$WORK/pmtiles.tgz" "https://github.com/protomaps/go-pmtiles/releases/download/$tag/go-pmtiles_${tag#v}_Linux_${arch}.tar.gz" \
    || die "The pmtiles tool did not download."
  tar -xzf "$WORK/pmtiles.tgz" -C "$WORK" pmtiles && install -m 755 "$WORK/pmtiles" /usr/local/bin/pmtiles
fi
ok "$(pmtiles version 2>/dev/null | head -1 || echo pmtiles)"

say "2/4 Cutting Iran out of the latest OpenStreetMap build (zoom 0-$MAXZOOM; this takes a while)"
need_mb=$(( MAXZOOM >= 15 ? 4000 : 2500 ))
free_mb=$(df -Pm "$TILES" | awk 'NR==2{print $4}')
[ "$free_mb" -ge "$need_mb" ] || die "Only ${free_mb} MB free on the disk of $TILES; about ${need_mb} MB are needed."
src=""
for i in 0 1 2 3 4 5 6 7 8 9; do
  d=$(date -u -d "-$i day" +%Y%m%d)
  code=$(curl -s -o /dev/null -m 30 -I -w '%{http_code}' "https://build.protomaps.com/$d.pmtiles" || true)
  [ "$code" = 200 ] && { src="https://build.protomaps.com/$d.pmtiles"; break; }
done
[ -n "$src" ] || die "build.protomaps.com did not answer from this server. If it is blocked here, cut the file on another computer:
      pmtiles extract https://build.protomaps.com/<YYYYMMDD>.pmtiles iran.pmtiles --bbox=$BBOX --maxzoom=$MAXZOOM
    copy it to $TILES/iran.pmtiles and run this script again (it then keeps that file)."
echo "    source: $src"
rm -f "$TILES/iran.pmtiles.part"
pmtiles extract "$src" "$TILES/iran.pmtiles.part" --bbox="$BBOX" --maxzoom="$MAXZOOM" --download-threads=4 \
  || die "The extract stopped (connection?). Run the script again; it starts over."
mv -f "$TILES/iran.pmtiles.part" "$TILES/iran.pmtiles"
ok "iran.pmtiles: $(du -h "$TILES/iran.pmtiles" | cut -f1)"
printf '{"source":"%s","built":"%s","bbox":[%s],"maxzoom":%s,"attribution":"© OpenStreetMap contributors · Protomaps"}\n' \
  "$src" "$(date -u +%F)" "$BBOX" "$MAXZOOM" > "$TILES/meta.json"

say "3/4 Fonts (with Persian letters) and map icons"
if [ -d "$WORK/assets/.git" ]; then git -C "$WORK/assets" pull -q
else
  rm -rf "$WORK/assets"
  git clone -q --depth 1 --filter=blob:none --sparse https://github.com/protomaps/basemaps-assets "$WORK/assets"
  git -C "$WORK/assets" sparse-checkout set "fonts/Noto Sans Regular" "fonts/Noto Sans Medium" "fonts/Noto Sans Italic" sprites/v4
fi
rm -rf "$TILES/fonts" "$TILES/sprites" && cp -r "$WORK/assets/fonts" "$TILES/fonts" && mkdir -p "$TILES/sprites" && cp -r "$WORK/assets/sprites/v4" "$TILES/sprites/v4"
ok "$(find "$TILES/fonts" -name '*.pbf' | wc -l) font files, $(ls "$TILES/sprites/v4" | wc -l) icon files"

say "4/4 Serving them at /tiles/"
if ! grep -q 'handle_path /tiles/\*' /etc/caddy/Caddyfile; then
  python3 - <<'PY'
import re
p = '/etc/caddy/Caddyfile'
s = open(p).read()
block = '''	# the Iran base map of the route planner (deploy/server/basemap-iran.sh): PMTiles, fonts and icons
	handle_path /tiles/* {
		root * /var/www/farin-tiles
		header Cache-Control "public, max-age=86400"
		file_server
	}
'''
s = s.replace('\thandle {\n', block + '\thandle {\n', 1)
open(p, 'w').write(s)
PY
  caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null 2>&1 || die "The Caddy settings are not valid: caddy validate --config /etc/caddy/Caddyfile"
  systemctl reload caddy
fi
chmod -R a+rX "$TILES"
ok "done - the route planner map now uses $TILES"
