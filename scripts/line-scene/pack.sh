#!/bin/sh
# Puts the rendered pictures into the module: sh scripts/line-scene/pack.sh <folder of render.cjs> — two sizes of each view, the
# machines, a strip of nine small samples of the states, and the numbers and blurs of lineScene.ts. Needs ImageMagick and Python.
set -e
IN=$1; D=src/modules/pipelinedigitaltwin/line; A=$D/art; mkdir -p $A
for m in day night; do
  for k in 0 1 2 3 4 5 6 7 8; do cp "$IN/$m-$k.webp" "$A/$m-$k-2560.webp"; convert "$IN/$m-$k.webp" -filter Lanczos -resize 1920x1080 -quality 80 -define webp:method=6 -define webp:alpha-quality=85 "$A/$m-$k-1920.webp"; done
  for x in dozer haul weld exc pick side loader; do cp "$IN/$m-$x.webp" "$A/$m-$x.webp"; done
  set --; for k in 0 1 2 3 4 5 6 7 8; do convert "$IN/$m-0.webp" "$IN/$m-$k.webp" -composite -crop 232x184+300+905 +repage -resize 116x92 "$IN/s-$m-$k.png"; set -- "$@" "$IN/s-$m-$k.png"; done
  convert "$@" +append -quality 80 "$A/$m-swatch.webp"; convert "$IN/$m-0.webp" -resize 32x18 -quality 45 "$IN/b-$m.webp"
done
python3 - "$IN" "$D/lineScene.ts" <<'P'
import base64, json, sys
i, o = sys.argv[1:]; s = json.load(open(i + '/spots.json')); j = lambda v: json.dumps(v, separators=(',', ':')); b = lambda m: 'data:image/webp;base64,' + base64.b64encode(open(f'{i}/b-{m}.webp', 'rb').read()).decode()
names = {'mid': 'MID', 'left': 'LEFT', 'right': 'RIGHT', 'top': 'TOP', 'on': 'ON', 'track': 'TRACK'}
open(o, 'w').write("/** Where the strip of the line stands in the pictures, as parts of their width and height, 241 points from the start of the line to its end: its middle, its\n * edges, four metres above its middle, the pipe on its skids, the machines' track; DIR = which of a machine's twelve headings follows the line there; LEN =\n * the drawn length in metres of the drawing; BLUR = 32 pixels of each view, shown until it arrives. Written by scripts/line-scene/pack.sh. */\ntype P = [number, number]\n" + ''.join(f"export const {n} = {j(s[k])} as unknown as P[]\n" for k, n in names.items()) + f"export const DIR = {j(s['dir'])}\nexport const LEN = {s['len']}\nexport const BLUR = {{ day: '{b('day')}', night: '{b('night')}' }}\n")
P
