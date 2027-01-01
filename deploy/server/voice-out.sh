#!/usr/bin/env bash
# Farin PMIS — the spoken voice of the managers' assistant, on this server only (container farin-tts, no open port).
#   bash /opt/farin-src/deploy/server/voice-out.sh             install or update, then test
#   bash /opt/farin-src/deploy/server/voice-out.sh --status    is it running, and how much memory it uses
#   bash /opt/farin-src/deploy/server/voice-out.sh --check     reads the test sentences and says which are wrong (add --all to see every one)
#   bash /opt/farin-src/deploy/server/voice-out.sh --read      how one text is read: … --read "پیشرفت کل پروژه ۲۹٪ است"
#   bash /opt/farin-src/deploy/server/voice-out.sh --back      go back to the version that ran before the last install
#   bash /opt/farin-src/deploy/server/voice-out.sh --remove    stop and remove it (the assistant goes back to text)
# If a voice file cannot be downloaded here, copy it by hand into /opt/farin-voice/voices and run this again; its fingerprint is checked either way.
# New words and how they are said: /opt/farin-voice/words/my-words.tsv. It is used at once, nothing has to be installed again.
set -euo pipefail
DIR=/opt/farin-voice; HERE=$(cd "$(dirname "$0")" && pwd); NAME=farin-tts; FN=${FUNCTIONS_CONTAINER:-supabase-edge-functions}
[ "$(id -u)" = 0 ] || { echo "Run this as root."; exit 1; }
# asked from inside the container, because it has no port outside
ask() { docker exec -i "$NAME" python - "$@"; }
status() {
  docker ps --filter "name=^$NAME\$" --format 'container: {{.Names}}, {{.Status}}' | grep . || { echo "container: not running"; return 1; }
  docker stats --no-stream --format 'memory: {{.MemUsage}}' "$NAME"
  ask <<'PY'
import json, time, urllib.request as u
h = json.load(u.urlopen("http://127.0.0.1:8080/health", timeout=10))
print("voices:", ", ".join(h["voices"])); print("reading Persian:", {True: "full", False: "word list only", None: "the version before"}[h.get("reads")])
t = time.time(); b = u.urlopen(u.Request("http://127.0.0.1:8080/say", json.dumps({"text": "خط چهل و هشت اینچ دوازده واحد از برنامه عقب است."}).encode()), timeout=60).read()
print(f"test: {len(b) // 1024} KB of speech in {time.time() - t:.1f} s")
assert len(b) > 5000
PY
}
start() { # image
  docker rm -f "$NAME" >/dev/null 2>&1 || true
  docker run -d --name "$NAME" --restart unless-stopped --network "$net" --memory 700m --cpus 2 --pids-limit 64 --read-only --tmpfs /tmp:size=16m --cap-drop ALL --security-opt no-new-privileges \
    --log-opt max-size=1m --log-opt max-file=2 -v "$DIR/voices:/voices:ro" -v "$DIR/words:/words:ro" "$1" >/dev/null
  for _ in $(seq 20); do sleep 1; ask <<<'import urllib.request as u; u.urlopen("http://127.0.0.1:8080/health", timeout=2)' 2>/dev/null && break; done
  status || { echo "The voice did not start:"; docker logs --tail 20 "$NAME"; return 1; }
}
network() { net=$(docker inspect -f '{{range $k, $v := .NetworkSettings.Networks}}{{$k}} {{end}}' "$FN" | awk '{print $1}'); [ -n "$net" ] || { echo "The container $FN was not found."; exit 1; }; }
case ${1:-} in
  --status) status; exit ;;
  --check) docker exec "$NAME" python /app/check.py ${2:+"$2"}; exit ;;
  --read) docker exec "$NAME" python /app/reading.py "${2:?write the text after --read}"; exit ;;
  --back) docker image inspect "$NAME:before" >/dev/null 2>&1 || { echo "There is no version before this one."; exit 1; }; network; mkdir -p "$DIR/words"; start "$NAME:before"; exit ;;
  --remove) docker rm -f "$NAME" >/dev/null 2>&1 || true; echo "Removed. The voice files are still in $DIR."; exit ;;
  '') ;;
  *) sed -n 2,11p "$0"; exit 1 ;;
