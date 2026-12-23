#!/usr/bin/env bash
# Farin PMIS — an encrypted backup kept away from this server (S3-compatible object storage, e.g. ArvanCloud Object Storage):
# the database, the uploaded files and the settings with the trust center's keys. Everything is encrypted here first
# (AES-256, your passphrase); the storage service never sees the contents, and changed data is noticed when it is read back.
#
#   bash /opt/farin-src/deploy/server/offsite-backup.sh --setup          ask for the storage and the passphrase, daily timer on
#   bash /opt/farin-src/deploy/server/offsite-backup.sh                  make a backup now
#   bash /opt/farin-src/deploy/server/offsite-backup.sh --list           what is stored
#   bash /opt/farin-src/deploy/server/offsite-backup.sh --check          read the newest one back and test it
#   bash /opt/farin-src/deploy/server/offsite-backup.sh --fetch DIR      bring the newest one back, decrypted, into an empty folder
#   bash /opt/farin-src/deploy/server/offsite-backup.sh --alert-test     send a trial message in Bale to the administrators
#   bash /opt/farin-src/deploy/server/offsite-backup.sh --off            daily timer off
#
# A night that fails is tried again up to three times. Every morning at 9 (Tehran) --watch looks whether a fresh backup is there; if not,
# the system administrators linked to «ندا» get a message in Bale. On Saturdays the newest backup is read back too and the result
# is sent either way, so a silent week means that the server or the bot is down. The message goes straight to Bale: it needs
# neither the database nor the functions.
# Files are sent in full once a week and only the changes on the other days; the last KEEP_WEEKS weeks are kept.
# WITHOUT THE PASSPHRASE NOTHING CAN BE READ BACK: keep it on paper, away from this server.
set -euo pipefail
SRC_DIR=${SRC_DIR:-/opt/farin-src}; SUPA_DIR=${SUPA_DIR:-/opt/supabase}; DB=${DB_CONTAINER:-supabase-db}
STATE=${OFFSITE_STATE:-/opt/farin-offsite}; CONF=$STATE/offsite.env; HERE=$(cd "$(dirname "$0")" && pwd); KEEP_WEEKS=${KEEP_WEEKS:-8}
say() { printf '%s\n' "$*"; }; ok() { printf '\033[1;32m✔ %s\033[0m\n' "$*"; }; die() { printf '\033[1;31m✘ %s\033[0m\n' "$*" >&2; [ ! -d "$STATE" ] || printf '%s\n' "$*" > "$STATE/why"; exit 1; }
[ "$(id -u)" = 0 ] || die "Run this script as root."
umask 077; mkdir -p "$STATE"
s3()   { python3 -I "$HERE/offsite_backup.py" "$@"; }
lock() { openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt -pass env:OFFSITE_PASS; }
open() { openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass env:OFFSITE_PASS; }
load() { [ -f "$CONF" ] || die "Not set up yet: bash $0 --setup"; set -a; . "$CONF"; set +a; export OFFSITE_TMP=$STATE; }
newest() { s3 list farin/ | awk '{print $2}' | grep '/manifest-.*\.enc$' | sort | tail -1; }

