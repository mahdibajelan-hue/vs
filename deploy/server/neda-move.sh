#!/usr/bin/env bash
# Farin PMIS — move «ندا» to its new Bale bot (e.g. from @igdc_mission_bot to @Neda_OfficialBot), and remove the
# retired office and issues bots.
#
#   bash /opt/farin-src/deploy/server/neda-move.sh            the move: asks the new bot's token (hidden), checks it with
#                                                             Bale, keeps the old token only as BALE_OLD_BOT_TOKEN (it now
#                                                             only points people to the new bot) and removes the retired
#                                                             bots' tokens
#   bash /opt/farin-src/deploy/server/neda-move.sh --status   how many linked people got the notice / linked again
#   bash /opt/farin-src/deploy/server/neda-move.sh --finish   after everyone has moved: removes the old bot's token;
#                                                             then the old bot can be deleted in Bale (@botfather)
#
# No token is ever printed. The functions container is restarted afterwards.
set -euo pipefail
SUPA_DIR=${SUPA_DIR:-/opt/supabase}
FILE=$SUPA_DIR/functions.env
NEW_NAME=${NEDA_NEW_NAME:-Neda_OfficialBot}

die() { printf '\033[1;31m✘ %s\033[0m\n' "$*"; exit 1; }
ok()  { printf '\033[1;32m✔ %s\033[0m\n' "$*"; }
[ "$(id -u)" = 0 ] || die "Run this script as root."
[ -f "$FILE" ] || die "$FILE is missing - is Supabase installed?"

get()     { grep "^$1=" "$FILE" | head -1 | cut -d= -f2- | sed -e "s/^'//" -e "s/'$//"; }
without() { grep -v "^$1=" "$FILE" > "$FILE.tmp" || true; mv "$FILE.tmp" "$FILE"; chmod 600 "$FILE"; }
put()     { without "$1"; printf "%s='%s'\n" "$1" "$2" >> "$FILE"; chmod 600 "$FILE"; }
restart() { (cd "$SUPA_DIR" && docker compose up -d functions >/dev/null 2>&1) && ok "functions restarted"; }
username() { curl -s -m 15 "https://tapi.bale.ai/bot$1/getMe" | sed -n 's/.*"username" *: *"\([^"]*\)".*/\1/p'; }
psqlq()   { docker exec supabase-db psql -U postgres -At -c "$1" 2>/dev/null || echo "?"; }

case "${1:-}" in
  --status)
    echo "Linked people:                     $(psqlq 'select count(*) from ms_bale_links')"
    echo "Got the move notice / linked anew: $(psqlq 'select count(*) from ms_bale_links where moved_notice_at is not null')"
    if grep -q '^BALE_OLD_BOT_TOKEN=' "$FILE"; then echo "The old bot still points people to the new one."; else echo "The move is finished (no old bot token)."; fi
    ;;
  --finish)
    grep -q '^BALE_OLD_BOT_TOKEN=' "$FILE" || die "There is no old bot token - nothing to finish."
    without BALE_OLD_BOT_TOKEN; ok "old bot token removed"; restart
    echo "Now the old bot can be deleted in Bale: @botfather → /deletebot."
    ;;
  "")
    grep -q '^BALE_OLD_BOT_TOKEN=' "$FILE" && die "A move is already under way (BALE_OLD_BOT_TOKEN is set). Use --status or --finish."
    old=$(get BALE_BOT_TOKEN)
    [ -n "$old" ] || die "BALE_BOT_TOKEN is not set - there is no bot to move from."
    read -rsp "Token of the new bot @$NEW_NAME (typing is hidden), then Enter: " new; echo
    new=$(printf '%s' "$new" | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//')
    [ -n "$new" ] || die "No token was entered - nothing changed."
    case "$new" in *"'"*|*$'\n'*) die "The token contains a ' or a line break.";; esac
    [ "$new" != "$old" ] || die "This is the token the server already uses."
    name=$(username "$new")
    [ -n "$name" ] || die "Bale did not accept this token (getMe failed) - nothing changed."
    [ "${name,,}" = "${NEW_NAME,,}" ] || die "This token belongs to @$name, not @$NEW_NAME - nothing changed."
    ok "Bale knows the new bot as @$name"
    put BALE_OLD_BOT_TOKEN "$old"
    put BALE_BOT_TOKEN "$new"
    put BALE_BOT_USERNAME "$name"
    for n in BALE_OFFICE_BOT_TOKEN IM_BALE_BOT_TOKEN IM_BALE_BOT_USERNAME; do
      grep -q "^$n=" "$FILE" && { without "$n"; ok "$n removed (retired bot)"; }
    done
    ok "«ندا» now speaks through @$name; the old bot only points people to it"
    restart
    echo "Check in a few minutes: bash $0 --status"
    ;;
  *) die "Unknown option: $1 (use no option, --status or --finish)";;
esac
