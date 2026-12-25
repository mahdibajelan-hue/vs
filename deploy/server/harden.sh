#!/usr/bin/env bash
# Farin PMIS — security settings of this server (audit of Dey 1405). Run it by hand, once; it changes only what is
# not set yet, checks it, and puts the old settings back when the check fails. The sign-in service restarts (a few seconds).
#
#   bash /opt/farin-src/deploy/server/harden.sh            apply
#   bash /opt/farin-src/deploy/server/harden.sh --check    only say what is set
#
#   1. nobody makes an account for himself (accounts come from «مدیریت کاربران»; Supabase's sample settings leave it open)
#   2. sign-in tries are limited per address, and a password has at least 8 characters
#   3. browser protections on every page (no framing by other sites, no guessing of file types, HTTPS only), and a file
#      uploaded by a user is never run as a page of Farin: it is on the same address as the app
#   4. the clock, when no time server answers
# Messages are in English: the Windows console that runs ssh cannot show Persian text.
set -euo pipefail
SUPA_DIR=${SUPA_DIR:-/opt/supabase}
CADDYFILE=${CADDYFILE:-/etc/caddy/Caddyfile}
SNIPPET=${SNIPPET:-/etc/caddy/farin-security.conf}
say() { printf 'security: %s\n' "$*"; }
[ "$(id -u)" = 0 ] || { echo "Run as root."; exit 1; }
cd "$SUPA_DIR"
YML=docker-compose.farin.yml

if [ "${1:-}" = --check ]; then
  grep -E '^(DISABLE_SIGNUP|ENABLE_PHONE_SIGNUP|ENABLE_PHONE_AUTOCONFIRM|ENABLE_ANONYMOUS_USERS)=' .env || true
  grep -q GOTRUE_RATE_LIMIT_HEADER "$YML" 2>/dev/null && echo "sign-in limit: ON" || echo "sign-in limit: OFF"
  grep -q "import $SNIPPET" "$CADDYFILE" 2>/dev/null && echo "browser protections: ON" || echo "browser protections: OFF"
  exit 0
fi

# ── 1, 2: the sign-in service
changed=
cp -p .env .env.before-harden; [ -f "$YML" ] && cp -p "$YML" "$YML.before-harden"
for kv in DISABLE_SIGNUP=true ENABLE_PHONE_SIGNUP=false ENABLE_PHONE_AUTOCONFIRM=false ENABLE_ANONYMOUS_USERS=false; do
  k=${kv%%=*}
  grep -qx "$kv" .env && continue
  if grep -q "^$k=" .env; then sed -i "s|^$k=.*|$kv|" .env; else echo "$kv" >> .env; fi
  changed=1
done
if [ -f "$YML" ] && ! grep -q GOTRUE_RATE_LIMIT_HEADER "$YML" && ! grep -qE '^  auth:' "$YML"; then
  # Caddy writes the visitor's address in X-Forwarded-For itself and drops what the visitor sent. One office is one address,
  # so the renewal of open sessions (300 in five minutes) is not cut short
  cat >> "$YML" <<'YAML'
  auth:
    environment:
      GOTRUE_RATE_LIMIT_HEADER: X-Forwarded-For
      GOTRUE_RATE_LIMIT_TOKEN_REFRESH: "300"
      GOTRUE_PASSWORD_MIN_LENGTH: "8"
YAML
  changed=1
fi
if [ -n "$changed" ]; then
  ok=
  if docker compose config -q >/dev/null 2>&1 && docker compose up -d auth >/dev/null 2>&1; then
    key=$(grep '^ANON_KEY=' .env | head -1 | cut -d= -f2- | tr -d "\"'")
    for _ in $(seq 20); do
      if curl -sf -m 5 -H "apikey: $key" http://127.0.0.1:8000/auth/v1/settings 2>/dev/null | grep -q '"disable_signup":true'; then ok=1; break; fi
      sleep 3
    done
  fi
  if [ -n "$ok" ]; then say "sign-up closed, sign-in tries limited"
  else
    mv .env.before-harden .env; [ -f "$YML.before-harden" ] && mv "$YML.before-harden" "$YML"
    docker compose up -d auth >/dev/null 2>&1 || true
    say "the sign-in service did not come up with the new settings; the old ones are back"
  fi
