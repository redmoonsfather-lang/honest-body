# Honest Body · 诚实的身体

**[▶ Try the live demo](https://redmoonsfather-lang.github.io/honest-body/?lang=en)　·　[Download offline ZIP](https://github.com/redmoonsfather-lang/honest-body/releases/latest/download/honest-body.zip)　·　[中文演示](https://redmoonsfather-lang.github.io/honest-body/?lang=zh)　·　[中文说明](README.md)**

**Who promised a Friday retest?** Tap peak 3 or search for “Friday” to hear the sentence from the start at 33.43 seconds. No wearable, account or upload is required for this 46-second synthetic demo.

[![Hear the promise in context](docs/media/replay-preview.png)](https://redmoonsfather-lang.github.io/honest-body/?lang=en)

## Try your files

[Import in the Chinese workspace](https://redmoonsfather-lang.github.io/honest-body/studio.html#import) · [Synthetic sample ZIP](https://redmoonsfather-lang.github.io/honest-body/media/sample-kit.zip) · [Published releases](https://github.com/redmoonsfather-lang/honest-body/releases)

| Your data | What you can do |
| --- | --- |
| Audio | Listen or scrub. With SRT or VTT subtitles, search the conversation and confirm a task linked to its source. |
| Timestamped heart rate | Plot BPM and review intervals of sustained elevation. With captions, inspect a suggested sentence and its neighbors. |
| Independent stress scores | Replay audio near a reading. A declared measurement window can overlap multiple sentences. |

**Already have a recording?** Unzip the offline bundle, open `honest-body.html` and choose **Use my audio**. The companion `honest-body-check.html` is optional, for recording new audio alongside Bluetooth heart rate.

To import the example, unzip the sample kit, choose `meeting-en.mp3` and `meeting-en.srt` and set **December 5, 2026, 15:10:00 Shanghai time**. Try `heart.csv` or the independent `stress.csv`. The speech, captions and both signals are synthetic. Timing cannot identify a cause.

## Follow a quote back to the recording

[Open the Chinese day view](https://redmoonsfather-lang.github.io/honest-body/studio.html#life)

1. Open **日内回看** (Day view). Scrub through the morning meeting at 08:45 and the usability review at 15:10. Times without a recording show a gap. The same view includes sleep, activity and heart rate.
2. Select the 15:10 recording. Its three peaks lead to the missing back button, a design decision and a follow-up test.
3. Choose **阅读本段完整转写** (Full transcript), then **加入待办** (Add to tasks) next to a sentence. Confirm the task and use **回听依据** (Replay source) to return to the original quote.

[Phone view](docs/media/mobile-day.png) · [Desktop view](docs/media/desktop-day.png) · [Replay walkthrough](docs/media/peak-replay.gif)

## What the measurements mean

- Apple Health `export.xml` imports timestamped heart rate and workouts, up to 64 MiB. Sleep stages are not merged into a whole night. WHOOP workout averages provide activity context only. [WHOOP documents BLE heart rate broadcasts and the API limit](https://developer.whoop.com/docs/developing/support/). The app never derives stress scores from BPM.
- The default rule checks for at least 12 BPM above the prior ten-minute median for 120 seconds. Gaps over 45 seconds break continuity. Recorded workouts and walks are excluded. Wording can affect which overlapping line is suggested.
- Use `honest-body-check.html` in the local build for an optional 20-minute microphone and Bluetooth test. Connect a broadcasting device and explicitly start recording with consent. Sit quietly for ten minutes and speak normally for the rest. Two optional tones help check the recording clock. Sensor latency remains unknown.
- Download the recording, HR CSV and timing report before closing the portable check. In **导入 → 从真机自测导入** select these files together to fill the start time automatically. The workspace UI is Chinese. The static page asks for the original files again after a reload.

[Import guide](docs/回听与导入.md) · [Day bundles](docs/整日导入.md) · [Local recording library](tools/local-library/README.md)

## Run locally

Extract the current repository ZIP and open `docs/index.html` for the bilingual replay or `docs/studio.html` for the full Chinese workspace. The earlier v0.1.1 release ZIP keeps the full workspace at `docs/index.html`.

To build a standalone copy of the full workspace, use Python 3.11 or newer. The tests use Node.js 22 or newer.

```sh
python build_offline.py docs/studio.html
python tools/build_sample_kit.py
python tools/build_preview.py trial
node tests/engine.cjs
node --test tests/*.test.cjs
```

If you change the sample recordings or timeline logic, first run `node tools/build_replay.cjs` with FFmpeg on your path. Then run the commands above and keep both generated trial HTML files together.

## Hardware and credits

The optional [ESP32-S3-Korvo-2 tools](hardware/README.md) support a board with compatible firmware. Two [bench tests](hardware/板端实测.md) on December 6, 2026 used synthetic speech played from a computer. Wearable use and synchronized physiological capture remain unverified.

阿伦 proposed using changes in physical readings to find spoken moments and designed the mobile summary, peak and quote interaction. The implementation and tests were developed with AI assistance. See [sample provenance](assets/README.md) and [credits and licensing](SOURCES.md). A project-wide software license has yet to be selected.

[Share feedback](https://github.com/redmoonsfather-lang/honest-body/issues) about missing steps or confusing messages. Keep personal recordings, transcripts and health data out of public issues.
