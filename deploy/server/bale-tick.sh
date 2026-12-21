#!/usr/bin/env bash
# Farin PMIS — «ندا», the one Farin bot (the former mission bot): its one-minute tick: reads what travellers sent in Bale (notes, voice, photos, locations,
# button presses) and sends the 07:30 visit-plan brief and the 20:00 summary. Installed and kept by auto-update.sh as the
# systemd timer farin-bale-tick.timer; it only calls the local «bale-bot» function, so it is cheap.
#   bash /opt/farin-src/deploy/server/bale-tick.sh        run once by hand (prints the answer)
set -uo pipefail
SUPA_DIR=${SUPA_DIR:-/opt/supabase}
FENV=$SUPA_DIR/functions.env
[ -f "$FENV" ] && [ -f "$SUPA_DIR/.env" ] || exit 0
grep -q '^BALE_BOT_TOKEN=' "$FENV" || exit 0
sec=$(grep '^IM_CRON_SECRET=' "$FENV" | head -1 | cut -d= -f2- | tr -d "'")
anon=$(grep '^ANON_KEY=' "$SUPA_DIR/.env" | head -1 | cut -d= -f2- | tr -d "'\"")
[ -n "$sec" ] && [ -n "$anon" ] || exit 0
# «ندا» listens for ~50 s of each minute (long polling), so answers — the office's conversations too — go out at once
curl -s -m 80 -X POST http://127.0.0.1:8000/functions/v1/bale-bot -H 'Content-Type: application/json' \
  -H "Authorization: Bearer $anon" -H "x-cron-secret: $sec" -d '{"action":"tick","listenSec":50}'
echo
