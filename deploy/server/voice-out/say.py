"""Farin's Persian voice: text in, mp3 out. Stands inside the server's own network only (no published port); nothing is stored or logged.
POST /say {text, voice, speed, pitch, tone, rhythm, pause} -> audio/mpeg      GET /health -> {"voices": [...]}"""
import glob, json, os, re, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import lameenc
import numpy as np
import onnxruntime as ort
from piper_tts import PiperVoice, SynthesisConfig

DIR = os.environ.get("VOICES", "/voices")
NAMES = sorted(os.path.basename(p)[:-5] for p in glob.glob(f"{DIR}/*.onnx") if os.path.exists(p + ".json"))
FIRST = "gyro" if "gyro" in NAMES else (NAMES[0] if NAMES else "")
# two answers may be in work, but only one part is spoken at a time: its memory is needed once
loaded, lock, turn, seats = {}, threading.Lock(), threading.Lock(), threading.BoundedSemaphore(2)


LONG = 140  # letters spoken in one go: the memory needed grows with the length, and a sentence of 500 letters alone took more than the container has


def pieces(text):
    """[(part, ends a sentence)]: whole sentences; a long one is parted at its commas, and between two words when it has none"""
    out = []
    for sent in re.split(r"(?<=[.؟?!])\s+|\n+", text.strip()):
        cut = []
        for bit in re.split(r"(?<=[،؛,;])\s+", sent):
            for w in bit.split():
                while len(w) > LONG:
                    cut.append(w[:LONG]); w = w[LONG:]
                if cut and len(cut[-1]) + 1 + len(w) <= LONG:
                    cut[-1] += " " + w
                elif w:
                    # go back to the last comma, when it is not too near the beginning
                    k = max((cut[-1].rfind(c) for c in "،؛,;"), default=-1) if cut else -1
                    if 50 < k < len(cut[-1]) - 1:
                        rest = cut[-1][k + 1:].strip(); cut[-1] = cut[-1][:k + 1]; cut.append(f"{rest} {w}")
                    else:
                        cut.append(w)
        out += [(c, i == len(cut) - 1) for i, c in enumerate(cut)]
    return [(c, end) for c, end in out if re.search(r"\w", c)]


def voice(name):
    with lock:
        if name not in loaded:
            v = PiperVoice.load(f"{DIR}/{name}.onnx")
            # the engine otherwise keeps the memory of the longest sentence for good
            o = ort.SessionOptions(); o.enable_cpu_mem_arena = False; o.enable_mem_pattern = False; o.intra_op_num_threads = 2
            v.session = ort.InferenceSession(f"{DIR}/{name}.onnx", o, providers=["CPUExecutionProvider"])
            loaded[name] = v
        return loaded[name]


def within(v, low, high, normal):
    try:
        v = float(v)
    except (TypeError, ValueError):
        return normal
    return min(high, max(low, v)) if v == v else normal


def say(b):
    v = voice(b.get("voice") if b.get("voice") in NAMES else FIRST)
    speed, pitch = within(b.get("speed"), 0.6, 1.6, 1.0), within(b.get("pitch"), 0.8, 1.25, 1.0)
    pause, rate = within(b.get("pause"), 0, 1.5, 0.25), v.config.sample_rate
    # a higher pitch is the same speech played faster, so it is first spoken slower by as much
    conf = SynthesisConfig(length_scale=pitch / speed, noise_scale=within(b.get("tone"), 0, 1.2, 0.667), noise_w_scale=within(b.get("rhythm"), 0, 1.2, 0.8))
    parts, gap = [], np.zeros(int(rate * pause), np.int16)
    for text, end in pieces(b["text"][:1500]):
        with turn:
            spoken = list(v.synthesize(text, conf))
        for c in spoken:
            a = np.frombuffer(c.audio_int16_bytes, np.int16)
            if abs(pitch - 1) > 0.005 and len(a) > 1:
                a = np.interp(np.arange(0, len(a) - 1, pitch), np.arange(len(a)), a).astype(np.int16)
            parts.append(a)
        if end:
            parts.append(gap)
    if len(parts) > 1 and parts[-1] is gap:
        parts.pop()
    pcm = np.concatenate(parts) if parts else np.zeros(1, np.int16)
    enc = lameenc.Encoder()
    enc.set_bit_rate(48); enc.set_in_sample_rate(rate); enc.set_channels(1); enc.set_quality(5); enc.silence()
    return bytes(enc.encode(pcm.tobytes()) + enc.flush())


class Door(BaseHTTPRequestHandler):
    def out(self, code, body, kind="application/json"):
        self.send_response(code); self.send_header("Content-Type", kind); self.send_header("Content-Length", str(len(body))); self.end_headers(); self.wfile.write(body)

    def do_GET(self):
        self.out(200, json.dumps({"voices": [FIRST] + [n for n in NAMES if n != FIRST] if FIRST else []}).encode())

    def do_POST(self):
        size = int(self.headers.get("Content-Length") or 0)
        if self.path != "/say" or not 0 < size <= 16000:
            return self.out(400, b'{"error":"bad_request"}')
        try:
            b = json.loads(self.rfile.read(size)); assert isinstance(b, dict) and isinstance(b.get("text"), str) and b["text"].strip()
        except Exception:
            return self.out(400, b'{"error":"bad_request"}')
        if not seats.acquire(timeout=20):
            return self.out(503, b'{"error":"busy"}')
        try:
            self.out(200, say(b), "audio/mpeg")
        except Exception as e:
            print("say:", type(e).__name__, flush=True); self.out(500, b'{"error":"voice"}')
        finally:
            seats.release()

    def log_message(self, *a):
        pass


if __name__ == "__main__":
    if FIRST:
        voice(FIRST)
    print("voices:", ", ".join(NAMES) or "none", flush=True)
    ThreadingHTTPServer(("0.0.0.0", int(os.environ.get("PORT", "8080"))), Door).serve_forever()
