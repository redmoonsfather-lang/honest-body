# PineTime 腕表与语音对时

## 选用的参考硬件

本机工具从兼容的蓝牙腕表接收 BPM。PineTime 由 HRS3300 采集光学信号，nRF52832 运行 InfiniTime。核对版本为 InfiniTime 1.16.1（`e172b9b`）。[PINE64 硬件资料](https://pine64.org/documentation/PineTime/Hardware/) · [HRS3300 驱动](https://github.com/InfiniTimeOrg/InfiniTime/blob/1.16.1/src/drivers/Hrs3300.cpp)

表端公布 Heart Rate Service（`0x180D`）。电脑订阅 Heart Rate Measurement（`0x2A37`）后，此版本在 BPM 改变时发送标志 0 与一个 8 位 BPM。测量由手表上的 Heart Rate 应用启动。相同 BPM 可能持续一段时间而没有新通知。电脑端按标准兼容 8/16 位 BPM，校验可选字段长度，跳过无接触、零值和截断包。[广告实现](https://github.com/InfiniTimeOrg/InfiniTime/blob/1.16.1/src/components/ble/NimbleController.cpp) · [HRS 通知](https://github.com/InfiniTimeOrg/InfiniTime/blob/1.16.1/src/components/ble/HeartRateService.cpp) · [变化检测](https://github.com/InfiniTimeOrg/InfiniTime/blob/1.16.1/src/components/heartrate/HeartRateController.cpp) · [测量界面](https://github.com/InfiniTimeOrg/InfiniTime/blob/1.16.1/src/displayapp/screens/HeartRate.cpp)

InfiniTime 固件标明 GPL-3.0-or-later，依赖各有许可。本实现只使用标准 GATT 接口，独立编写主机解码器。PINE64 的原理图作为硬件资料引用，本次交付仅含主机代码和合成夹具。[上游许可说明](https://github.com/InfiniTimeOrg/InfiniTime/blob/1.16.1/README.md#licenses) · [Bluetooth SIG HRS 1.0 §3.1、§3.4](https://www.bluetooth.com/wp-content/uploads/Files/Specification/HTML/HRS_v1.0/out/en/index-en.html)

## 时间怎么读

麦克风启动时，浏览器登记电脑 UTC 与单调时钟；每次回调将单调时差加到 UTC 锚点。CSV 的 `time_source=ble_notification_receipt` 表示电脑收到通知的时刻。与某句的匹配范围为含开头、不含结尾。图上仅绘制有时间的点，断链期间留空。PineTime 用一段光学样本估计 BPM，HRS 包没有绝对采样时刻，麦克风启动、光学估计和传输延迟都影响对应精度。[估计窗口](https://github.com/InfiniTimeOrg/InfiniTime/blob/1.16.1/src/components/heartrate/Ppg.h)

## 实板验收

1. 记录手表固件版本和浏览器版本。佩戴 PineTime，断开占用连接的手机伴侣，在表上打开 Heart Rate 并点 Start。等待出现稳定的非零读数。
2. 在电脑运行 `python server.py`。同一台电脑打开“实时采集”，选“电脑麦克风”，点“连接心率设备”，在选择器中选 InfiniTime。观察实际收到的 BPM 和样本计数。
3. 取得同意后开始录音，清楚读出“我负责整理反馈”，再读一段普通句子。在录音开头与结尾各说一次可辨识的时刻标记，并用独立计时记录标记时间。结束后下载原声、CSV 和时间信息，比较两个标记的播放偏移与记录的时差，登记偏差及漂移。此方法检查音频对时；腕表估计延迟需另行对照测量。
4. 再录一次，中途断开手表，继续说话，然后重新连接。核对原声连续、断链区间无通知、重新订阅后仅新增实际收到的点。为该录音导入字幕或本地转写，点候选原句，检查播放位置。按 CSV 的接收时刻减录音开始时刻，逐点与字幕的起止秒数核对。

**目前已验证**。软件夹具覆盖 HRS 载荷、接收时钟、导入和按句回放。浏览器验证使用模拟蓝牙通知与虚拟麦克风。

**仍需实测**。表上启动与 Windows 配对、真实通知间隔、佩戴接触、重连、长录音漂移及端到端延迟。Korvo-2 是可选的 USB 串口双麦台架，需已装配套录音固件，使用电脑收到 KSTART 的时刻作音频锚点。本工具的实板录制与端到端对时仍待在设备上核验，项目硬件说明见[串口采集工具](../../hardware/README.md)。

## 自制腕带的硬件参考

HealthyPi Move 将主控和腕侧光学传感器分成两块可编辑的 KiCad 板。自制无屏样机时，可参考这个布局给贴肤光学窗口留位置，先在台架验证 PPG 与录音同时工作，再测佩戴接触和续航。上游列出的硬件许可是 CERN-OHL-P v2。本版使用现成腕表的蓝牙心率接口，自制板仍待设计和实测。[主板与传感器板](https://github.com/Protocentral/healthypi-move-hw/tree/1864017a040fb10afd193c221fbaeccfdec975e9/pcbs) · [分项许可证](https://github.com/Protocentral/healthypi-move-hw/blob/1864017a040fb10afd193c221fbaeccfdec975e9/README.md)
