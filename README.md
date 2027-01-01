# 诚实的身体 · Honest Body

**[▶ 在线体验](https://redmoonsfather-lang.github.io/honest-body/?lang=zh)　·　[下载离线包](https://github.com/redmoonsfather-lang/honest-body/releases/latest/download/honest-body.zip)　·　[▶ Try it in English](https://redmoonsfather-lang.github.io/honest-body/?lang=en)　·　[English README](README.en.md)**

**谁答应了周五复测？** 点第 3 个高点，从第 33.43 秒听到那句承诺。没有手表也可以搜「周五」，听前后文，把原话留作待办依据。

**Who promised a Friday retest?** Tap peak 3 or search for Friday. Try the 46-second synthetic recording in English or Chinese. No account or upload required.

[![点击回听第 3 个高点对应的承诺](docs/media/replay-zh.png)](https://redmoonsfather-lang.github.io/honest-body/?lang=zh)

## 用自己的录音试一次

[打开中文工作台](https://redmoonsfather-lang.github.io/honest-body/studio.html#import) · [下载合成导入样例](https://redmoonsfather-lang.github.io/honest-body/media/sample-kit.zip) · [导入与对时说明](docs/回听与导入.md)

| 你手里的文件 | 能做什么 |
| --- | --- |
| 只有录音 | 选择文件就可试听。加 SRT 或 VTT 后能搜索原话、回听上下文、确认待办。 |
| 另有逐点心率 | 画出 BPM 曲线。数据足够连续时找出上扬时段，有字幕就从重叠的原话中选句。 |
| 另有独立压力 CSV | 按读数定位。明确为区间的值会列出同期多句话。没有字幕可直接回听附近录音。 |

**已有录音就能用。** 解压离线包，双击 `honest-body.html`，点「用自己的录音」。只有想新录一段并同步接收蓝牙心率时，才需要打开 `honest-body-check.html`。使用源码的读者可直接打开 `docs/index.html` 或 `docs/studio.html`。

首次导入可选样例包中的 `meeting-zh.mp3` 和 `meeting-zh.srt`，开始时间填 **2026-12-05 15:10:00（上海）**。加 `heart.csv` 试心率时段，加 `stress.csv` 试压力高点，两份文件独立合成。

**心率和压力分开读。** 可以从 Apple 健康 `export.xml` 导入有时间戳的心率和运动记录，或使用标准蓝牙心率广播采集的 CSV。兼容 WHOOP 导出中的活动均值仅作区间背景。[WHOOP 的接口说明](https://developer.whoop.com/docs/developing/support/)区分了蓝牙广播和 API 能取得的数据。这里不把心率转换成压力分数，也不根据读数推断情绪或因果。

## 从一句原话到待办

[日内回看](https://redmoonsfather-lang.github.io/honest-body/studio.html#life) · [已发布的历史版本](https://github.com/redmoonsfather-lang/honest-body/releases)

1. 打开**日内回看**。拖动压力曲线，08:45 有一场早会，15:10 对应「返回键试用复盘」。选到凌晨没有录音的时间，页面会标出空缺。再往下可以查看睡眠、活动、心率和早午晚摘句。
2. 打开 **15:10 的录音**。三个编号依次对应试用者找不到返回键、设计师决定固定按钮、研究员约周五复测。点第三个高点，会从「我来约周五复测」的句首开始播。压力和语音的时间重合，供你挑选值得回听的片段。
3. **把原话留作待办依据。** 在录音下方选「阅读本段完整转写」，找到研究员的原话，点「加入待办」并确认。之后点「回听依据」，仍然回到同一句。负责人和截止日可手动填写。

<details>
<summary>查看手机动图、录音回顾和桌面截图</summary>

<img src="docs/media/peak-replay.gif" alt="从日内回看打开录音，点两个高点回听原话" width="280"> <img src="docs/media/mobile-summary.png" alt="摘要、三个压力高点和对应的三句原话" width="280">

[手机日内回看](docs/media/mobile-day.png) · [桌面版截图](docs/media/desktop-day.png)

</details>

## 设备自测与限制

1. 使用已有设备即可。开启 WHOOP 的心率广播或其他标准 BLE 心率设备。用电脑浏览器打开本地试用包里的 `honest-body-check.html`，手动连接后开始录音。在场者应同意录音。
2. 前 10 分钟静坐，后 10 分钟正常说话。可在第 1 分钟内和第 19 分钟后各点一次对时音。结束后点击核对，保存原声、心率 CSV 和检查报告 JSON。便携版关闭后不会保留未下载的音频。
3. 打开工作台，在「导入 → 从真机自测导入」一起选择这些文件。上海时间由报告自动填写，可加字幕。只凭蓝牙通知时间和麦克风录音不能测出手环内部延迟。

默认心率规则将上扬起点与此前 10 分钟的中位数比较，要求至少升高 12 BPM 并持续 120 秒。超过 45 秒的采样缺口会断开。只排除有记录的运动与步行。候选还受提问和承诺等文字线索影响。未达到条件仍可按时间回听。

Apple 健康 XML 当前上限 64 MiB，睡眠分期不会自动拼成整夜区间。本机转写另需 FFmpeg 和 whisper.cpp 模型。[整日导入](docs/整日导入.md) · [长期录音库](tools/local-library/README.md)

## 仓库内容

| 位置 | 内容 |
| --- | --- |
| `docs/index.html`、`docs/media/` | 双语回听演示、两条合成音轨和界面截图 |
| `docs/studio.html` | 可离线打开的中文版完整工作台 |
| 根目录与 `lib/` | 日内回看、录音回顾、全天转写、待办、心率选段、时间线及盲评 |
| `start_local.py`、`tools/` | 本机录音库、采集、转写和整日包转换 |
| `hardware/` | 已装兼容固件的 ESP32-S3-Korvo-2 双麦板的桌面采集与核验脚本 |
| `examples/`、`tests/` | 日程助理示例、其构建源码及回归测试 |

2026 年 12 月 6 日完成两次板端双麦录音、写入 microSD、USB 串口回读与校验。当天使用电脑扬声器播放合成语音作台架声源。板端固件另行准备，实际佩戴与生理数据同步仍待验证。[台架记录](hardware/板端实测.md) · [采集用法](hardware/README.md)

## 从源码构建

Python 3.11 或更新版可用标准库生成单文件演示。JavaScript 回归测试使用 Node.js 22 或更新版。

```sh
python build_offline.py docs/studio.html
python tools/build_sample_kit.py
python tools/build_preview.py trial
node tests/engine.cjs
node --test tests/*.test.cjs
```

双语演示的时间点由同一份样例生成。如修改演示录音或生成规则，先安装 FFmpeg 并运行 `node tools/build_replay.cjs`，再执行上面的构建命令。`trial` 中的两个 HTML 放在同一目录即可使用。

## 项目与署名

阿伦提出了从身体波动回听原话的使用场景，并确定手机上同屏呈现摘要、多个高点及对应原句的交互要求。项目使用自拟名称「诚实的身体」。界面、代码及测试由 AI 协助实现。演示台词为本项目编写，展示图片和动图来自本版演示的实际操作。

公开包使用的图标、合成语音工具、早期模块的开发来源及许可状态见[来源与许可说明](SOURCES.md)。项目整体授权待定。欢迎反馈设备类型、卡住的步骤和错误提示。请勿在公开 Issue 上传私人录音、转写、健康表或带身份信息的截图。
