"""Farin's Persian voice: text in, mp3 out. Stands inside the server's own network only (no published port); nothing is stored or logged.
POST /say {text, raw, voice, speed, pitch, tone, rhythm, pause, kind} -> audio/mpeg or audio/wav      GET /health -> {"voices": [...], "reads": true}
raw is the text as it was written: it is read by reading.py. text is the one older apps put into words themselves, used when there is no raw."""
import glob, io, json, os, threading, wave
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import lameenc
import numpy as np
import onnxruntime as ort
from piper_tts import PiperVoice, SynthesisConfig

from reading import open_reader

DIR = os.environ.get("VOICES", "/voices")
NAMES = sorted(os.path.basename(p)[:-5] for p in glob.glob(f"{DIR}/*.onnx") if os.path.exists(p + ".json"))
FIRST = "gyro" if "gyro" in NAMES else (NAMES[0] if NAMES else "")
# two answers may be in work, but only one part is spoken at a time: its memory is needed once
loaded, lock, turn, seats = {}, threading.Lock(), threading.Lock(), threading.BoundedSemaphore(2)


LONG = 100  # sounds spoken in one go: the memory needed grows with the length, and one long sentence alone once took more than the container has
reader = open_reader()
# syllables in a second at each length the engine is asked for: it rounds every sound up, so half the speed is not twice the length, and the voices differ
PACE = {"gyro": [(8.58, .6), (6.73, .8), (6.05, 1), (5.44, 1.2), (4.82, 1.4), (4.29, 1.6), (3.93, 1.8), (3.41, 2.1)],
        "mana": [(7.43, .6), (5.83, .8), (4.98, 1), (4.44, 1.2), (3.96, 1.4), (3.58, 1.6), (3.16, 1.8), (2.87, 2.1)]}
CALM = 4.9  # speed 1: a calm reader of news


def length_for(name, speed):
    row = sorted(PACE.get(name) or [(a / b, b) for a, b in ((CALM, x) for x in (.6, 1, 1.5, 2.1))])
    return float(np.interp(CALM * speed, [a for a, _ in row], [b for _, b in row]))


def even(a, rate):
    """a part as loud as the others, its ends without a click"""
    a = np.asarray(a, np.float32); top = float(np.max(np.abs(a))) if len(a) else 0.0
    if top < 1e-6:
        return np.zeros(len(a), np.int16)
    loud = float(np.sqrt(np.mean(np.square(a[np.abs(a) > top * 0.05]))))
    a = a * min(0.97 / top, 0.2 / loud); n = min(len(a) // 2, int(rate * 0.004))
    if n:
        a[:n] *= np.linspace(0, 1, n); a[-n:] *= np.linspace(1, 0, n)
    return (a * 32767).astype(np.int16)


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
    name = b.get("voice") if b.get("voice") in NAMES else FIRST; v = voice(name)
    speed, pitch = within(b.get("speed"), 0.6, 1.6, 1.0), within(b.get("pitch"), 0.8, 1.25, 1.0)
    pause, rate = within(b.get("pause"), 0, 1.5, 0.25), v.config.sample_rate
    # a higher pitch is the same speech played faster, so it is first spoken slower by as much
    conf = SynthesisConfig(length_scale=length_for(name, speed / pitch), noise_scale=within(b.get("tone"), 0, 1.2, 0.667), noise_w_scale=within(b.get("rhythm"), 0, 1.2, 0.8))
    parts = []
    with turn:
        try:
            todo = reader.chunks((b.get("raw") or b["text"])[:1500], LONG)
        except Exception as e:  # a text the reader cannot manage is still read, the way the engine alone does it
            print("reading:", type(e).__name__, flush=True); todo = [(x, 1.0) for x in v.phonemize(b["text"][:1500])]
    for letters, rest in todo:
        with turn:
            a = v.phoneme_ids_to_audio(v.phonemes_to_ids(list(letters)), conf)
        a = even(a, rate)
        if abs(pitch - 1) > 0.005 and len(a) > 1:
            a = np.interp(np.arange(0, len(a) - 1, pitch), np.arange(len(a)), a).astype(np.int16)
        parts.append(a)
        parts.append(np.zeros(int(rate * pause * rest), np.int16))
    parts = parts[:-1]  # no silence at the very end
    pcm = np.concatenate(parts) if parts else np.zeros(1, np.int16)
    if b.get("kind") == "wav":
        out = io.BytesIO()
        with wave.open(out, "wb") as f:
            f.setnchannels(1); f.setsampwidth(2); f.setframerate(rate); f.writeframes(pcm.tobytes())
        return out.getvalue()
    enc = lameenc.Encoder()
    enc.set_bit_rate(96); enc.set_in_sample_rate(rate); enc.set_channels(1); enc.set_quality(5); enc.silence()
    return bytes(enc.encode(pcm.tobytes()) + enc.flush())


class Door(BaseHTTPRequestHandler):
    def out(self, code, body, kind="application/json"):
        self.send_response(code); self.send_header("Content-Type", kind); self.send_header("Content-Length", str(len(body))); self.end_headers(); self.wfile.write(body)

    def do_GET(self):
        self.out(200, json.dumps({"voices": [FIRST] + [n for n in NAMES if n != FIRST] if FIRST else [], "reads": reader.model is not None}).encode())

    def do_POST(self):
        size = int(self.headers.get("Content-Length") or 0)
        if self.path != "/say" or not 0 < size <= 24000:
            return self.out(400, b'{"error":"bad_request"}')
        try:
            b = json.loads(self.rfile.read(size)); assert isinstance(b, dict) and isinstance(b.get("text"), str) and b["text"].strip() and isinstance(b.get("raw", ""), str)
        except Exception:
            return self.out(400, b'{"error":"bad_request"}')
        if not seats.acquire(timeout=20):
            return self.out(503, b'{"error":"busy"}')
        try:
            self.out(200, say(b), "audio/wav" if b.get("kind") == "wav" else "audio/mpeg")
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
