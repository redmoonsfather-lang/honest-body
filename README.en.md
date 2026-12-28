# Honest Body · 诚实的身体

**[▶ Try the live demo](https://redmoonsfather-lang.github.io/honest-body/?lang=en)　·　[中文演示](https://redmoonsfather-lang.github.io/honest-body/?lang=zh)　·　[中文说明](README.md)**

Tap a peak on a stress chart to hear what was said at that moment. Honest Body lines up meeting audio, transcripts and wearable data so you can replay the whole sentence.

[![Open the demo. The third peak is linked to the researcher’s offer to schedule a follow-up test.](docs/media/replay-preview.png)](https://redmoonsfather-lang.github.io/honest-body/?lang=en)

**Try peak 3.** The score peaks at 37.25 seconds. Playback starts at 33.43 seconds, so you hear “I'll book a follow-up for Friday” from the beginning. Tap **1** for the problem, **2** for the team's decision, or **Full transcript** to listen to the surrounding conversation.

The 46-second demo includes English and Mandarin audio, transcripts and controls. All voices and readings are synthetic. You can try it without an account, a wearable or a file upload. A timestamp can help you find a moment. It cannot tell you why a reading changed.

## Explore a full day

[Open the full workspace in Chinese](https://redmoonsfather-lang.github.io/honest-body/studio.html#life) · [Download the offline HTML](https://github.com/redmoonsfather-lang/honest-body/releases/latest/download/honest-body.html) · [Download the release ZIP](https://github.com/redmoonsfather-lang/honest-body/releases/latest/download/honest-body.zip)

1. Open **日内回看** (Day view). Scrub through the morning meeting at 08:45 and the usability review at 15:10. Times without a recording show a gap. The same view includes sleep, activity and heart rate.
2. Select the 15:10 recording. Its three peaks lead to the missing back button, a design decision and a follow-up test.
3. Choose **阅读本段完整转写** (Full transcript), then **加入待办** (Add to tasks) next to a sentence. Confirm the task and use **回听依据** (Replay source) to return to the original quote.

[Phone view](docs/media/mobile-day.png) · [Desktop view](docs/media/desktop-day.png) · [Replay walkthrough](docs/media/peak-replay.gif)

## Use your own recordings

For personal files, open the full workspace locally. Choose **资料库 → 导入记录** (Library → Import), select your audio and set its start time and time zone. Add a transcript or device exports if you have them. The static workspace asks you to select local media again when reopened.

| Source | Supported input |
| --- | --- |
| Speech | Recording with an optional SRT or VTT transcript. Use FFmpeg with whisper.cpp for local transcription. |
| Heart rate and activity | Apple Health `export.xml`, compatible WHOOP exports and CSV files |
| Stress | A separate CSV of timestamped device readings. Select the original scale. |
| A day of recordings | A [day bundle](docs/整日导入.md), including an adapter for existing AllDayRec instances |

These are file imports. Alignment depends on the sampling interval and device clocks. The workspace preserves interval averages and keeps heart rate separate from stress scores. The demo uses a synthetic 4 Hz stress trace to show how playback works.

See the Chinese guides for [file formats and local transcription](docs/回听与导入.md) and [the local recording library](tools/local-library/README.md).

## Run locally

Extract the current repository ZIP and open `docs/index.html` for the bilingual replay or `docs/studio.html` for the full Chinese workspace. The earlier v0.1.1 release ZIP keeps the full workspace at `docs/index.html`.

To build a standalone copy of the full workspace, use Python 3.11 or newer. The tests use Node.js 22 or newer.

```sh
python build_offline.py review.html
node tests/engine.cjs
node --test tests/*.test.cjs
```

After changing the demo recordings, run `node tools/build_replay.cjs` with FFmpeg on your path to rebuild the public timeline, transcript links and waveforms.

## Hardware and credits

The optional [ESP32-S3-Korvo-2 tools](hardware/README.md) support a board with compatible firmware. Two [bench tests](hardware/板端实测.md) on December 6, 2026 used synthetic speech played from a computer. Wearable use and synchronized physiological capture remain unverified.

阿伦 proposed using changes in physical readings to find spoken moments and designed the mobile summary, peak and quote interaction. The implementation and tests were developed with AI assistance. See [sample provenance](assets/README.md) and [credits and licensing](SOURCES.md). A project-wide software license has yet to be selected.

[Share feedback](https://github.com/redmoonsfather-lang/honest-body/issues) on a quote you found useful or one the timeline missed.
