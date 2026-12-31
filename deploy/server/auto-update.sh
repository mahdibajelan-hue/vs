#!/usr/bin/env bash
# Farin PMIS — keeps this server up to date with GitHub, by itself. Every change pushed to GitHub reaches the server
# within about five minutes: the app, the server-side functions and the new SQL of the database. Data is never removed.
#
#   bash /opt/farin-src/deploy/server/auto-update.sh --install   switch the automatic update on (and run it once now)
#   bash /opt/farin-src/deploy/server/auto-update.sh             check and update now, by hand
#   bash /opt/farin-src/deploy/server/auto-update.sh --status    what is installed, and the last runs
#   bash /opt/farin-src/deploy/server/auto-update.sh --remove    switch the automatic update off
#
# What one run does (nothing when GitHub has nothing new):
#   1. downloads the new code (only what changed: a few MB)
#   2. new SQL files of deploy/server/sql-updates.txt: a backup of the database first (/root/farin-backups, the last
#      5 are kept), then each file in one transaction. At the first error it stops and keeps the old app, so the app
#      never runs on a database it does not match; the error is in the log and the next run tries again.
#   3. the app built by GitHub (branch server-build): swapped in at once, never half copied
#   4. the server-side functions, when they changed
# Messages are in English: the Windows console that runs ssh cannot show Persian text.
set -euo pipefail

SRC_DIR=${SRC_DIR:-/opt/farin-src}
WEB_SRC=${WEB_SRC:-/opt/farin-web}
WEB_DIR=${WEB_DIR:-/var/www/farin}
SUPA_DIR=${SUPA_DIR:-/opt/supabase}
BRANCH=${BRANCH:-main}
DB=${DB_CONTAINER:-supabase-db}
BACKUPS=${BACKUPS:-/root/farin-backups}
STATE=/var/lib/farin-update
SELF=$SRC_DIR/deploy/server/auto-update.sh

log() { printf '%s %s\n' "$(date '+%F %T')" "$*"; }
die() { log "ERROR: $*"; exit 1; }
[ "$(id -u)" = 0 ] || { echo "Run as root."; exit 1; }

case "${1:-}" in
  --install)
    cat > /etc/systemd/system/farin-update.service <<UNIT
[Unit]
Description=Farin PMIS: update from GitHub
After=network-online.target docker.service
Wants=network-online.target

[Service]
Type=oneshot
ExecStart=/usr/bin/bash $SELF
TimeoutStartSec=30min
UNIT
    cat > /etc/systemd/system/farin-update.timer <<'UNIT'
[Unit]
Description=Farin PMIS: check GitHub for updates every 5 minutes

[Timer]
OnBootSec=2min
OnUnitActiveSec=5min
RandomizedDelaySec=30s

[Install]
WantedBy=timers.target
UNIT
    systemctl daemon-reload
    systemctl enable -q --now farin-update.timer
    echo "Automatic update is ON (every 5 minutes). Running it once now..."
    systemctl start farin-update.service || true
    journalctl -u farin-update.service -n 25 --no-pager -o cat
    exit 0 ;;
  --remove)
    systemctl disable -q --now farin-update.timer 2>/dev/null || true
    systemctl disable -q --now farin-bale-tick.timer 2>/dev/null || true
    systemctl disable -q --now farin-office-tick.timer 2>/dev/null || true
    rm -f /etc/systemd/system/farin-update.timer /etc/systemd/system/farin-update.service /etc/systemd/system/farin-bale-tick.timer /etc/systemd/system/farin-bale-tick.service
    rm -f /etc/systemd/system/farin-office-tick.timer /etc/systemd/system/farin-office-tick.service
    systemctl daemon-reload
    echo "Automatic update is OFF."
    exit 0 ;;
  --status)
    systemctl is-active -q farin-update.timer && echo "Automatic update: ON" || echo "Automatic update: OFF"
    echo "Code:  $(git -C "$SRC_DIR" log -1 --format='%h %cd %s' --date=format:'%F %H:%M' 2>/dev/null | cut -c1-90)"
    echo "App:   $(git -C "$WEB_SRC" log -1 --format='%cd' --date=format:'%F %H:%M' 2>/dev/null)"
    echo "SQL:   $(docker exec "$DB" psql -h localhost -U supabase_admin -d postgres -X -tAc \
      "select count(*) || ' files applied, last: ' || coalesce((select file from farin_ops.applied_sql order by applied_at desc, file desc limit 1), '-') from farin_ops.applied_sql" 2>/dev/null || echo 'not run yet')"
    [ -f "$STATE/failed" ] && echo "LAST RUN FAILED: $(cat "$STATE/failed")"
    echo; echo "Last runs:"; journalctl -u farin-update.service -n 20 --no-pager -o cat
    exit 0 ;;
  "") ;;
  *) echo "Unknown option: $1"; exit 1 ;;
