#!/usr/bin/env bash
# Farin PMIS — the executive office's one-minute tick: the office's own Bale bot (meeting requests from outside people,
# reminders and buttons for the executive and the office managers) and the two-way Google Calendar sync (the function
# itself asks Google only every few minutes). Installed and kept by auto-update.sh as farin-office-tick.timer.
#   bash /opt/farin-src/deploy/server/office-tick.sh        run once by hand (prints both answers)
set -uo pipefail
SUPA_DIR=${SUPA_DIR:-/opt/supabase}
FENV=$SUPA_DIR/functions.env
[ -f "$FENV" ] && [ -f "$SUPA_DIR/.env" ] || exit 0
sec=$(grep '^IM_CRON_SECRET=' "$FENV" | head -1 | cut -d= -f2- | tr -d "'")
anon=$(grep '^ANON_KEY=' "$SUPA_DIR/.env" | head -1 | cut -d= -f2- | tr -d "'\"")
[ -n "$sec" ] && [ -n "$anon" ] || exit 0
call() {
  curl -s -m 50 -X POST "http://127.0.0.1:8000/functions/v1/$1" -H 'Content-Type: application/json' \
    -H "Authorization: Bearer $anon" -H "x-cron-secret: $sec" -d "$2"
  echo
}
grep -q '^BALE_OFFICE_BOT_TOKEN=' "$FENV" && call office-bot '{"action":"tick"}'
grep -q '^GOOGLE_CLIENT_ID=' "$FENV" && call office-gcal '{"action":"sync"}'
exit 0
