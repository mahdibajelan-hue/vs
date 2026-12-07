#!/usr/bin/env bash
# Farin PMIS — why does sign-in fail on this server? Changes nothing; prints what it finds.
#
#   bash /opt/farin-src/deploy/server/check-login.sh
#
# It asks for one e-mail and its password (typed on the server, hidden, not saved, not shown) and tries to sign in
# three ways: straight to Supabase Auth on this machine, through the public address the app uses, and it reads the
# account row in the database. The answers say where the problem is.
# Messages are in English: the Windows console that runs ssh cannot show Persian text.
set -uo pipefail

SUPA_DIR=${SUPA_DIR:-/opt/supabase}
WEB_DIR=${WEB_DIR:-/var/www/farin}
DB=${DB_CONTAINER:-supabase-db}

say()  { printf '\n\033[1;36m==> %s\033[0m\n' "$*"; }
ok()   { printf '\033[1;32m    ✔ %s\033[0m\n' "$*"; }
bad()  { printf '\033[1;31m    ✘ %s\033[0m\n' "$*"; }
info() { printf '      %s\n' "$*"; }
[ "$(id -u)" = 0 ] || { echo "Run as root."; exit 1; }
envget() { grep "^$1=" "$SUPA_DIR/.env" | head -1 | cut -d= -f2-; }
q() { docker exec "$DB" psql -h localhost -U supabase_admin -d postgres -X -tA -v ON_ERROR_STOP=1 "$@"; }

ANON=$(envget ANON_KEY)
SITE_URL=$(envget SITE_URL)

say "1/5 Services"
docker ps --format '{{.Names}} {{.Status}}' | grep -E 'supabase-(auth|db|rest|envoy|kong)|api-gw' | sed 's/^/      /'
docker ps --format '{{.Names}}' | grep -qx supabase-auth && ok "Auth is running" || bad "Auth (supabase-auth) is not running"

say "2/5 The address the app uses"
APP_URL=$(sed -n 's/.*supabaseUrl: "\([^"]*\)".*/\1/p' "$WEB_DIR/config.js" 2>/dev/null)
info "config.js: ${APP_URL:-(missing)}"
info "SITE_URL : $SITE_URL"
APP_KEY=$(sed -n 's/.*supabaseAnonKey: "\([^"]*\)".*/\1/p' "$WEB_DIR/config.js" 2>/dev/null)
[ "$APP_KEY" = "$ANON" ] && ok "the app's key matches this server's key" || bad "the app's key is not this server's key"

say "3/5 Accounts in the database"
info "accounts: $(q -c 'select count(*) from auth.users')   logins (identities): $(q -c 'select count(*) from auth.identities')"
read -rp "    E-mail to test: " EMAIL
EMAIL=$(printf '%s' "$EMAIL" | tr -d '[:space:]')
row=$(q -c "select concat_ws(' | ', 'password set: ' || (coalesce(encrypted_password,'') <> ''), 'hash: ' || left(coalesce(encrypted_password,''), 4), 'confirmed: ' || (email_confirmed_at is not null), 'banned: ' || coalesce(banned_until::text, 'no'), 'deleted: ' || coalesce(deleted_at::text, 'no'), 'e-mail identity: ' || exists (select 1 from auth.identities i where i.user_id = u.id and i.provider = 'email')) from auth.users u where lower(email) = lower('$(printf '%s' "$EMAIL" | sed "s/'/''/g")')")
if [ -n "$row" ]; then ok "account found"; info "$row"; else bad "no account with this e-mail on this server"; fi

read -rsp "    Its password (typing is hidden): " PASS; echo
body=$(FARIN_PW="$PASS" python3 -c 'import json,os,sys; print(json.dumps({"email": sys.argv[1], "password": os.environ["FARIN_PW"]}))' "$EMAIL")
unset PASS
try() { # $1=label  $2=base URL
  local out code
  out=$(printf '%s' "$body" | curl -s -m 20 -w '\n%{http_code}' -X POST "$2/auth/v1/token?grant_type=password" \
        -H "apikey: $ANON" -H 'Content-Type: application/json' --data-binary @- 2>&1)
  code=${out##*$'\n'}; out=${out%$'\n'*}
  if [ "$code" = 200 ]; then ok "$1: signed in (200)"
  else bad "$1: answer ${code:-none}"; info "$(printf '%s' "$out" | python3 -c 'import json,sys
try:
    d=json.load(sys.stdin); print(d.get("error_code") or d.get("error") or "", "-", d.get("msg") or d.get("error_description") or d.get("message") or "")
except Exception:
    print("(no JSON answer - Supabase Auth was not reached)")')"; fi
}

say "4/5 Signing in on this machine (Supabase Auth directly)"
try "local gateway" "http://127.0.0.1:8000"

say "5/5 Signing in through the public address (as the browser does)"
[ -n "$APP_URL" ] && try "$APP_URL" "$APP_URL"
unset body

say "Last Auth messages"
docker logs --since 30m supabase-auth 2>&1 | grep -iE '"level":"(error|warn)"|error' | tail -5 | cut -c1-220 | sed 's/^/      /'
echo
