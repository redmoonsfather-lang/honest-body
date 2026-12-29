# 合成演示原声

全天回顾另有两条 2026 年 12 月 5 日的虚构对话。早会与收工前的录音各有三个原句，角色名和台词见 `lib/sample-day.js`。原声 `day-morning.mp3`、`day-evening.mp3` 由本机 Microsoft Huihui Desktop 根据相同台词合成。两位虚构角色使用同一合成音色和不同语速。字幕起止按每句原始 WAV 的帧数计算，随后整场编码为 MP3。两场记录均没有身体传感器数据。

十五条中文演示文案在 `lib/sample.js` 中。音频用本机 Microsoft Huihui Desktop 朗读，FFmpeg 统一为单声道 MP3，每条 12 秒，末尾补静音，以便盲评时采用相同时长。都是为本次界面编写的试讲台词。未使用个人录音或第三方讲话。

心率、时刻、走动和睡眠区间为确定性合成演示值。每个语音片段有独立音频；片段之间的时刻用于演示寻址，无连续会议录音。

压力示例另由独立函数生成，没有使用心率值。在四个短窗每 0.25 秒生成一个 0–3 分演示样点，三个模拟高点落在 s04 试讲话音区间内；最后一窗处于无音频时段。该密度用于展示在同一段原声中逐点定位，不能说明腕上设备可提供这种时间分辨率。语音文件及其原始时间点均予保留。

## 返回键试用复盘

`briefing.wav` 是 46.26 秒的连续演示音频。为这场演示编写的七段台词由本机 Microsoft Huihui、Microsoft Kangkang 两个中文语音轮流朗读，经裁去片头片尾的多余静音、保留自然停顿后接成一份 16 kHz、单声道、16 位 PCM 文件。各段的实际 WAV 边界保存在 `lib/briefing.js`。演示压力由独立的 0–3 分序列生成，0.25 秒采样间隔服务于交互演示。

局部高点位于音频第 11.00、23.50、37.25 秒，落在三句不同的话音中。评分依次为 2.22、2.95、2.57 分，按 2.10 分阈值计算，三段持续时间分别为 0.25、7.00、1.75 秒。三句分别说明试用反馈、界面决定和复测安排。其余四段提供完整语境。三条简述与本场概览随演示台词编写，在界面中与真实导入转写的自动摘录区分。

`record-cover.webp` 是为本项目生成的装饰封面。封面用于播放器背景。播放器里的波形来自公开演示的 `briefing.wav`，按连续时间分箱计算 PCM 样本的均方根振幅（RMS）。压力读数另见压力曲线。

## 通勤、散步与全天身体记录

`day-commute.mp3` 和 `day-walk.mp3` 是通勤和散步时的两段虚构口述，台词及时标取自 `lib/sample-day.js`。使用本机 Microsoft Huihui Desktop 朗读，每句按 16 kHz、16 位 PCM 音频的真实语音边界剪裁，再拼接并由 FFmpeg 编码为 48 kb/s MP3。

`lib/life-sample.js` 从虚构的一日作息生成带固定随机种子的压力、心率、步数数据。公开版的波峰、低谷与读数可由程序复算。录音页的声波来自对应音轨，压力来自独立的合成压力序列。两者沿同一时钟对齐。
## 双语在线回听 / Bilingual replay

中文版沿用 briefing.wav 的七段台词。英文版为同一虚构场景重新编写英文对白，使用 OpenAI Sound 的两种合成声音分角色生成，在本机按原有时间窗剪辑、调整电平并合成。两个版本均为 46.26 秒。网页播放 24 kHz 单声道 MP3。波形分别从各自的音轨计算，压力样例来自同一份独立合成序列。

The Chinese track uses the original synthetic meeting. The English adaptation uses two synthetic voices generated with OpenAI Sound, edited and level-matched to the same seven time windows. Each waveform is measured from its own final audio. Both versions share the synthetic stress trace from lib/briefing.js. No personal recording, transcript or wearable export is included.

## 三种回听方式的练习文件

`lib/review.js` 生成 20 分钟的模拟心率，每 5 秒一个 BPM 读数。录音从第 11 分钟开始，前后读数供计算基线与持续时间。`tools/build_replay.cjs` 用工作台的同一套规则算出心率时段与候选句。`tools/build_sample_kit.py` 只读取双语演示数据和两份成品 MP3，生成字幕、独立压力和心率 CSV。时间窗口练习额外使用一个独立的 30 秒合成值。处理过程不需要任何用户导出。
