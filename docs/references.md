# 资料来源与验证边界

调研日期：2026-11-04。以下为本轮查阅的上游资料；文档描述不代替在本项目、具体版本与 Mac 上的实测。

## 现成产品与流程参考

- [Karaoke Generator](https://github.com/nomadkaraoke/karaoke-gen)：文档提供分离、歌词转录/校正、人工校对和视频输出；未在本项目验证日语 Ruby 和保留 MV 全流程。
- [Ultimate Vocal Remover](https://github.com/Anjok07/ultimatevocalremovergui)：有 macOS 安装包和人声分离模型说明；音质与硬件兼容仍需样本测试。
- [Aegisub Furigana karaoke](https://aegisub.org/docs/latest/furigana_karaoke/)：明确说明支持的字幕格式没有原生 Ruby，使用脚本计算定位。
- [Aegisub karaskel.lua](https://aegisub.org/docs/latest/automation/lua/modules/karaskel.lua/)：正文、音节和振假名度量与布局算法参考。

## 本地引擎

- [python-audio-separator](https://github.com/nomadkaraoke/python-audio-separator)：分离 API/CLI、模型架构和 Apple Silicon 设备路径参考。具体版本与权重待锁定。
- [stable-ts](https://github.com/jianfch/stable-ts)：已知文本 `align` 和时间戳处理；通过 Context7 查询了 `align` 的输入、语言、分组和失败阈值语义。未验证日语歌曲精度。
- [WhisperX](https://github.com/m-bain/whisperX)：语言特定的对齐模型、CPU 路径与时间对齐流程参考。
- [faster-whisper](https://github.com/SYSTRAN/faster-whisper)：CPU/CUDA 运行与依赖说明；不能据此宣称 Mac MPS 加速。
- [whisper.cpp](https://github.com/ggml-org/whisper.cpp)：Apple Silicon 的 Metal/CoreML 等能力与 ASR 入口参考；未据此推断已知歌词强制对齐。
- [fugashi](https://github.com/polm/fugashi)：日语形态分析、UniDic 字典接入；字典字段语义与 arm64 构建需具体验证。

## 桌面安全与交付

- [Electron context isolation](https://www.electronjs.org/docs/latest/tutorial/context-isolation)：受控 contextBridge，不暴露任意 IPC。
- [Electron security](https://www.electronjs.org/docs/latest/tutorial/security)：沙箱、调用方验证和外部内容边界。
- [Electron protocol](https://www.electronjs.org/docs/latest/api/protocol)：受控媒体资源协议参考；Range 与 codec 行为需本项目验证。
- [Electron code signing](https://www.electronjs.org/docs/latest/tutorial/code-signing)：macOS 签名、公证与凭据环境要求。
- [FFmpeg legal](https://ffmpeg.org/legal.html)：发行前需要核对的官方入口；本轮访问失败，未将其内容作为已完成的许可审核。实际构建选项和各依赖许可仍是待办。

## UtaTen

- [用户提供的搜索页](https://utaten.com/search?layout_search_text=%E3%81%9A%E3%81%A3%E3%81%A8%E3%81%9A%E3%81%A3%E3%81%A8%E3%81%9A%E3%81%A3%E3%81%A8&layout_search_type=title)：本轮返回空白，不能用来证明搜索接口已可接入。
- [站点首页](https://utaten.com/)与[读取到注音的详情页](https://utaten.com/lyric/sa16080308/)：确认页面存在歌词与振假名。本地文档不复制整首歌词，不表示该曲就是用户拟处理的歌曲。

## 待补证据

没有实际 MV、人工参考时间、模型基准、字体渲染对照、独立打包和签名结果。上述工作列入 S0/S4，在完成后通过报告链接补充证据，并更新相关文档状态。
