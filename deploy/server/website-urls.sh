#!/usr/bin/env bash
# Farin public site: short addresses without «.html» (farin-pmis.ir/sms-templates). Run once; safe to run again.
#   bash /opt/farin-src/deploy/server/website-urls.sh
# Changes one line of /etc/caddy/Caddyfile. A copy is kept, and it is put back when Caddy does not accept the result.
set -euo pipefail
F=${CADDYFILE:-/etc/caddy/Caddyfile}
NEW='try_files {path} {path}.html /index.html'
[ -f "$F" ] || { echo "Not found: $F"; exit 1; }
if grep -qF "$NEW" "$F"; then echo "Already on. Nothing to do."; exit 0; fi
[ "$(grep -c 'try_files {path} /index.html' "$F")" = 1 ] || { echo "The expected line is not in $F. Nothing was changed."; exit 1; }
B="$F.before-website-$(date +%Y%m%d-%H%M%S)"
cp -p "$F" "$B"
sed -i "s#try_files {path} /index.html#$NEW#" "$F"
if caddy validate --config "$F" --adapter caddyfile >/dev/null 2>&1 && systemctl reload caddy; then
  echo "OK: short addresses are on. Copy of the old settings: $B"
else
  cp -p "$B" "$F"; systemctl reload caddy || true
  echo "ERROR: Caddy did not accept the change. The old settings are back."; exit 1
fi