# the systemd units, written again when this script brings new ones (a backup calls it too)
UNITS=${UNITS_DIR:-/etc/systemd/system}
unit() { cat > "$STATE/unit.new"; if ! cmp -s "$STATE/unit.new" "$UNITS/$1"; then cat "$STATE/unit.new" > "$UNITS/$1"; chmod 644 "$UNITS/$1"; changed=1; fi; rm -f "$STATE/unit.new"; }
units() {
  changed=
  unit farin-offsite.service <<UNIT
[Unit]
Description=Farin PMIS: encrypted backup away from this server
After=docker.service network-online.target
StartLimitIntervalSec=6h
StartLimitBurst=4

[Service]
Type=oneshot
ExecStart=/usr/bin/bash $SRC_DIR/deploy/server/offsite-backup.sh
TimeoutStartSec=6h
Restart=on-failure
RestartSec=20min
Nice=10
UNIT
  unit farin-offsite.timer <<'UNIT'
[Unit]
Description=Farin PMIS: encrypted backup every night

[Timer]
OnCalendar=*-*-* 02:40:00
RandomizedDelaySec=20min
Persistent=true

[Install]
WantedBy=timers.target
UNIT
  unit farin-offsite-watch.service <<UNIT
[Unit]
Description=Farin PMIS: is last night's backup there? (message in Bale when it is not)
After=farin-offsite.service network-online.target

[Service]
Type=oneshot
ExecStart=/usr/bin/bash $SRC_DIR/deploy/server/offsite-backup.sh --watch
TimeoutStartSec=6h
Nice=10
UNIT
  unit farin-offsite-watch.timer <<'UNIT'
[Unit]
Description=Farin PMIS: look after the nightly backup every morning

[Timer]
OnCalendar=*-*-* 09:00:00 Asia/Tehran
Persistent=true

[Install]
WantedBy=timers.target
UNIT
  [ -z "$changed" ] || { systemctl daemon-reload; ! systemctl is-enabled -q farin-offsite.timer || systemctl enable -q --now farin-offsite-watch.timer; }
}

# ── messages in Bale
# the administrators' chats; kept in a file as well, for the day the database does not answer
chats() {
  docker exec "$DB" psql -h localhost -U supabase_admin -d postgres -X -q -tA -c "select l.chat_id from ms_bale_links l join profiles p on p.id = l.user_id where p.is_admin and p.deleted_at is null and coalesce(p.account_status, 'active') = 'active'" > "$STATE/chats.new" 2>/dev/null \
    && [ -s "$STATE/chats.new" ] && mv "$STATE/chats.new" "$STATE/chats" || true
  rm -f "$STATE/chats.new"; cat "$STATE/chats" 2>/dev/null || true
}
# the token goes to curl through its standard input, so it never shows in the list of processes
tell() {
  local tok c i n=0 body; tok=$(grep '^BALE_BOT_TOKEN=' "$SUPA_DIR/functions.env" 2>/dev/null | head -1 | cut -d= -f2- | tr -d "'\"") || true
  [ -n "$tok" ] || { say "No BALE_BOT_TOKEN on this server: nobody was told."; return 1; }
  for c in $(chats); do
    body=$(python3 -I -c 'import json, sys; print(json.dumps({"chat_id": int(sys.argv[1]), "text": sys.argv[2]}))' "$c" "$1")
    for i in 1 2 3; do
      if printf 'url = "%s/bot%s/sendMessage"\n' "${BALE_API:-https://tapi.bale.ai}" "$tok" | curl -sf -m 25 -K - -H 'Content-Type: application/json' -d "$body" | grep -q '"ok" *: *true'; then n=$((n + 1)); break; fi
      [ $i = 3 ] || sleep "${TELL_WAIT:-20}"
    done
  done
  [ $n -gt 0 ] || { say "The message reached nobody (is an administrator linked to the bot?)."; return 1; }
  ok "Bale: $n administrator(s) told"
}
watch() {
  load; local i age why=
  # a backup that is still running, or waiting for its next try, is given time
  for i in $(seq 180); do case "$(systemctl is-active farin-offsite.service 2>/dev/null || true)" in activating|active) sleep 60 ;; *) break ;; esac; done
  age=999; [ ! -f "$STATE/last" ] || age=$(( ($(date +%s) - $(stat -c %Y "$STATE/last")) / 3600 ))
  if [ "$age" -ge 8 ]; then
    [ ! -s "$STATE/why" ] || why=$'\n'"علت ثبت‌شده: $(head -c 300 "$STATE/why")"
    tell "⚠️ پشتیبان شبانهٔ فرین گرفته نشد.
آخرین پشتیبان سالم: $(cat "$STATE/last" 2>/dev/null || echo 'هنوز هیچ') به وقت سرور$why

