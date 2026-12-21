#!/usr/bin/env bash
# Farin PMIS — the executive office's tick (every minute, each run listening ~52 s): the office's own Bale bot (meeting requests from outside people,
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
  curl -s -m "$3" -X POST "http://127.0.0.1:8000/functions/v1/$1" -H 'Content-Type: application/json' \
    -H "Authorization: Bearer $anon" -H "x-cron-secret: $sec" -d "$2"
  echo
}
# the calendar first (quick), then the bot, which keeps listening to Bale for ~52 s so answers go out within seconds
grep -q '^GOOGLE_CLIENT_ID=' "$FENV" && call office-gcal '{"action":"sync"}' 50
# the office bot's tick also sends the meetings' SMS notices: it runs when there is a Bale bot or an SMS panel key
# with «ندا» (BALE_BOT_TOKEN) the office no longer listens itself: the tick only queues and sends (and retires the old bot)
if grep -q '^BALE_BOT_TOKEN=' "$FENV"; then call office-bot '{"action":"tick","listenSec":5}' 45
elif grep -q '^BALE_OFFICE_BOT_TOKEN=' "$FENV"; then call office-bot '{"action":"tick","listenSec":52}' 75
elif grep -q '^SMS_API_KEY=' "$FENV"; then call office-bot '{"action":"tick","listenSec":5}' 30; fi
exit 0