esac

mkdir -p "$STATE"
exec 9>"$STATE/lock"
flock -n 9 || { log "another update is running"; exit 0; }

psql_q()  { docker exec "$DB" psql -h localhost -U supabase_admin -d postgres -X -q -v ON_ERROR_STOP=1 "$@"; }
psql_in() { docker exec -i "$DB" psql -h localhost -U supabase_admin -d postgres -X -q -v ON_ERROR_STOP=1 "$@"; }
docker ps --format '{{.Names}}' | grep -qx "$DB" || die "the database container ($DB) is not running"
[ -d "$SRC_DIR/.git" ] && [ -d "$WEB_SRC/.git" ] || die "run install.sh once first"

# 0. notifications of «مدیریت موانع و اقدامات»: deliver the due alerts (Bale bot «Issue Tracker», …) on every run, before
#    anything that can stop the run. The scheduler's key (IM_CRON_SECRET) is made once, in the functions' secrets.
FENV=$SUPA_DIR/functions.env
if [ -f "$FENV" ]; then
  if ! grep -q '^IM_CRON_SECRET=' "$FENV"; then
    printf "IM_CRON_SECRET='%s'\n" "$(head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n')" >> "$FENV"
    (cd "$SUPA_DIR" && docker compose up -d functions >/dev/null 2>&1) && sleep 8
    log "notifications: scheduler key created"
  fi
  # the trust center's keys, made once: Ed25519 for the QR codes and evidence packages, RSA with a self-signed certificate
  # for the seal inside the PDFs (a certificate from an accredited authority replaces it: function-secret.sh ESIGN_PDF_KEY / _CERT)
  if ! grep -q '^ESIGN_SEAL_KEY=' "$FENV" || ! grep -q '^ESIGN_PDF_KEY=' "$FENV"; then
    t=$(mktemp -d); chmod 700 "$t"; made=
    if ! grep -q '^ESIGN_SEAL_KEY=' "$FENV" && openssl genpkey -algorithm ed25519 -outform DER -out "$t/s" 2>/dev/null; then
      printf "ESIGN_SEAL_KEY='%s'\n" "$(base64 -w0 < "$t/s")" >> "$FENV"; made=1
    fi
    if ! grep -q '^ESIGN_PDF_KEY=' "$FENV" && openssl req -x509 -newkey rsa:3072 -nodes -keyout "$t/k" -out "$t/c" -days 3650 -subj '/O=Farin PMIS/CN=Farin Document Seal' \
         -addext 'keyUsage=critical,digitalSignature,nonRepudiation' 2>/dev/null \
       && openssl pkcs8 -topk8 -nocrypt -in "$t/k" -outform DER -out "$t/kd" && openssl x509 -in "$t/c" -outform DER -out "$t/cd"; then
      printf "ESIGN_PDF_KEY='%s'\nESIGN_PDF_CERT='%s'\n" "$(base64 -w0 < "$t/kd")" "$(base64 -w0 < "$t/cd")" >> "$FENV"; made=1
    fi
    rm -rf "$t"
    if [ -n "$made" ]; then
      (cd "$SUPA_DIR" && docker compose up -d functions >/dev/null 2>&1) && sleep 8
      log "trust center: sealing keys created - keep a copy: bash $SRC_DIR/deploy/server/key-backup.sh"
    fi
  fi
  sec=$(grep '^IM_CRON_SECRET=' "$FENV" | head -1 | cut -d= -f2- | tr -d "'")
  out=$(curl -s -m 90 -X POST http://127.0.0.1:8000/functions/v1/im-notify -H 'Content-Type: application/json' \
        -H "x-cron-secret: $sec" -d '{"action":"dispatch"}' 2>&1 || true)
  case "$out" in
    *'"delivered"'*) sent=$(printf '%s' "$out" | grep -o '"sent":[0-9]*' | head -1 | cut -d: -f2 || true)
                     [ "${sent:-0}" -gt 0 ] && log "notifications: $sent sent" ;;
    *) log "notifications: not delivered ($(printf '%s' "$out" | head -c 160))" ;;
  esac
