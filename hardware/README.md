# ESP32-S3-Korvo-2 双麦实录

用这两个本机工具可以检查从板上双声道录音、写入 microSD、通过 USB 串口读回，到电脑复算 CRC32 的全过程。可选的扬声器回放可帮助检查板上麦克风是否真的录到了预期内容。

## 准备

接上装有兼容录音固件和 microSD 的 Korvo-2，通过板的 USB-UART 口连接电脑。板端须支持 `KORVO PROBE`、`KORVO RECORD` 和 `KORVO EXPORT`。标准 ESP-IDF 日志固件不会自动支持这套协议。打开资料文件夹之前需已安装 Python 3、pySerial 3.5；声学比较另需 NumPy。若使用 uv，下列命令会在独立 Python 环境中运行。

```powershell
uv run --no-project --with pyserial python -m serial.tools.list_ports -v
```

从列表中确认当下实际连接的 CP210x USB-UART，USB VID/PID 为 `10C4:EA60`。以下命令在项目根目录运行，将 `COM7` 换成刚确认的端口，将输出目录选在本地私有位置。每次需使用新的目录名。

```powershell
uv run --no-project --with pyserial python hardware/korvo_capture.py --port COM7 --output-dir ../my-private-clips/run-01
```

工具先向端口发探测命令，只有收到固件返回的 `KPROBE SD OK` 才开始。录制约 10 秒，电脑通过 115200、8N1 串口等待 SD 读回，传输通常需要两分钟左右。固件在卡上分配新文件；固件源码中的新文件策略应与实际安装版本相符。工具使用默认 8 数据位、无校验、1 停止位，关闭硬件流控及 DTR/RTS。

## 用已知声音做第二次试验

准备两段不同、短于 9 秒的测试 WAV，打开本机扬声器，在板旁播放。经扬声器重录的音频会包含周围的声音。下列播放选项使用 Windows 默认音频输出。

```powershell
uv run --no-project --with pyserial python hardware/korvo_capture.py --port COM7 --output-dir ../my-private-clips/run-02 --play-wav ../my-private-clips/sentence-A.wav
```

每个目录内的 `recording.wav` 是 SD 回读原件，`protocol.log` 保存发送的命令和板端应答，`receipt.json` 保存起始时刻、文件名、两端校验一致的 CRC32、SHA-256、分块数与两路幅度。对录音时间的绝对定位采用电脑收到 `KSTART SD` 的 UTC 时刻。光学心率、USB 延迟和两路实际麦克风的位置需另行测定。

用同一组参考声音检查匹配结果。比较工具接受 16 kHz、16 位 PCM WAV。参考声音应分别给出实际播放的语句和另一句不同的语句；如带定位音，建议使用对应的纯语音参考副本。

```powershell
uv run --no-project --with numpy python hardware/compare_reference.py --recording ../my-private-clips/run-02/recording.wav --reference ../my-private-clips/sentence-A.wav --alternative ../my-private-clips/sentence-B.wav --json ../my-private-clips/run-02/acoustics.json
```

两个声道分别输出最佳对齐秒数及 16 个频带的平均时间相关系数。结合实际句和对照句的分数差、听感及原始应答解释。它衡量声学相似程度；说话人、逐字转写、真实佩戴和心率关联需要各自的证据。
