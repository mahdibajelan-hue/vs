#!/usr/bin/env bash
# Farin PMIS — connect the mailbox that sends the letters (and the one-time codes) by e-mail.
#
#   bash /opt/farin-src/deploy/server/mail-setup.sh            asks for the five values, sends a test mail, and keeps them only if it was accepted
#   bash /opt/farin-src/deploy/server/mail-setup.sh --remove   disconnect it
#
# The values are in the panel of the company that keeps the mailbox (cPanel: Email Accounts, Connect Devices). They are kept in
# /opt/supabase/functions.env (readable by root only); nothing is written into the app or the repository.
set -euo pipefail
SUPA_DIR=${SUPA_DIR:-/opt/supabase}; FILE=$SUPA_DIR/functions.env
die() { printf '\033[1;31m✘ %s\033[0m\n' "$*"; exit 1; }
ok()  { printf '\033[1;32m✔ %s\033[0m\n' "$*"; }
trim() { sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//'; }
[ "$(id -u)" = 0 ] || die "Run this script as root."
[ -d "$SUPA_DIR" ] || die "Supabase is not installed on this server yet - run install.sh first."
touch "$FILE" && chmod 600 "$FILE"
drop() { { grep -v '^SMTP_' "$FILE" || true; } > "$FILE.tmp"; mv "$FILE.tmp" "$FILE"; chmod 600 "$FILE"; }
restart() { (cd "$SUPA_DIR" && docker compose up -d functions >/dev/null 2>&1) && ok "functions restarted with the new settings"; }
case "${1:-}" in --remove) drop; ok "mail removed"; restart; exit 0 ;; "") ;; *) die "Only --remove is known." ;; esac

read -rp  "1) Mail server (SMTP host, e.g. mail.example.ir), then Enter: " host
read -rp  "2) Port (465 or 587; empty: 465), then Enter: " port
read -rp  "3) The mailbox, e.g. letters@example.ir, then Enter: " user
read -rsp "4) Its password (typing is hidden), then Enter: " pass; echo
read -rp  "5) An address of your own to get the test mail, then Enter: " to
host=$(printf '%s' "$host" | trim); port=$(printf '%s' "${port:-465}" | trim); user=$(printf '%s' "$user" | trim); to=$(printf '%s' "$to" | trim)
mail='^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$'
[[ "$host" =~ ^[A-Za-z0-9.-]+$ ]] || die "The mail server is only a name, without https:// - nothing changed."
[[ "$port" =~ ^(465|587|2525)$ ]] || die "The port is 465, 587 or 2525 - nothing changed."
[[ "$user" =~ $mail ]] && [[ "$to" =~ $mail ]] || die "That is not an e-mail address - nothing changed."
[ -n "$pass" ] || die "The password is empty - nothing changed."
case "$pass" in *"'"*|*'"'*|*'\'*) die "The password has a quote or a backslash, which this file cannot hold. Choose another one in the panel.";; esac

msg=$(mktemp); trap 'rm -f "$msg"' EXIT
printf 'From: Farin PMIS <%s>\r\nTo: <%s>\r\nSubject: Farin test mail\r\nDate: %s\r\nMessage-ID: <%s@%s>\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=utf-8\r\n\r\nThis is a test. The mailbox of Farin is connected.\r\n' "$user" "$to" "$(date -R)" "farin-$(date +%s)-$RANDOM" "${user#*@}" > "$msg"
if [ "$port" = 465 ]; then url="smtps://$host:465"; else url="smtp://$host:$port"; fi
echo "Sending the test mail…"
# the password goes in through standard input, so it does not show in the list of running programs
code=0; curl -sS -m 40 -K - 2> "$msg.err" <<C || code=$?
url = "$url/${user#*@}"
ssl-reqd
user = "$user:$pass"
mail-from = "<$user>"
mail-rcpt = "<$to>"
upload-file = "$msg"
C
err=$(head -c 300 "$msg.err" | tr -d '\n'); rm -f "$msg.err"
case "$code" in
  0) ;; 6) die "The name $host has no address (DNS). Nothing was changed." ;; 7|28) die "$host does not answer on port $port: try the other port (465 or 587), or ask whether the server may send mail. Nothing was changed." ;;
  35|51|60) die "The security certificate of $host is not right: use the server name the panel shows. Nothing was changed." ;; 67) die "The mailbox or its password was not accepted. Nothing was changed." ;; *) die "It was not sent (curl $code: $err). Nothing was changed." ;;
esac
drop
printf "SMTP_HOST='%s'\nSMTP_PORT='%s'\nSMTP_USER='%s'\nSMTP_PASS='%s'\nSMTP_FROM='Farin PMIS <%s>'\n" "$host" "$port" "$user" "$pass" "$user" >> "$FILE"
ok "the mailbox $user is connected"
restart
echo "Look for the test mail in $to (also in the spam folder)."