fi

# 0b. the mission bot's one-minute tick (Bale during the trip: travellers' messages, the 07:30 brief, the 20:00 summary)
if [ ! -f /etc/systemd/system/farin-bale-tick.timer ] && [ -f "$SRC_DIR/deploy/server/bale-tick.sh" ]; then
  cat > /etc/systemd/system/farin-bale-tick.service <<UNIT
[Unit]
Description=Farin PMIS: mission bot tick (Bale)
After=docker.service

[Service]
Type=oneshot
ExecStart=/usr/bin/bash $SRC_DIR/deploy/server/bale-tick.sh
TimeoutStartSec=2min
UNIT
  cat > /etc/systemd/system/farin-bale-tick.timer <<'UNIT'
[Unit]
Description=Farin PMIS: mission bot tick every minute

[Timer]
OnBootSec=3min
OnUnitActiveSec=1min
AccuracySec=10s

[Install]
WantedBy=timers.target
UNIT
  systemctl daemon-reload && systemctl enable -q --now farin-bale-tick.timer && log "mission bot: one-minute tick installed"
fi

# 0c. the executive office: Google's return reaches office-gcal without a Farin token (the function checks it itself),
#     and its one-minute tick (the office's own Bale bot, the Google Calendar sync)
FARIN_YML=$SUPA_DIR/docker-compose.farin.yml
if [ -f "$FARIN_YML" ] && grep -q 'FUNCTIONS_NO_VERIFY_JWT: im-notify$' "$FARIN_YML"; then
  sed -i 's/FUNCTIONS_NO_VERIFY_JWT: im-notify$/FUNCTIONS_NO_VERIFY_JWT: im-notify,office-gcal/' "$FARIN_YML"
  (cd "$SUPA_DIR" && docker compose up -d functions >/dev/null 2>&1) && log "functions: office-gcal open to Google's return"
fi
if [ ! -f /etc/systemd/system/farin-office-tick.timer ] && [ -f "$SRC_DIR/deploy/server/office-tick.sh" ]; then
  cat > /etc/systemd/system/farin-office-tick.service <<UNIT
[Unit]
Description=Farin PMIS: executive office tick (Bale office bot, Google Calendar)
After=docker.service

[Service]
Type=oneshot
ExecStart=/usr/bin/bash $SRC_DIR/deploy/server/office-tick.sh
TimeoutStartSec=2min
UNIT
  cat > /etc/systemd/system/farin-office-tick.timer <<'UNIT'
[Unit]
Description=Farin PMIS: executive office tick every minute

[Timer]
OnBootSec=3min
OnUnitActiveSec=1min
AccuracySec=10s

[Install]
WantedBy=timers.target
UNIT
  systemctl daemon-reload && systemctl enable -q --now farin-office-tick.timer && log "office: one-minute tick installed"
fi

