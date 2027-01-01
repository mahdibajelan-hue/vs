"""Reads the test sentences (sentences.tsv) and compares the sounds with the right ones.
  docker exec farin-tts python /app/check.py            a summary and what is wrong
  docker exec farin-tts python /app/check.py --all      every sentence: written, as read, sounds"""
import os, re, sys, time

from reading import HERE, open_reader


def rows():
    with open(next((a for a in sys.argv[1:] if a.endswith(".tsv")), os.path.join(HERE, "sentences.tsv")), encoding="utf-8") as f:
        for line in f:
            if line.strip() and line[0] != "#":
                yield line.rstrip("\n").split("\t")


def run(reader):
    for group, text, want in rows():
        t = time.time(); read, sounds = reader.told(text); took = time.time() - t
        miss = [w for w in want.split("|") if w not in sounds]
        yield group, text, read, sounds, want, miss, took


if __name__ == "__main__":
    sums, parts, good, took = {}, 0, 0, 0
    for group, text, read, sounds, want, miss, t in run(open_reader(os.environ.get("VOICES", "/voices"))):
        s = sums.setdefault(group, [0, 0]); s[0] += not miss; s[1] += 1; n = len(want.split("|")); parts += n; good += n - len(miss); took += t
        if miss or "--all" in sys.argv:
            print(("x " if miss else "  ") + text, "  " + read, "  " + sounds, *(["  expected: " + " | ".join(miss)] if miss else []), "", sep="\n")
    for g, (a, b) in sums.items():
        print(f"{g}: {a}/{b}")
    print(f"sentences: {sum(a for a, _ in sums.values())}/{sum(b for _, b in sums.values())}   parts: {good}/{parts}   {took / max(1, sum(b for _, b in sums.values())):.2f} s each")
