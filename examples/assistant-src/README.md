# 日程助理示例源码

在本目录执行以下命令。构建只使用 Node.js 20 或更新版本的内置模块，可断网运行。

```sh
node build.cjs
```

默认写入上一级目录的 `assistant.html`。双击这个页面即可查看压力峰值、听同期语音、调整日程和补记。自定义输出位置可运行 `node build.cjs ./preview.html`。

## 从哪里修改

| 内容 | 文件 |
| --- | --- |
| 页面结构、样式 | `app/shell.html`、`app/interface.fragment.html`、`app/companion.css` |
| 日程、建议、记录、偏好与两条示例原文 | `app/companion.js` |
| 每分钟的模拟分数、高压力时段、同期内容匹配 | `app/stress-view.js` |
| 压力曲线、峰值交互和窄屏布局 | `app/stress-chart.js`、`app/stress-chart.css` |
| 示意图及两条中文合成语音 | `assets/orbit.png`、`assets/audio/` |

「录音导入」与「随身语音」是两条合成语音的来源标签。「穿戴记录」中的压力、睡眠和心率均为模拟读数。用普通浏览器打开页面时，新增日程、补记和选择记住的偏好保存在该浏览器本地。

几何插图由程序绘制。两段语音来自页面中的示例台词，经 Windows 本机语音合成录制。重做这三件素材时，在 Windows PowerShell 5.1 中运行 `./generate-assets.ps1`，需安装普通话系统语音和 FFmpeg。常规离线构建直接使用已生成的素材。

页面使用了 4 种 Lucide 图标，出现在 5 处。SVG 已从交付版的本地渲染结果提取。构建会把图标及其版权说明一起内嵌到页面。图标来自 `lucide-react@0.577.0`，随附的 [分发许可](assets/icons/LICENSE) 包含 Lucide 的 ISC 条款和 Feather 派生图标的 MIT 条款。[Lucide 项目](https://github.com/lucide-icons/lucide)

## 浏览器验收

测试需要已安装的桌面 Chrome 和锁定版本的 `playwright-core`。首次准备测试依赖时运行以下命令。已缓存依赖的环境也可使用 `npm ci --offline --ignore-scripts`。

```sh
npm ci --ignore-scripts
node build.cjs
npm test
```

默认启动系统安装的 Chrome。使用其他 Chromium 可执行文件时，把 `CHROME_PATH` 环境变量设为其路径。测试在临时浏览器上下文中打开本地页面，核对以下行为。

- 桌面与手机的导航、日程、证据和来源筛选，以及 320–1440px 宽度下的排版。
- 两段合成语音播放、记住修改后的时间偏好、刷新后的日程、冲突提示与撤回。
- 三个高压力时段、不同录音的跳转、空档提示，以及补记返回生活记录和对应时段。

只运行某一套测试时，可指定自定义生成的页面，例如 `node tests/stress.cjs ./preview.html`。
