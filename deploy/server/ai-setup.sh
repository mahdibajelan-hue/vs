#!/usr/bin/env bash
# Farin PMIS — connect an AI model (Arvan, or any OpenAI-compatible service). The address, the key and the model name are tried
# here first and kept only if the service answers.
#
#   bash /opt/farin-src/deploy/server/ai-setup.sh light    the cheap model for the everyday work
#   bash /opt/farin-src/deploy/server/ai-setup.sh strong   a better model, used only for drafting, translating and judging (optional)
#   bash /opt/farin-src/deploy/server/ai-setup.sh voice    a model that turns speech into text (optional)
#   bash /opt/farin-src/deploy/server/ai-setup.sh          what is set (never the keys)
#   bash /opt/farin-src/deploy/server/ai-setup.sh --remove strong
#   bash /opt/farin-src/deploy/server/ai-setup.sh voice-test            the same speech given to several models: how long each takes, what it writes
#   bash /opt/farin-src/deploy/server/ai-setup.sh voice-use MODEL-NAME  this model writes down speech from now on (the address and the key stay)
set -euo pipefail
SUPA_DIR=${SUPA_DIR:-/opt/supabase}
FILE=$SUPA_DIR/functions.env
die() { printf '\033[1;31m✘ %s\033[0m\n' "$*"; exit 1; }
ok()  { printf '\033[1;32m✔ %s\033[0m\n' "$*"; }
[ "$(id -u)" = 0 ] || die "Run this script as root."
[ -d "$SUPA_DIR" ] || die "Supabase is not installed on this server yet - run install.sh first."
touch "$FILE"; chmod 600 "$FILE"
restart() { (cd "$SUPA_DIR" && docker compose up -d functions >/dev/null 2>&1) && ok "functions restarted with the new settings" || die "Saved, but the functions did not restart. Run: cd $SUPA_DIR && docker compose up -d functions"; }
drop() { grep -vE "^AI_$1_(BASE_URL|API_KEY|MODEL|AUTH)=" "$FILE" > "$FILE.tmp" || true; chmod 600 "$FILE.tmp"; mv "$FILE.tmp" "$FILE"; }
value() { sed -n "s/^$1='\(.*\)'\$/\1/p" "$FILE" | tail -1; }
trim() { sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//'; }

# ---- speech: comparing models, and changing the one in use, with the address and the key that are already set
SAMPLE=${SAMPLE:-$(cd "$(dirname "$0")/../.." && pwd)/src/pages/ai/voice-sample.mp3}
speech_slot() { s=VOICE; [ -n "$(value AI_VOICE_BASE_URL)" ] || s=LIGHT; base=$(value "AI_${s}_BASE_URL"); key=$(value "AI_${s}_API_KEY"); auth=$(value "AI_${s}_AUTH"); auth=${auth:-Bearer}; now=$(value "AI_${s}_MODEL")
  [ -n "$base" ] || die "No model is connected yet. Start with: bash $0 light"; [ -f "$SAMPLE" ] || die "The sample recording is missing: $SAMPLE"; work=$(mktemp -d); trap 'rm -rf "$work"' EXIT; }
# one try: prints the HTTP code and the seconds; the answer is left in $work/out
speak() { local m=$1 low=${1,,} extra=
  if [[ "$low" =~ whisper|transcribe ]]; then curl -s -m 40 -o "$work/out" -w '%{http_code} %{time_total}' -F "file=@$SAMPLE;type=audio/mpeg" -F "model=$m" -F language=fa -F 'prompt=گفتار فارسی است و با خط فارسی نوشته می‌شود؛ عددها با رقم.' -F response_format=json -K - <<C || true
url = "$base/audio/transcriptions"
header = "Authorization: $auth $key"
C
  else
    # the Flash models think first unless told not to, as the app tells them
    [[ "$low" =~ gemini-2.*flash ]] && [[ ! "$low" =~ lite ]] && extra=',"reasoning_effort":"none"'; [[ "$low" =~ gemini-3.*flash ]] && [[ ! "$low" =~ lite ]] && extra=',"reasoning_effort":"low"'
    { printf '{"model":"%s","temperature":0%s,"messages":[{"role":"user","content":[{"type":"text","text":"Transcribe this audio recording exactly as spoken. The language is Persian (Farsi). Return ONLY the transcript text."},{"type":"input_audio","input_audio":{"format":"mp3","data":"' "$m" "$extra"; base64 -w0 "$SAMPLE"; printf '"}}]}]}'; } > "$work/in"
    curl -s -m 40 -o "$work/out" -w '%{http_code} %{time_total}' --data-binary "@$work/in" -K - <<C || true
url = "$base/chat/completions"
header = "Authorization: $auth $key"
header = "Content-Type: application/json"
C
  fi; }
wrote() { python3 -c 'import json,sys
d=json.load(open(sys.argv[1])); t=d.get("text"); t=t if t is not None else d["choices"][0]["message"]["content"]; print(" ".join(str(t or "").split())[:160])' "$work/out" 2>/dev/null || true; }

case "${1:-}" in
  voice-test) shift; speech_slot
      if [ $# -gt 0 ]; then list=("$@"); else
        curl -s -m 20 -o "$work/models" -K - <<C || true
url = "$base/models"
header = "Authorization: $auth $key"
C
        mapfile -t list < <(python3 -c 'import json,sys,re
d=json.load(open(sys.argv[1])); n=[m["id"] for m in d.get("data",[])]
n=[x for x in n if re.search(r"(?i)whisper|transcribe|gemini.*flash|audio",x) and not re.search(r"(?i)image|tts|embed|live|translate",x)]
print("\n".join(n[:12]))' "$work/models" 2>/dev/null || true)
        [ -n "${list[*]:-}" ] || list=("$now" Gemini-3.1-Flash-Lite Gemini-3.5-Flash-Lite Gemini-2.0-Flash Gemini-2.5-Flash Gemini-3-Flash whisper-1 whisper-large-v3 gpt-4o-mini-transcribe)
      fi
      echo "In use now: $now"; echo "The recording says: امروز از ایستگاه تقویت فشار گاز بازدید شد. پیشرفت نصب لوله"; echo
      for m in "${list[@]}"; do
        [[ "$m" =~ ^[A-Za-z0-9._:/@+-]+$ ]] || continue
        times=; text=; bad=
        for _ in 1 2 3; do : > "$work/out"; read -r code sec <<< "$(speak "$m")"; if [ "$code" = 200 ]; then times="$times $(printf '%.1f' "$sec")s"; t=$(wrote); [ -z "$t" ] || text=$t; else bad="$code"; times="$times x"; [ "$code" = 000 ] || [ "$code" = 429 ] || [ "$code" = 503 ] || break; fi; done
        if [ -n "$text" ]; then printf '\033[1m%s\033[0m  %s\n    %s\n' "$m" "$times" "$text"; elif [ -n "$bad" ]; then printf '%s  not available (%s)\n' "$m" "$bad"; else printf '%s  %s  wrote nothing\n' "$m" "$times"; fi
      done
      echo; echo "To change it: bash $0 voice-use MODEL-NAME"; exit 0 ;;
  voice-use) model=${2:-}; [[ "$model" =~ ^[A-Za-z0-9._:/@+-]+$ ]] || die "Write the model name after voice-use."
      speech_slot; read -r code sec <<< "$(speak "$model")"; [ "$code" = 200 ] || die "$model did not take the recording ($code). Nothing was changed."
      [ -n "$(wrote)" ] || die "$model wrote nothing for the recording. Nothing was changed."
      drop VOICE; printf "AI_VOICE_BASE_URL='%s'\nAI_VOICE_MODEL='%s'\nAI_VOICE_API_KEY='%s'\nAI_VOICE_AUTH='%s'\n" "$base" "$model" "$key" "$auth" >> "$FILE"
      ok "speech is written down by $model (${sec}s)"; restart; exit 0 ;;
  "") n=0; for s in LIGHT STRONG VOICE; do m=$(value "AI_${s}_MODEL"); if [ -n "$m" ]; then n=1; printf '  %-7s %s  (%s)\n' "$s" "$m" "$(value "AI_${s}_BASE_URL" | cut -d/ -f3)"; fi; done
      [ "$n" = 1 ] || echo "No model is connected yet. Start with: bash $0 light"; exit 0 ;;
  --remove) case "${2:-}" in light|strong|voice) drop "${2^^}"; ok "$2 removed"; restart; exit 0 ;; *) die "Which one? light, strong or voice" ;; esac ;;
  light|strong|voice) slot=${1^^} ;;
  *) die "Say which one: light, strong or voice" ;;
