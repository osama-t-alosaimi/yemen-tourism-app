#!/usr/bin/env python3
"""Bundle per-landmark narration MP3s into duration-balanced sprite files (each ~4MB max).

Individual files audio/<id>.mp3 stay local (gitignored); only
audio/sprite-*.mp3 and audio/index.json are committed/published.
Run after adding a landmark + its audio/<id>.mp3:
    python3 tools/build-audio-sprites.py
Requires ffmpeg/ffprobe. Stream-copy concatenation was tried first but
MP3 encoder-delay padding shifted every segment boundary (~55ms per
file) and produced non-monotonic DTS warnings, so sprites are joined
with the concat filter and re-encoded once at the same 32kbps/24kHz
mono settings, keeping index offsets accurate.
"""
import json, os, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
AUDIO = os.path.join(ROOT, "audio")
MAX_SPRITE_SECONDS = 950  # ~3.8MB at 32kbps

def duration(path):
    out = subprocess.check_output(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration",
         "-of", "csv=p=0", path], text=True)
    return float(out.strip())

def main():
    places = json.load(open(os.path.join(ROOT, "data/places.json"),
                            encoding="utf-8"))["places"]
    ids = [p["id"] for p in places]
    missing = [i for i in ids if not os.path.exists(os.path.join(AUDIO, i + ".mp3"))]
    if missing:
        sys.exit("Missing narration MP3s: " + ", ".join(missing))
    # Balance sprites by narration duration so no file exceeds ~4MB,
    # even though early landmarks have much longer texts than later ones.
    chunks, chunk, chunk_dur = [], [], 0.0
    for pid in ids:
        d = duration(os.path.join(AUDIO, pid + ".mp3"))
        if chunk and chunk_dur + d > MAX_SPRITE_SECONDS:
            chunks.append(chunk); chunk, chunk_dur = [], 0.0
        chunk.append(pid); chunk_dur += d
    if chunk:
        chunks.append(chunk)
    index = {}
    for g, chunk in enumerate(chunks):
        sprite = f"sprite-{g + 1}.mp3"
        start = 0.0
        inputs, filters = [], []
        for n, pid in enumerate(chunk):
            path = os.path.join(AUDIO, pid + ".mp3")
            inputs += ["-i", path]
            filters.append(f"[{n}:a]")
            dur = duration(path)
            index[pid] = {"file": sprite, "start": round(start, 3),
                          "duration": round(dur, 3)}
            start += dur
        graph = "".join(filters) + f"concat=n={len(chunk)}:v=0:a=1[out]"
        subprocess.run(
            ["ffmpeg", "-y", "-v", "error"] + inputs +
            ["-filter_complex", graph, "-map", "[out]",
             "-codec:a", "libmp3lame", "-b:a", "32k", "-ar", "24000",
             "-ac", "1", os.path.join(AUDIO, sprite)],
            check=True)
        print(sprite, len(chunk), "landmarks", round(start, 2), "s",
              os.path.getsize(os.path.join(AUDIO, sprite)), "bytes")
    with open(os.path.join(AUDIO, "index.json"), "w", encoding="utf-8") as fh:
        json.dump(index, fh, ensure_ascii=False, indent=1, sort_keys=True)
        fh.write("\n")
    print("index.json:", len(index), "landmarks")

if __name__ == "__main__":
    main()
