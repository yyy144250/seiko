# seiko

面向 macOS 的日语 MV 注音字幕制作工具。只提供本地视频也应能开始制作；歌词查找与音频听写属于处理链路；产品不依赖画面字幕。也支持已有歌词或时间轴字幕，输出保留原视频画面、使用伴奏音轨、附带日语振假名的 MP4。

产品名为 **seiko**（原工作名 Kana Studio）。当前开发目录和内部包标识保留，兼容现有歌词、模型与加密设置；窗口和界面已使用新名称。

最新修复：「待校对」现在有可执行入口，支持逐句时间/读音编辑、视频与音轨预览、独立校对保存和 MP4 导出。已有生成结果可直接继续，不必重跑分离/对齐。见[校对与导出方案及验证边界](docs/specs/review.md)。

字幕默认在演唱前 0.3 秒出现，结束时间不变；校对/导出页可调整「字幕提前出现」。保留对齐原始时间，紧邻句自动减少提前量，修改此设置无需重跑模型。详见[显示提前规则](docs/adr/008-subtitle-lead-in.md)。

## 当前状态

2026-11-05：已完成架构文档、**S0 部分验证**及 **Electron 桌面开发预览**，源码已接入素材导入、歌词准备、生成、校对和导出。第一轮引擎验证包含上方/括号注音、MP4 导出、合成媒体同步、本地词典与独立 arm64 引擎打包；第二轮完成分离和 OCR 样片，但画面歌词已明确移出产品方案，不计入通用歌词获取验收。

已新增纯音频 MLX Whisper 听写脚本，并独立运行原音与分离人声：能生成草稿，但存在错词、漏句和疑似幻觉，**未通过歌曲识别质量验收**。没有使用画面、OCR 或旧歌词作为模型输入，详见[纯音频实测](docs/engineering/validation/audio-only-2026-11-05.md)。

客户端源码现已包含手动粘贴/编辑、TXT 导入导出、草稿保存、独立模型设置，以及文本模型和视频音频识别候选入口。开发进程确认加载页面；初轮界面验证的权限限制见[桌面开发预览记录](docs/engineering/validation/desktop-2026-11-05.md)。后续已观察到真实逐句校对控件，但播放器出现黑画面，完整播放、交互保存重开、系统密钥存储与桌面全曲导出仍待验收，见[校对与导出验证边界](docs/specs/review.md)。

最新实现：独立素材检测与生成页已接入。选择/检测 MV 后显示时长、分辨率和音轨；保存歌词后可实际生成平假名，选择分离伴奏或保留原声，并尝试本地演唱时间对齐。显示阶段状态、部分失败和逐行候选，结果保留在独立目录。真实 MV 已跑通注音与分离，对齐有 5 行无效，未生成新成片。见[生成方案](docs/specs/generation.md)和[实测记录](docs/engineering/validation/seiko-generation-2026-11-05.md)。

已实现 UtaTen 搜索/详情解析原型与歌曲对齐实验，但歌曲来源未找到，独立全曲对齐未达标，**通用自动歌词路由、字幕删句/拆句/合句和独立项目管理尚未完成**。见[来源与对齐实验](docs/engineering/validation/lyrics-alignment-2026-11-05.md)。逐句编辑和导出界面已接入，自制短视频导出已通过，真实歌曲的桌面完整闭环仍待验证。S0 尚未整体通过；独立引擎打包仍需更新以包含新增推理链路。

第一阶段面向 Apple Silicon Mac；建议以 macOS 14 为验证基线。最低系统版本、具体模型与性能预算在技术验证阶段确定。Intel Mac 为后续独立评估项。

## 从哪里开始

- [文档导航与阅读顺序](docs/README.md)
- [产品范围与验收标准](docs/product.md)
- [总体架构](docs/architecture/system.md)
- [实施路线与待验证问题](docs/engineering/roadmap.md)
- [文档更新与维护规则](docs/engineering/maintenance.md)
- [S0 实测结果和限制](docs/engineering/validation/s0-2026-11-04.md)

## 第一版的核心闭环

导入 MV → 准备歌词（粘贴/文件、来源查询、模型辅助或音频听写）→ 生成（注音、分离音轨、按演唱对齐）→ 逐句校对与预览 → 导出视频。

已经有伴奏或字幕时可跳过对应计算。自动生成的歌词、读音和时间轴保留来源信息，允许局部修改，不覆盖人工确认的结果。

## 目录

