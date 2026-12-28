# 诚实的身体 · Honest Body

**[▶ 在线体验](https://redmoonsfather-lang.github.io/honest-body/?lang=zh)　·　[▶ Try it in English](https://redmoonsfather-lang.github.io/honest-body/?lang=en)　·　[English README](README.en.md)**

点一下压力曲线，听听那一刻说了什么。把会议录音、转写和心率放在同一条时间线上，直接从句首回听。

Tap a stress peak to hear the whole sentence. Follow the recording, transcript and heart rate on one timeline. Try the 46-second sample in English or Chinese, with no sign-in or upload.

[![点击打开在线演示。第三个峰值落在研究员安排周五复测的原话中。](docs/media/replay-zh.png)](https://redmoonsfather-lang.github.io/honest-body/?lang=zh)

**试试第 3 个高点。** 录音到 37.25 秒时，曲线出现一个高点。点它，播放器会退到 33.43 秒，从「我来约周五复测」开始播放。点第 1 个高点听问题，点第 2 个听团队怎么决定。展开「完整转写」，可以逐句回听前后语境。

这个 46 秒的例子支持中英文界面、语音和转写。公开演示中的人物、语音、对话和读数均为合成样例，免注册、无需上传。高点只按时间匹配原话，无法说明压力变化的原因。

## 体验完整的一天

[打开日内回看（中文）](https://redmoonsfather-lang.github.io/honest-body/studio.html#life) · [下载单文件离线版](https://github.com/redmoonsfather-lang/honest-body/releases/latest/download/honest-body.html) · [下载完整发布包](https://github.com/redmoonsfather-lang/honest-body/releases/latest/download/honest-body.zip)

下载当前仓库 ZIP 后解压，用浏览器打开 `docs/index.html` 可体验双语回听，打开 `docs/studio.html` 可使用中文版完整工作台。已发布的 v0.1.1 压缩包仍以 `docs/index.html` 为工作台入口。

1. 打开**日内回看**。拖动压力曲线，08:45 有一场早会，15:10 对应「返回键试用复盘」。选到凌晨没有录音的时间，页面会标出空缺。再往下可以查看睡眠、活动、心率和早午晚摘句。
2. 打开 **15:10 的录音**。三个编号依次对应试用者找不到返回键、设计师决定固定按钮、研究员约周五复测。点第三个高点，会从「我来约周五复测」的句首开始播。压力和语音的时间重合，供你挑选值得回听的片段。
3. **把原话留作待办依据。** 在录音下方选「阅读本段完整转写」，找到研究员的原话，点「加入待办」并确认。之后点「回听依据」，仍然回到同一句。负责人和截止日可手动填写。

<details>
<summary>查看手机动图、录音回顾和桌面截图</summary>

<img src="docs/media/peak-replay.gif" alt="从日内回看打开录音，点两个高点回听原话" width="280"> <img src="docs/media/mobile-summary.png" alt="摘要、三个压力高点和对应的三句原话" width="280">

[手机日内回看](docs/media/mobile-day.png) · [桌面版截图](docs/media/desktop-day.png)

</details>

## 使用自己的记录

在完整工作台打开「资料库 → 导入记录」，选择本机音频并填写录音开始时间和时区。没有手表也可以检索和回听带字幕的录音。

| 已有数据 | 可以导入什么 |
| --- | --- |
| 录音转写 | SRT 或 VTT 字幕，也可在本机用 FFmpeg 与 whisper.cpp 生成 |
| 心率与活动 | Apple 健康（Apple Health）导出的 XML、兼容的 WHOOP 导出表或 CSV |
| 压力曲线 | 独立的设备压力 CSV，带时间戳、原始读数和对应量程 |

这里使用文件导入。时间对齐精度取决于原始采样间隔和设备时钟。只有整场平均心率时，工作台会保留统计区间。详细步骤见[回听与导入](docs/回听与导入.md)和[整日导入](docs/整日导入.md)。

## 仓库内容

| 位置 | 内容 |
| --- | --- |
| `docs/index.html`、`docs/media/` | 双语回听演示、两条合成音轨和实拍截图 |
| `docs/studio.html` | 可离线打开的中文版完整工作台 |
| 根目录与 `lib/` | 日内回看、录音回顾、全天转写、待办、心率选段、时间线及盲评 |
| `start_local.py`、`tools/` | 本机录音库、采集、转写和整日包转换 |
| `hardware/` | 已装兼容固件的 ESP32-S3-Korvo-2 双麦板的桌面采集与核验脚本 |
| `examples/`、`tests/` | 日程助理示例、其构建源码及回归测试 |

2026 年 12 月 6 日完成两次板端双麦录音、写入 microSD、USB 串口回读与校验。当天使用电脑扬声器播放合成语音作台架声源。板端固件另行准备，实际佩戴与生理数据同步仍待验证。[台架记录](hardware/板端实测.md) · [采集用法](hardware/README.md)

## 从源码构建

Python 3.11 或更新版可用标准库生成单文件演示。JavaScript 回归测试使用 Node.js 22 或更新版。

```sh
python build_offline.py review.html
node tests/engine.cjs
node --test tests/*.test.cjs
```

双语演示的时间点由同一份样例生成。更新样例音频后，安装 FFmpeg 并运行 `node tools/build_replay.cjs`，可重新生成压力曲线、对应句子和两条音轨的波形。

## 项目与署名

阿伦提出了从身体波动回听原话的使用场景，并确定手机上同屏呈现摘要、多个高点及对应原句的交互要求。项目使用自拟名称「诚实的身体」。界面、代码及测试由 AI 协助实现。演示台词为本项目编写，展示图片和动图来自本版演示的实际操作。

公开包使用的图标、合成语音工具、早期模块的开发来源及许可状态见[来源与许可说明](SOURCES.md)。欢迎在 Issues 留下试用反馈，尤其是哪个高点值得回听、哪句话被漏过了。