روی سرور اجرا کنید:
bash $SRC_DIR/deploy/server/offsite-backup.sh"; return
  fi
  [ "$(TZ=Asia/Tehran date +%u)" = 6 ] || { ok "A fresh backup is there ($age h old)."; return 0; }
  if (check) > "$STATE/check.log" 2>&1; then tell "✅ پشتیبان‌گیری فرین این هفته سالم است. آخرین پشتیبان از فضای بیرونی خوانده و بررسی شد."
  else tell "⚠️ پشتیبان فرین گرفته شده، ولی در بررسی هفتگی خوانده نشد.
علت ثبت‌شده: $(head -c 300 "$STATE/why" 2>/dev/null)

روی سرور اجرا کنید:
bash $SRC_DIR/deploy/server/offsite-backup.sh --check"; fi
}

setup() {
  local ep bk k s p q
  read -rp "Storage address (e.g. https://s3.ir-northwest1.arvanstorage.ir): " ep; read -rp "Bucket name: " bk
  read -rp "Access key: " k; read -rsp "Secret key (hidden): " s; echo
  read -rsp "Passphrase for the backups, at least 12 characters (hidden): " p; echo; read -rsp "Passphrase again: " q; echo
  [[ "$ep" =~ ^https?://[^/]+/?$ ]] && [ -n "$bk" ] && [ -n "$k" ] && [ -n "$s" ] || die "The address, bucket, access key and secret key are all needed."
  [ "$p" = "$q" ] || die "The two passphrases are different."; [ ${#p} -ge 12 ] || die "The passphrase is too short."
  case "$ep$bk$k$s$p" in *"'"*) die "None of the values may contain the character '.";; esac
  export OFFSITE_ENDPOINT=${ep%/} OFFSITE_BUCKET=$bk OFFSITE_KEY=$k OFFSITE_SECRET=$s OFFSITE_PASS=$p
  date | s3 put farin/test/hello >/dev/null; s3 get farin/test/hello >/dev/null; s3 remove farin/test/
  { for n in ENDPOINT BUCKET KEY SECRET PASS; do v=OFFSITE_$n; printf "%s='%s'\n" "$v" "${!v}"; done; } > "$CONF"; chmod 600 "$CONF"
  rm -f "$STATE/week" "$STATE/files.snar"
  units; systemctl enable -q --now farin-offsite.timer farin-offsite-watch.timer
  ok "The storage works and the nightly backup is on. First backup now: bash $0"
  say "Write the passphrase on paper and keep it away from this server."
}

# one encrypted object: put_one NAME (data on the standard input); its size and mark go to the manifest
put_one() { local r; r=$(lock | s3 put "$dir/$1") || die "$1 was not stored"; printf '%s %s\n' "$1" "$r" >> "$man"; ok "$1 ($(( ${r%% *} / 1048576 )) MB)"; }
backup() {
  load; exec 9>"$STATE/lock"; flock -n 9 || die "Another backup is running."
  docker ps --format '{{.Names}}' | grep -qx "$DB" || die "The database container ($DB) is not running."
  units; local week at full; week=$(date +%G-W%V); at=$(date +%F-%H%M%S); dir=farin/$week; man=$STATE/manifest; : > "$man"
  docker exec "$DB" pg_dump -h localhost -U supabase_admin -d postgres -Fc | put_one "db-$at.dump.enc" || die "The database could not be dumped."
  full=; [ "$(cat "$STATE/week" 2>/dev/null)" = "$week" ] && [ -f "$STATE/files.snar" ] || full=1
  rm -f "$STATE/files.new"; [ -n "$full" ] || cp "$STATE/files.snar" "$STATE/files.new"
  # tar answers 1 when a file changed while it was read; the next night's run sends it again
  { tar -C "$SUPA_DIR/volumes" --listed-incremental="$STATE/files.new" --warning=no-file-changed -cf - storage || [ $? = 1 ]; } | put_one "files-$at-$([ -n "$full" ] && echo full || echo part).tar.enc"
  tar -C / -cf - $(for f in "$SUPA_DIR/.env" "$SUPA_DIR/functions.env" "$SUPA_DIR"/docker-compose*.yml; do [ -f "$f" ] && echo "${f#/}"; done) | put_one "settings-$at.tar.enc"
  # the week's earlier lines stay in the newest manifest: a restore needs the full files and every part after it
  if [ -z "$full" ]; then cat "$STATE/week.list" "$man" > "$STATE/week.next"; else cp "$man" "$STATE/week.next"; fi
  lock < "$STATE/week.next" | s3 put "$dir/manifest-$at.enc" >/dev/null || die "The manifest was not stored."
  mv "$STATE/week.next" "$STATE/week.list"; mv "$STATE/files.new" "$STATE/files.snar"; echo "$week" > "$STATE/week"; rm -f "$man"
  # weeks beyond the newest KEEP_WEEKS go
  s3 list farin/ | awk '{print $2}' | cut -d/ -f2 | grep -E '^[0-9]{4}-W[0-9]{2}$' | sort -ur | tail -n +$((KEEP_WEEKS + 1)) | while read -r w; do s3 remove "farin/$w/"; say "removed the old week $w"; done
  date +%F\ %T > "$STATE/last"; rm -f "$STATE/why"; chats > /dev/null; ok "Backup $at is stored away from this server."
}

# «name bytes mark» of what a restore needs: the newest database and settings, the week's full files and all its parts
plan() { local m; m=$(newest); [ -n "$m" ] || die "Nothing is stored yet."; dir=${m%/*}; s3 get "$m" | open > "$STATE/plan" || die "Wrong passphrase, or a damaged manifest."; }
bring() { local h; h=$(awk -v n="$1" '$1 == n {print $3}' "$STATE/plan"); s3 get "$dir/$1" "$h" | open; }
last() { awk '{print $1}' "$STATE/plan" | grep "^$1-" | sort | tail -1; }
check() {
  load; plan; local d n; d=$(last db)
  # the whole dump is read, not only its list (pg_restore --list closes the pipe early, which looks like a failure); nothing is restored
  n=$(bring "$d" | docker exec -i "$DB" sh -c 'pg_restore -f -; r=$?; cat > /dev/null; exit $r' | grep -c '^COPY ') || die "The database backup cannot be read."; ok "$d: $n tables"
  n=$(bring "$(last settings)" | tar -tf - | grep -c functions.env) || die "The settings backup cannot be read."; ok "$(last settings): settings and keys"
  for f in $(awk '{print $1}' "$STATE/plan" | grep '^files-' | sort); do n=$(bring "$f" | tar -tf - | grep -vc '/$' || true); ok "$f: $n files"; done
  ok "The newest backup can be read back."
}
fetch() {
  load; [ -n "${1:-}" ] || die "Into which folder?"; mkdir -p "$1"; [ -z "$(ls -A "$1")" ] || die "The folder $1 is not empty."
  plan; bring "$(last db)" > "$1/database.dump"; mkdir "$1/settings"; bring "$(last settings)" | tar -C "$1/settings" -xf -
  for f in $(awk '{print $1}' "$STATE/plan" | grep '^files-' | sort); do bring "$f" | tar -C "$1" --listed-incremental=/dev/null -xf -; done
  ok "$1: database.dump, storage/, settings/"
  say "Database:  docker exec -i $DB pg_restore -h localhost -U supabase_admin -d postgres --clean --if-exists < $1/database.dump"
  say "Files:     cp -a $1/storage/. $SUPA_DIR/volumes/storage/"
}
case "${1:-}" in
  --setup) setup ;;  "") backup ;;  --check) check ;;  --fetch) fetch "${2:-}" ;;
  --list) load; s3 list farin/ | awk '{printf "%8.1f MB  %s\n", $1 / 1048576, $2}'; [ -f "$STATE/last" ] && say "Last good backup: $(cat "$STATE/last")" ;;
  --watch) watch ;;  --alert-test) load; tell "🔔 پیام آزمایشی فرین: هشدار پشتیبان‌گیری شبانه به شما می‌رسد." ;;
  --off) systemctl disable -q --now farin-offsite.timer farin-offsite-watch.timer && ok "The nightly backup is off; what is stored stays." ;;
  *) die "Unknown option: $1" ;;
esac