# 0d. the functions' shared memory: the 2 GB Supabase gives them is not enough for sealing PDFs and comparing faces side by side
#     (the kernel then stops them all for some seconds); a server with 10 GB or more gives 4. Another value set by hand stays.
SENV=$SUPA_DIR/.env
if [ "$(awk '/^MemTotal:/{print int($2/1048576)}' "${MEMINFO:-/proc/meminfo}")" -ge 10 ] && grep -q 'FUNCTIONS_MEMORY_LIMIT' "$SUPA_DIR/docker-compose.yml" 2>/dev/null && [ -f "$SENV" ] \
   && { ! grep -q '^FUNCTIONS_MEMORY_LIMIT=' "$SENV" || grep -qx 'FUNCTIONS_MEMORY_LIMIT=2g' "$SENV"; }; then
  if grep -q '^FUNCTIONS_MEMORY_LIMIT=' "$SENV"; then sed -i 's/^FUNCTIONS_MEMORY_LIMIT=2g$/FUNCTIONS_MEMORY_LIMIT=4g/' "$SENV"; else printf '\nFUNCTIONS_MEMORY_LIMIT=4g\n' >> "$SENV"; fi
  if (cd "$SUPA_DIR" && docker compose up -d functions >/dev/null 2>&1); then sleep 8; log "functions: memory limit is now 4 GB"; else log "functions: the new memory limit is saved but they did not restart"; fi
fi

# 1. the code
# (the connection to GitHub is often cut from Iran: four tries before the run gives up; Farin itself does not need GitHub)
get() { local i; for i in 1 2 3 4; do git -C "$1" fetch -q --depth 1 origin "$2" 2>/dev/null && return 0; [ $i = 4 ] || sleep $((i * 5)); done; return 1; }
get "$SRC_DIR" "$BRANCH"    || die "GitHub could not be reached for the new version (code). Farin keeps working with the present one; run this again later"
get "$WEB_SRC" server-build || die "GitHub could not be reached for the new version (app). Farin keeps working with the present one; run this again later"
if [ "$(git -C "$SRC_DIR" rev-parse HEAD)" != "$(git -C "$SRC_DIR" rev-parse FETCH_HEAD)" ]; then
  git -C "$SRC_DIR" reset -q --hard FETCH_HEAD
  log "code: $(git -C "$SRC_DIR" log -1 --format='%h %s' | cut -c1-80)"
fi

# 2. the database: the files of sql-updates.txt not applied yet, in order (not before the data was copied: the files
#    change tables that migrate-data.sh brings)
if [ -z "$(psql_q -tA -c "select to_regclass('public.ex_reports')")" ]; then
  log "database: no Farin tables yet (run migrate-data.sh first): SQL files wait"
else
psql_q -c "set client_min_messages = warning; create schema if not exists farin_ops; revoke all on schema farin_ops from public;
  create table if not exists farin_ops.applied_sql (file text primary key, applied_at timestamptz not null default now(), commit text);" >/dev/null