fi
rm -f .env.before-harden "$YML.before-harden"

# ── 4: the clock. The time servers Ubuntu comes with do not answer from Iran; a clock that drifts refuses the codes of the
# authenticator app and writes wrong times on signatures. Only where the clock is not set by anybody yet
NTP=${NTP_CONF:-/etc/chrony/conf.d/farin.conf}
if [ -d "$(dirname "$NTP")" ] && [ ! -f "$NTP" ] && ! timedatectl 2>/dev/null | grep -q 'synchronized: yes'; then
  # «ignore»: the silent servers with signed time must not keep the others from being used
  printf '%s\n' 'authselectmode ignore' 'server ir.pool.ntp.org iburst' 'server pool.ntp.org iburst' 'server time.cloudflare.com iburst' 'server ntp.day.ir iburst' > "$NTP"
  systemctl restart chrony >/dev/null 2>&1 && say "time servers set (chronyc sources shows them)" || { rm -f "$NTP"; say "the clock could not be set"; }
fi

# ── 3: Caddy
[ -f "$CADDYFILE" ] && command -v caddy >/dev/null || exit 0
new=$(mktemp)
cat > "$new" <<'CADDY'
# Farin PMIS — written by deploy/server/harden.sh, used by the site in the Caddyfile
header {
	X-Content-Type-Options nosniff
	X-Frame-Options SAMEORIGIN
	Referrer-Policy strict-origin-when-cross-origin
	Permissions-Policy "payment=(), usb=(), serial=()"
	Strict-Transport-Security "max-age=31536000"
	-Server
}
@farin_page not path /rest/v1/* /auth/v1/* /storage/v1/* /functions/v1/* /realtime/v1/* /graphql/v1/*
header @farin_page Content-Security-Policy "script-src 'self' 'wasm-unsafe-eval' blob:; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; frame-ancestors 'self'; form-action 'self'"
# a page, drawing or script that a user uploaded opens without any right: no scripts, no access to the signed-in Farin
@farin_files path /storage/v1/*
handle @farin_files {
	reverse_proxy 127.0.0.1:8000 {
		# files that cannot run anything pass as they are; all others (pages, SVG, types nobody knows) open in a closed box
		@passive {
			header Content-Type application/pdf*
			header Content-Type application/json*
			header Content-Type application/octet-stream*
			header Content-Type application/zip*
			header Content-Type application/vnd.*
			header Content-Type image/png*
			header Content-Type image/jpeg*
			header Content-Type image/webp*
			header Content-Type image/gif*
			header Content-Type video/*
			header Content-Type audio/*
		}
		handle_response @passive {
			copy_response
		}
		handle_response {
			header Content-Security-Policy "sandbox; default-src 'none'; img-src data:; style-src 'unsafe-inline'"
			copy_response
		}
	}
}
CADDY
if ! cmp -s "$new" "$SNIPPET" || ! grep -q "import $SNIPPET" "$CADDYFILE"; then
  cp -p "$CADDYFILE" "$CADDYFILE.before-harden"; [ -f "$SNIPPET" ] && cp -p "$SNIPPET" "$SNIPPET.before-harden"
  install -m 644 "$new" "$SNIPPET"
  # inside the site itself: right after its first «encode» line
  grep -q "import $SNIPPET" "$CADDYFILE" || sed -i "0,/^\tencode .*/s||&\n\timport $SNIPPET|" "$CADDYFILE"
  if grep -q "import $SNIPPET" "$CADDYFILE" && caddy validate --config "$CADDYFILE" --adapter caddyfile >/dev/null 2>&1 && ${CADDY_RELOAD:-systemctl reload caddy} >/dev/null 2>&1; then
    say "browser protections on"
  else
    mv "$CADDYFILE.before-harden" "$CADDYFILE"
    if [ -f "$SNIPPET.before-harden" ]; then mv "$SNIPPET.before-harden" "$SNIPPET"; else rm -f "$SNIPPET"; fi
    ${CADDY_RELOAD:-systemctl reload caddy} >/dev/null 2>&1 || true
    say "Caddy refused the new settings; the old ones are back"
  fi
  rm -f "$CADDYFILE.before-harden" "$SNIPPET.before-harden"
fi
rm -f "$new"
