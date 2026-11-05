# ADR-001：Electron 界面与本地处理进程

日期：2026-11-04 · 状态：已采纳（设计），待打包验证。

## 背景

产品需要 macOS 文件访问、视频预览、歌词编辑、长时间推理与视频编码。主要音频模型生态在 Python，界面需要快速迭代。

## 选项

- Electron + React + Python：复用 Web UI 和模型生态，体积较大，需管理多进程与原生依赖。
- Tauri + Web UI + Python：壳较轻，但仍需 Python/模型包，系统 WebView 的媒体与排版差异要额外验证。
- SwiftUI + 原生媒体/模型：系统整合好，模型适配与跨语言 UI 开发成本较高。

## 决定

采用 Electron + React + TypeScript，Main 调度短生命周期 Python Worker 与 FFmpeg。跨语言通过版本化 JSONL，Renderer 无直接系统访问。

不引入本地 HTTP 后端作为默认 RPC；文件预览使用受控媒体协议。若播放器协议兼容性不达标，再针对媒体流适配单独决策，不因此开放任意本地路径。

## 代价与验证

需要签名 Python 和全部 dylib，控制基础包体积、启动时间、统一内存和子进程退出。S0 必须完成干净 Mac 最小打包验证。

若模型打包不可稳定交付或 Electron 预览无法满足要求，在形成大量 UI 依赖前重新评估。性能不达标先定位具体阶段，不因为模型耗时就直接换 UI 框架。

关联：[总体架构](../architecture/system.md)、[发行方案](../engineering/release.md)。