esac

echo "Copy these three from the service's panel (Arvan: AI, then your endpoint)."
read -rp  "1) Address (Base URL), then Enter: " base
read -rp  "2) Model name, exactly as in the panel, then Enter: " model
read -rsp "3) Access key (typing is hidden), then Enter: " key; echo
base=$(printf '%s' "$base" | trim | sed -e 's:/*$::' -e 's:/chat/completions$::'); model=$(printf '%s' "$model" | trim); key=$(printf '%s' "$key" | trim)
key=${key#Bearer }; key=${key#apikey }
[[ "$base" =~ ^https?://[A-Za-z0-9._:/%~-]+$ ]] || die "The address must begin with https:// and have no spaces - nothing changed."
[[ "$model" =~ ^[A-Za-z0-9._:/@+-]+$ ]] || die "The model name is not right - nothing changed."
[[ "$key" =~ ^[A-Za-z0-9._:/@+=~-]+$ ]] || die "The key is empty or has a strange character - nothing changed."

body=$(mktemp); trap 'rm -f "$body"' EXIT
# the key goes in through standard input, so it does not show in the list of running programs
try() { curl -s -m 60 -o "$body" -w '%{http_code}' -K - <<C || echo "$?" > "$body"
url = "$1/chat/completions"
header = "Authorization: $2 $key"
header = "Content-Type: application/json"
data = "{\"model\":\"$model\",\"messages\":[{\"role\":\"user\",\"content\":\"Reply with OK\"}]}"
C
}
found=
if [ "$slot" = VOICE ] && [[ "${model,,}" =~ whisper|transcribe ]]; then echo "A speech model cannot be asked a question; it is kept without a try."; found=$base; auth=Bearer
else
  echo "Trying…"
  for b in "$base" "$base/v1"; do
    [ "$b" = "${base%/v1}/v1/v1" ] && continue
    for a in Bearer apikey; do code=$(try "$b" "$a"); if [ "$code" = 200 ] && grep -q '"choices"' "$body"; then found=$b; auth=$a; break 2; fi; [ "$code" = 401 ] || [ "$code" = 403 ] || break; done
    [ "$code" = 404 ] || break
  done
fi
if [ -z "$found" ]; then
  case "$code" in
    000) h=$(printf '%s' "$base" | cut -d/ -f3 | cut -d: -f1)
         case "$(head -c 3 "$body")" in
           6) why="the name $h has no address yet (DNS record missing or not spread)" ;; 7) why="$h refused the connection" ;; 28) why="$h did not answer in time" ;;
           35|51|58|60) why="the security certificate (HTTPS) of $h is not ready or not right" ;; *) why="the server cannot reach $h (curl error $(head -c 3 "$body"))" ;;
         esac; : > "$body" ;; 401|403) why="the key was not accepted" ;; 402) why="no credit - charge the service" ;; 404) why="the address or the model name is not right" ;; 429) why="too many requests or no credit" ;; *) why="the service gave an error" ;;
  esac
  printf '%s\n' "$(head -c 400 "$body" | tr -d '\n' | sed "s/$(printf '%s' "$key" | sed 's/[][\.*^$/]/\\&/g')/…/g")"
  die "It did not answer ($code): $why. Nothing was changed."
fi
drop "$slot"
printf "AI_%s_BASE_URL='%s'\nAI_%s_MODEL='%s'\nAI_%s_API_KEY='%s'\nAI_%s_AUTH='%s'\n" "$slot" "$found" "$slot" "$model" "$slot" "$key" "$slot" "$auth" >> "$FILE"
ok "$1 is connected: $model"
restart
echo "Now open the app: user management, then the AI page, and press the test button."