esac

if ! docker ps --format '{{.Names}}' | grep -qx "$NAME"; then
  free=$(awk '/MemAvailable/{print int($2/1024)}' /proc/meminfo); echo "free memory: $free MB"
  [ "$free" -ge 900 ] || { echo "Less than 900 MB is free. Nothing was changed."; exit 1; }
fi
network

mkdir -p "$DIR/voices"
HF=https://huggingface.co
get() { # file, address, sha256
  local f=$DIR/voices/$1
  if [ -f "$f" ] && echo "$3  $f" | sha256sum -c --status; then return 0; fi
  echo "downloading $1"
  if curl -fL --retry 3 --connect-timeout 20 --max-time 900 -sS -o "$f.part" "$2" && echo "$3  $f.part" | sha256sum -c --status; then mv "$f.part" "$f"; else rm -f "$f.part"; echo "  $1 could not be downloaded whole"; return 1; fi
}
GYRO=$HF/rhasspy/piper-voices/resolve/8d2c956a41f53fda9e69322732b123196795ab29/fa/fa_IR/gyro/medium/fa_IR-gyro-medium.onnx
MANA=$HF/MahtaFetrat/Mana-Persian-Piper/resolve/ad9dd8518bedf517bd7cbc9f63b8e5c844bf5bc0/fa_IR-mana-medium.onnx
get gyro.onnx "$GYRO" 37dfae43c82ee38ca9e6aac4ffef76a74d6b282ccbc397b27761f35d355c99ba && get gyro.onnx.json "$GYRO.json" 4cd0ca01824b460f490224e284f9b68ecf07f91f3c654ba3bce59d4eb7646082 || { echo "The voice could not be installed. Nothing else was changed."; exit 1; }
# the second voice is a choice in the settings; without it the first one works
get mana.onnx "$MANA" e390c0e74ba71fd97c49ba662ee0c6e1724b462ba2d4561698af4f564840f126 && get mana.onnx.json "$MANA.json" d102276a05436613a05e1fbad8f125abcf8f56759aaf4fd36adf216653949997 || echo "  the second voice is left out"
# the small model that reads Persian (MIT, 33 MB); without it the word list and the rules still work
get persian-g2p-tiny.safetensors $HF/mehdi-hf/persian-g2p-tiny/resolve/3f6994c82e52628fe948102a7009d281fc9aa99d/model.safetensors ae2161d5062610ad9d12071cb6fc98c54c92703c31944fce04e0a3cea0a8158f || echo "  the reading model is left out; run this again later"
mkdir -p "$DIR/words"; [ -f "$DIR/words/my-words.tsv" ] || sed -n '/^# واژه‌نامه/,/^$/{/^# ---/q;p}' "$HERE/voice-out/words.tsv" > "$DIR/words/my-words.tsv"
chmod -R a+rX "$DIR"

echo "building the container"
old=$(docker inspect -f '{{.Image}}' "$NAME" 2>/dev/null || true)
docker build -q -t "$NAME" ${PIP_INDEX_URL:+--build-arg PIP_INDEX_URL="$PIP_INDEX_URL"} "$HERE/voice-out" >/dev/null
# the version that ran until now is kept, to go back to
[ -z "$old" ] || [ "$old" = "$(docker image inspect -f '{{.Id}}' "$NAME")" ] || docker tag "$old" "$NAME:before"
start "$NAME" || { docker image inspect "$NAME:before" >/dev/null 2>&1 && echo "The version before is started again." && start "$NAME:before"; exit 1; }
docker exec "$FN" true 2>/dev/null && echo "Done. In the app: Farin assistant, the sound settings button, play a sample."