`apps/desktop/` 为 Electron + React 开发界面与模型适配器，`engine/kana_engine/` 为 Python 技术验证模块，`scripts/` 为媒体、模型、打包与审计工具，`tests/` 为引擎测试，`resources/fonts/` 为固定日文字体与许可，`docs/` 为方案和验证记录。完整架构边界仍见[总体架构](docs/architecture/system.md)。

## 开发运行

启动 macOS 桌面开发预览（Node.js 22.12+，在项目根目录执行）：

```sh
cd apps/desktop
npm ci
npm start
```

歌词草稿和模型设置保存在项目内 `.local/desktop/`，与正式项目 JSON 分离；可通过 `KANA_DESKTOP_DATA` 指定独立测试目录。素材检测需要 Python 环境与 FFmpeg；生成需要词典以及所选本地模型。旧工作区可先在素材/生成页点击「检测素材」，然后保存歌词、选择处理项、点击「开始生成」；已有匹配的生成结果可直接进入逐句校对并保存、导出。设置页支持兼容 Chat Completions / Audio Transcriptions 的用户服务，API Key 经系统密钥保护加密，尚未进行真实云服务联调。详见[模型设置方案](docs/specs/model-settings.md)。

`npm run dev` 仅提供浏览器界面预览，没有桌面保存、模型调用或密钥存储。当前没有可独立安装的完整 DMG。

使用 Python 3.12，在项目独立环境安装锁定依赖（当前源码开发需要已安装且含 libass 的 FFmpeg/FFprobe）：

```sh
python3.12 -m venv .venv
.venv/bin/python -m pip install -r requirements-dev.lock
.venv/bin/kana-engine doctor
.venv/bin/kana-engine readings '今日は静かな朝です'
.venv/bin/python -m pytest -q
.venv/bin/python docs/contracts/validate.py
```

可以通过 `KANA_FFMPEG`、`KANA_FFPROBE`、`KANA_LIBASS` 显式指定开发用二进制。生产包的资源解析优先使用包内文件。

真实歌曲分离验证使用独立的可选依赖；完整测试环境锁定在 `requirements-separation.lock`（macOS arm64 / Python 3.12），基础渲染环境无需安装 PyTorch：

```sh
.venv/bin/python -m pip install -r requirements-separation.lock
```

仅按声明安装可用 `pip install -e '.[readings,separation]'`，但这不会锁住全部间接依赖。分离权重首次运行会下载，视频与音频不上传。历史 OCR 实验使用 macOS Vision 和 Swift；它们不再是产品主线依赖。

纯音频听写验证环境使用 `requirements-audio.lock`（包含分离、MLX 及基础开发依赖）：

```sh
.venv/bin/python -m pip install -r requirements-audio.lock
.venv/bin/python scripts/transcribe_local.py /path/to/audio.wav outputs/asr-new --download-model
```

首次需下载约 1.5 GiB 权重；之后省略 `--download-model` 使用本地缓存。输出原始 JSON、候选、TXT/SRT 和实测清单，全部为未校对草稿；本脚本不自动修正、对齐或导出视频。当前 MLX 需要能够访问 Metal GPU 的 Apple Silicon 本地环境。

## 生成真实样片

```sh
.venv/bin/python scripts/validate_s0.py --output outputs/my-s0-run
.venv/bin/python scripts/check_render_parity.py outputs/my-s0-run/cfr-original.ass outputs/my-s0-run/cfr-original.layout.json
```

输出目录必须尚不存在。脚本生成测试媒体、项目 JSON、上方/括号 MP4、ASS、布局 JSON、截图与报告。输入是自制句子和同步脉冲，不代表真实歌曲的人声分离效果。

第二轮 OCR 仅为历史样片实验，已移出产品方案。复现该实验见[历史样片步骤](docs/engineering/validation/s0-2026-11-05.md)。通用的只有视频流程与各条回退路径见[自动歌词获取方案](docs/specs/automatic-lyrics.md)。

可直接处理符合当前项目 Schema 的已配好字幕项目：

```sh
.venv/bin/kana-engine export outputs/my-s0-run/cfr-original.project.json outputs/new-export.mp4
```

## 本地独立引擎打包

```sh
.venv/bin/python scripts/build_engine.py
.venv/bin/python scripts/audit_bundle.py dist/kana-engine
env PATH=/usr/bin:/bin dist/kana-engine/kana-engine doctor
```

这是本地开发用的 ad-hoc 签名命令行引擎，未完成公开分发的许可清单、Developer ID 签名与公证，也不是完整 `.app`。
