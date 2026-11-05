# 纯音频歌词获取验证

日期：2026-11-05 · 结论：本地听写可执行，歌曲识别质量未达标；未进行声学强制对齐。

本记录描述最初两次 turbo 实验。之后已进行 large-v3 和声学对齐，见[后续实验](lyrics-alignment-2026-11-05.md)；桌面歌词界面进展见[开发预览验证](desktop-2026-11-05.md)。下面的“尚未完成”按本实验当时状态保留。

## 验证目的与输入隔离

按用户纠正，产品默认面对没有画面歌词的 MV，移除 OCR 产品路径。本次继续使用已有 MV，但只将之前解出的原音 WAV 与分离人声 WAV 作为两个独立推理输入，无需用户另找素材。

`scripts/transcribe_local.py` 只解码音轨，将 16 kHz 单声道 PCM 数组交给 Whisper；没有视频帧读取、OCR 文件读取、旧歌词/时间轴导入或歌曲正文提示。`initial_prompt=null`，关闭前一窗口文本提示。推理结果落盘后未进行正文或时间修正，也未混合两次输出。

旧样片及歌词仅作为事后人工式诊断参考；它们没有进入推理，也不能代替声学时间真值。没有计算歌词准确率或时间 MAE/P95。

## 环境、版本与结果

同一 Apple M4 Pro / 64 GiB，macOS arm64 环境。`mlx-whisper 0.4.3`，`mlx 0.32.4`，设备 `Device(gpu, 0)`；开发依赖锁定于 `requirements-audio.lock`。

模型为 `mlx-community/whisper-large-v3-turbo`，revision `a4aaeec0636e6fef84abdcbe3544cb2bf7e9f6fb`。权重 SHA-256：`951ed3fc1203e6a62467abb2144a96ce7eafca8fa77e3704fdb8635ff3e7f8a6`。首次下载与校验约 229.84 秒，模型约 1.5 GiB。模型仓库下载使用联网，音频推理本地完成。

两个输入经重采样均为 3,703,038 帧单声道 PCM，231.439875 秒：

- 分离人声：26 个分段；推理约 12.68 秒；MLX 分配器峰值约 2.47 GB。
- 原音：23 个分段；推理约 12.48 秒；MLX 分配器峰值约 2.51 GB。

这里的峰值是 MLX `get_peak_memory()`，不是总进程 RSS 或整机内存。推理耗时包含模型加载与转录调用，不含下载和 FFmpeg 解码。分段数量不等于歌词句数，也不能用数量差异判断质量优劣。

两次均输出原始 JSON、带来源与问题的候选、TXT、草稿 SRT 和报告；所有结果未确认。机器可读指标见[实测 JSON](audio-only-2026-11-05.json)。

## 质量观察与限制

两份原始结果均出现多处同音错字、漏句和不自然文本。片头生成作词/作曲署名，片尾生成观看致谢，疑似无歌词区幻觉；与已有素材的事后对照也显示首个歌词段未被正确识别。尚未逐句听音复核，不将这些观察换算为准确率。

分离人声在部分段落的措辞更完整，但仍明显不足以自动交付。本次使用 turbo 权重，只验证一个候选模型的可执行性，不能代表所有本地 ASR 模型的质量上限。

模型原生分数未标出所有明显异常，说明不能把阈值或流畅文本当作可靠验收。需要歌词来源匹配、未知版本处理、原音/人声对照、演唱时间对齐和人工校对能力。不能简单地在输出末尾删除某些词，就宣称幻觉问题解决。

## 复现与后续

在项目根目录安装 `requirements-audio.lock` 后执行：

```sh
.venv/bin/python scripts/transcribe_local.py /path/to/audio.wav outputs/asr-new --download-model
```

输出目录必须全新。首次完成后省略 `--download-model` 从本地缓存加载。脚本还支持 `--model` 指定本地模型目录；报告记录本次实际权重 hash。沙箱内 Metal 不可用，获准在本机 GPU 环境运行后成功。

本地实际输出位于 `outputs/audio-only-20261105/vocals-asr-attempt2/` 和 `outputs/audio-only-20261105/original-asr-attempt2/`，日志位于 `.local/asr-vocals.log`、`.local/asr-original.log`，均不公开提交完整歌词与音频。

未生成新的成片以避免把未经校对的识别结果包装成成品。当前仍需实现歌词网站 Provider 与声学强制对齐，并比较更适合歌唱的听写模型；通用自动路由、取消/恢复和 macOS 客户端也尚未完成。
