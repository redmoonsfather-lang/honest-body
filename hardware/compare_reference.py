"""Compare local reference audio and a physical stereo recording, without speech recognition."""
import argparse
import json
from pathlib import Path
import wave

import numpy as np


def read(path):
    with wave.open(str(path)) as wav:
        if (wav.getsampwidth(), wav.getframerate(), wav.getcomptype()) != (2, 16000, "NONE"):
            raise ValueError("Use a 16 kHz 16-bit PCM WAV")
        return np.frombuffer(wav.readframes(wav.getnframes()), dtype="<i2").reshape(-1, wav.getnchannels())


def spectrogram(channel):
    # Each onset is localized to a 10-ms grid using a 30-ms Hann window.
    frames = np.lib.stride_tricks.sliding_window_view(channel, 480)[::160]
    power = np.abs(np.fft.rfft(frames * np.hanning(480), axis=1)) ** 2
    bins = np.fft.rfftfreq(480, 1/16000)
    edges = np.geomspace(180, 5200, 17)
    bands = np.column_stack([power[:, (bins >= a) & (bins < b)].mean(axis=1)
                             for a, b in zip(edges, edges[1:])])
    # Use the temporal contour. Room and microphone response can change overall energy by band.
    db = 10*np.log10(np.maximum(bands, 1.0))
    return np.maximum(db, db.max(axis=0) - 36)


def compare(recording, reference):
    target = spectrogram(reference)
    target -= target.mean(axis=0)
    norm = np.sqrt(np.sum(target**2, axis=0))
    scores = []
    for start in range(len(recording) - len(target) + 1):
        window = recording[start:start+len(target)]
        centered = window - window.mean(axis=0)
        denominator = norm * np.sqrt(np.sum(centered**2, axis=0))
        r = np.sum(target * centered, axis=0) / np.maximum(denominator, 1e-12)
        scores.append(float(r.mean()))
    best = int(np.argmax(scores))
    return {"best_offset_s": round(best / 100, 2), "mean_band_correlation": round(scores[best], 3)}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--recording", required=True, type=Path)
    p.add_argument("--reference", required=True, type=Path, help="speech-only reference without pilot tones")
    p.add_argument("--alternative", required=True, type=Path, help="different speech-only reference for comparison")
    p.add_argument("--json", type=Path)
    args = p.parse_args()
    recorded = read(args.recording)
    refs = {k: read(v)[:, 0] for k, v in (("played", args.reference), ("other", args.alternative))}
    report = []
    for i in range(recorded.shape[1]):
        features = spectrogram(recorded[:, i])
        report.append({name: compare(features, speech) for name, speech in refs.items()})
    out = json.dumps(report, ensure_ascii=False, indent=2)
    print(out)
    if args.json:
        args.json.write_text(out, encoding="utf-8")


if __name__ == "__main__":
    main()
