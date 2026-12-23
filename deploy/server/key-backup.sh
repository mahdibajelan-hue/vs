#!/usr/bin/env bash
# Farin PMIS — a locked copy of the trust center's keys, to be kept away from this server (without them new documents cannot
# be sealed with the same identity; with them anyone could forge the seal, so the copy is encrypted with a passphrase).
#   bash /opt/farin-src/deploy/server/key-backup.sh              make the copy (asks for a passphrase twice, hidden)
#   bash /opt/farin-src/deploy/server/key-backup.sh --check F    open a copy to see that the passphrase works (shows names only)
set -euo pipefail
SUPA_DIR=${SUPA_DIR:-/opt/supabase}; FILE=$SUPA_DIR/functions.env
die() { printf '\033[1;31m✘ %s\033[0m\n' "$*"; exit 1; }
[ "$(id -u)" = 0 ] || die "Run this script as root."
if [ "${1:-}" = --check ]; then
  [ -f "${2:-}" ] || die "Which file?"
  openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -in "$2" | cut -d= -f1; exit
fi
grep -q '^ESIGN_SEAL_KEY=' "$FILE" 2>/dev/null || die "No sealing key yet - run auto-update.sh first."
out=/root/farin-keys-$(date +%F).enc; umask 077
grep '^ESIGN_' "$FILE" | openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt -out "$out" || { rm -f "$out"; die "Nothing was written."; }
printf '\033[1;32m✔ %s\033[0m\n' "$out"
echo "Copy it to two places away from this server, and give the passphrase to another person."