applied=$(psql_q -tA -c "select file from farin_ops.applied_sql")
pending=()
while IFS= read -r f; do
  f=${f%%#*}; f=$(echo "$f" | xargs); [ -n "$f" ] || continue
  grep -qxF "$f" <<<"$applied" || pending+=("$f")
done < "$SRC_DIR/deploy/server/sql-updates.txt"
if [ ${#pending[@]} -gt 0 ]; then
  log "database: ${#pending[@]} new SQL file(s)"
  mkdir -p "$BACKUPS" && chmod 700 "$BACKUPS"
  bk="$BACKUPS/before-update-$(date +%F-%H%M%S).dump"
  docker exec "$DB" pg_dump -h localhost -U supabase_admin -d postgres -Fc > "$bk" || { rm -f "$bk"; die "backup failed: nothing was changed"; }
  log "backup: $bk ($(du -h "$bk" | cut -f1))"
  ls -1t "$BACKUPS"/before-update-*.dump 2>/dev/null | tail -n +6 | xargs -r rm -f
  commit=$(git -C "$SRC_DIR" rev-parse --short HEAD)
  for f in "${pending[@]}"; do
    [ -f "$SRC_DIR/$f" ] || { echo "$f is missing" > "$STATE/failed"; die "$f is listed but missing"; }
    if out=$( { cat "$SRC_DIR/$f"; printf "\ninsert into farin_ops.applied_sql (file, commit) values ('%s', '%s');\n" "$f" "$commit"; } \
              | psql_in --single-transaction 2>&1 >/dev/null ); then
      log "  ok $f"
    else
      printf '%s\n%s\n' "$f" "$out" > "$STATE/failed"
      log "  FAILED $f — nothing of this file was kept; the app stays on the old version"
      printf '%s\n' "$out" | tail -5 | sed 's/^/    /'
      exit 1
    fi
  done
  psql_q -c "notify pgrst, 'reload schema';" >/dev/null
fi
fi
rm -f "$STATE/failed"

# 3. the app (swapped in one step: the old folder stays whole until the new one is complete)
if [ "$(git -C "$WEB_SRC" rev-parse HEAD)" != "$(git -C "$WEB_SRC" rev-parse FETCH_HEAD)" ] || [ ! -f "$WEB_DIR/index.html" ]; then
  git -C "$WEB_SRC" reset -q --hard FETCH_HEAD
  SITE_URL=$(grep '^SITE_URL=' "$SUPA_DIR/.env" | head -1 | cut -d= -f2-)
  ANON=$(grep '^ANON_KEY=' "$SUPA_DIR/.env" | head -1 | cut -d= -f2-)
  rm -rf "$WEB_DIR.new" && mkdir -p "$WEB_DIR.new"
  (cd "$WEB_SRC" && tar cf - --exclude=.git --exclude=./night .) | tar xf - -C "$WEB_DIR.new"
  printf 'window.__FARIN_CONFIG__ = { supabaseUrl: "%s", supabaseAnonKey: "%s" };\n' "$SITE_URL" "$ANON" > "$WEB_DIR.new/config.js"
  [ -f "$WEB_DIR.new/index.html" ] || die "the downloaded app has no index.html; the old app stays"
  rm -rf "$WEB_DIR.old"
  [ -d "$WEB_DIR" ] && mv "$WEB_DIR" "$WEB_DIR.old"
  mv "$WEB_DIR.new" "$WEB_DIR" && rm -rf "$WEB_DIR.old"
  log "app: updated (built $(git -C "$WEB_SRC" log -1 --format=%cd --date=format:'%F %H:%M'))"
fi

# 4. the server-side functions
# (compared with what was last copied, so a run that stopped earlier does not skip them)
fn_new=$(git -C "$SRC_DIR" rev-parse -q --verify HEAD:supabase/functions || true)
# the router of the functions (their time and memory limits) stands outside that folder: it counts too
[ -z "$fn_new" ] || fn_new="$fn_new $(git -C "$SRC_DIR" rev-parse -q --verify HEAD:deploy/server/supabase-docker/volumes/functions/main/index.ts || true)"
if [ -n "$fn_new" ] && [ "$fn_new" != "$(cat "$STATE/functions" 2>/dev/null)" ]; then
  for d in "$SRC_DIR"/supabase/functions/*/; do
    n=$(basename "$d"); rm -rf "$SUPA_DIR/volumes/functions/$n" && cp -r "$d" "$SUPA_DIR/volumes/functions/$n"
  done
  cp "$SRC_DIR/deploy/server/supabase-docker/volumes/functions/main/index.ts" "$SUPA_DIR/volumes/functions/main/index.ts"
  fn_changed=1
fi
# the engine of the nightly record is built with the app and stands beside its function
if [ -f "$WEB_SRC/night/engine.js" ] && [ -d "$SUPA_DIR/volumes/functions/farin-night" ] && ! cmp -s "$WEB_SRC/night/engine.js" "$SUPA_DIR/volumes/functions/farin-night/engine.js"; then
  cp "$WEB_SRC/night/engine.js" "$SUPA_DIR/volumes/functions/farin-night/engine.js" && fn_changed=1
fi
if [ -n "${fn_changed:-}" ]; then
  (cd "$SUPA_DIR" && docker compose restart functions >/dev/null 2>&1)
  [ -z "$fn_new" ] || echo "$fn_new" > "$STATE/functions"
  log "functions: updated"
fi
