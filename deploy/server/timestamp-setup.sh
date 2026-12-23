#!/usr/bin/env bash
# Farin PMIS — an independent time stamp (RFC 3161) inside the sealed PDFs: a time authority outside Farin signs the moment
# together with the file's hash. Only that hash leaves the server, never the document.
#   bash /opt/farin-src/deploy/server/timestamp-setup.sh          try the public services and set the first one that answers
#   bash /opt/farin-src/deploy/server/timestamp-setup.sh URL      use this one (e.g. the service of an accredited authority)
#   bash /opt/farin-src/deploy/server/timestamp-setup.sh --off    no time stamp
set -euo pipefail
SUPA_DIR=${SUPA_DIR:-/opt/supabase}; FILE=$SUPA_DIR/functions.env
die() { printf '\033[1;31m✘ %s\033[0m\n' "$*"; exit 1; }; ok() { printf '\033[1;32m✔ %s\033[0m\n' "$*"; }
[ "$(id -u)" = 0 ] || die "Run this script as root."; [ -f "$FILE" ] || die "Run auto-update.sh once first."
write() { grep -v '^ESIGN_TSA_URL=' "$FILE" > "$FILE.tmp" || true; [ -z "$1" ] || printf "ESIGN_TSA_URL='%s'\n" "$1" >> "$FILE.tmp"; mv "$FILE.tmp" "$FILE"; chmod 600 "$FILE"; (cd "$SUPA_DIR" && docker compose up -d functions >/dev/null 2>&1) || die "The functions did not restart."; }
[ "${1:-}" != --off ] || { write ''; ok "Time stamp off"; exit 0; }
t=$(mktemp -d); trap 'rm -rf "$t"' EXIT; head -c 64 /dev/urandom > "$t/d"; openssl ts -query -data "$t/d" -sha256 -cert -out "$t/q" 2>/dev/null
try() { curl -sf -m 20 -H 'Content-Type: application/timestamp-query' --data-binary @"$t/q" -o "$t/r" "$1" && openssl ts -reply -in "$t/r" -text 2>/dev/null > "$t/x" && grep -q 'Status: Granted' "$t/x"; }
if [ -n "${1:-}" ]; then [[ "$1" =~ ^https?://[^\'[:space:]]+$ ]] || die "That is not an address."; list=$1
else list='http://timestamp.digicert.com http://timestamp.sectigo.com http://timestamp.globalsign.com/tsa/r6advanced1 http://ts.ssl.com https://freetsa.org/tsr http://timestamp.entrust.net/TSS/RFC3161sha2TS'; fi
for u in $list; do printf '%s … ' "$u"; if try "$u"; then echo yes; write "$u"; ok "Documents sealed from now on carry a time stamp of $u"; grep 'Time stamp:' "$t/x"; exit 0; else echo no; fi; done
die "No time service answered from this server; nothing was changed."
