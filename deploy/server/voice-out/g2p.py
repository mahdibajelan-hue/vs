"""Persian writing to Persian sounds, with the ezafe («کتابِ من» → ketAb-e man). Runs the small model persian-g2p-tiny (ByT5, 2+2 layers, MIT licence) with
numpy alone, so the container needs no new library. The model (huggingface.co/mehdi-hf/persian-g2p-tiny, kept beside this file with 16-bit
numbers) comes with Farin itself, because the server cannot always reach the place it is from. Sounds: a A e o i u, S=ش C=چ Z=ژ q=ق/غ x=خ ?=ع/ء, and -e / -ye for the ezafe."""
import json, math, struct

import numpy as np

D, H, K = 512, 6, 64


def read(path):
    with open(path, "rb") as f:
        size = struct.unpack("<Q", f.read(8))[0]
        head = json.loads(f.read(size)); body = f.read()
    kind = {"F16": np.float16, "F32": np.float32}
    return {k: np.frombuffer(body, kind[v["dtype"]], count=int(np.prod(v["shape"])), offset=v["data_offsets"][0]).reshape(v["shape"]).astype(np.float32) for k, v in head.items() if k != "__metadata__"}


def soft(x):
    x = np.exp(x - x.max(-1, keepdims=True)); return x / x.sum(-1, keepdims=True)


def bucket(far, both):
    """how T5 groups distances: one by one when near, by powers when far"""
    n, base = -far, np.zeros_like(far); many = 32
    if both:
        many = 16; base = (n < 0) * many; n = np.abs(n)
    else:
        n = np.maximum(n, 0)
    near = many // 2
    big = near + (np.log(np.maximum(n, 1) / near) / np.log(128 / near) * (many - near)).astype(np.int64)
    return base + np.where(n < near, n, np.minimum(big, many - 1))


class G2P:
    def __init__(self, path):
        self.w = read(path)
        self.out = self.w["lm_head.weight"].T

    def norm(self, x, name):
        return x / np.sqrt((x * x).mean(-1, keepdims=True) + 1e-6) * self.w[name + ".layer_norm.weight"]

    def heads(self, x, name):
        y = x @ self.w[name + ".weight"].T
        return y.reshape(*y.shape[:-1], H, K).swapaxes(-2, -3)  # (batch, heads, letters, K)

    def look(self, q, k, v, name, bias=0):
        y = (soft(q @ k.swapaxes(-1, -2) + bias) @ v).swapaxes(-2, -3)
        return y.reshape(*y.shape[:-2], H * K) @ self.w[name + ".o.weight"].T

    def feed(self, x, name):
        y = self.norm(x, name); n = name + ".DenseReluDense"; a = y @ self.w[n + ".wi_0.weight"].T
        gate = 0.5 * a * (1 + np.tanh(math.sqrt(2 / math.pi) * (a + 0.044715 * a ** 3)))
        return x + (gate * (y @ self.w[n + ".wi_1.weight"].T)) @ self.w[n + ".wo.weight"].T

    def encode(self, ids):
        x = self.w["shared.weight"][ids][None]; at = np.arange(len(ids))
        bias = self.w["encoder.block.0.layer.0.SelfAttention.relative_attention_bias.weight"][bucket(at[None] - at[:, None], True)].transpose(2, 0, 1)
        for b in range(2):
            n = f"encoder.block.{b}.layer."; y = self.norm(x, n + "0"); a = n + "0.SelfAttention"
            x = x + self.look(self.heads(y, a + ".q"), self.heads(y, a + ".k"), self.heads(y, a + ".v"), a, bias)
            x = self.feed(x, n + "1")
        x = self.norm(x, "encoder.final") if "encoder.final.layer_norm.weight" in self.w else x / np.sqrt((x * x).mean(-1, keepdims=True) + 1e-6) * self.w["encoder.final_layer_norm.weight"]
        return [(self.heads(x, f"decoder.block.{b}.layer.1.EncDecAttention.k"), self.heads(x, f"decoder.block.{b}.layer.1.EncDecAttention.v")) for b in range(2)]

    def __call__(self, text, beams=4):
        ids = np.array([c + 3 for c in text.encode()] + [1]); seen = self.encode(ids); top = min(480, 2 * len(ids) + 20)
        rel = self.w["decoder.block.0.layer.0.SelfAttention.relative_attention_bias.weight"]
        rows, score, past, done = [[0]], np.zeros(1, np.float32), [None, None], []
        for t in range(top):
            x = self.w["shared.weight"][[r[-1] for r in rows]][:, None]
            bias = rel[bucket(np.arange(t + 1) - t, False)].T[None, :, None]
            for b in range(2):
                n = f"decoder.block.{b}.layer."; y = self.norm(x, n + "0"); a = n + "0.SelfAttention"
                k, v = self.heads(y, a + ".k"), self.heads(y, a + ".v")
                if past[b] is not None:
                    k, v = np.concatenate([past[b][0], k], 2), np.concatenate([past[b][1], v], 2)
                past[b] = (k, v)
                x = x + self.look(self.heads(y, a + ".q"), k, v, a, bias)
                a = n + "1.EncDecAttention"; y = self.norm(x, n + "1")
                x = x + self.look(self.heads(y, a + ".q"), seen[b][0], seen[b][1], a)
                x = self.feed(x, n + "2")
            x = x[:, 0]; x = x / np.sqrt((x * x).mean(-1, keepdims=True) + 1e-6) * self.w["decoder.final_layer_norm.weight"]
            p = x @ self.out; p = p - p.max(-1, keepdims=True); p = p - np.log(np.exp(p).sum(-1, keepdims=True)) + score[:, None]
            best = np.argsort(p, axis=None)[::-1][: 2 * beams]; keep = []
            for rank, i in enumerate(best):
                r, c = divmod(int(i), p.shape[1]); s = float(p[r, c])
                if c == 1:
                    if rank < beams:
                        done.append((s / (t + 1), rows[r][1:])); done = sorted(done, reverse=True)[:beams]
                elif len(keep) < beams:
                    keep.append((r, c, s))
            if not keep or (len(done) >= beams and done[-1][0] >= keep[0][2] / (t + 1)):
                break
            pick = [r for r, _, _ in keep]; rows = [rows[r] + [c] for r, c, _ in keep]; score = np.array([s for _, _, s in keep], np.float32)
            past = [(k[pick], v[pick]) for k, v in past]
        row = max(done)[1] if done else rows[0][1:]
        return bytes(c - 3 for c in row if 3 <= c < 259).decode("utf-8", "ignore").strip()
