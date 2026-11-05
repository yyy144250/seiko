# 任务调度、缓存、取消与恢复

状态：设计基线 · 更新：2026-11-04。

## 1. 阶段与依赖

每个阶段都是可独立重试的 Job。Main 根据用户意图生成依赖图，满足前置条件才进入运行队列。

前台按「导入 MV、准备歌词、生成字幕与伴奏、校对预览、导出视频」组织，具体职责见[用户流程](../specs/workflow.md)。页面步骤不与 Job 一一对应：音频听写属于歌词来源；分离可为听写提前执行，后续生成伴奏时复用结果。已有正文不重复听写，已有已确认时间轴不重新自动对齐。

```mermaid
flowchart TD
  Video["原视频"] --> Prepare["媒体准备：共同时间轴与分析音频"]
  Prepare --> Separate["人声分离，可跳过"]
  Text["粘贴歌词 / 字幕文件 / 网站来源"] --> Import["统一导入"]
  Prepare --> Search["按歌曲信息查询歌词"]
  Search -->|匹配来源| Import
  Search -->|无匹配 / 离线| ASR["本地音频听写草稿"]
  Separate -->|人声| ASR
  Prepare -->|可选原音| ASR
  ASR --> Import
  Import --> Reading["读音候选"]
  Import -->|纯文本| Align["已知歌词对齐"]
  Prepare -->|原音| Align
  Separate -->|可选人声| Align
  Reading -.->|对齐策略使用读音时| Align
  Import -->|已有时间轴| Review["人工校对与应用候选"]
  Align --> Review
  Reading --> Review
  Review --> Layout["统一布局与 ASS"]
  Separate -->|伴奏| Render["校样 / 正式视频导出"]
  External["导入伴奏或选定原音"] --> Render
  Layout --> Render
  Video --> Render
```

- `media.prepare`：输入原视频，输出探测清单、共同时间轴、分析音频，按需输出代理。
- `audio.separate`：依赖分析音频和安装完成的分离模型，输出人声与伴奏。
- `lyrics.import`：输入来源文件/文本/已抓取页面，不依赖分离结果。
- 只有视频的来源路由由 Main 编排：歌词网站与可选上传归入 `lyrics.import`，没有可用来源则调用纯音频 `lyrics.transcribe`。不读取画面歌词，也不调度 OCR。回退策略见[自动歌词获取](../specs/automatic-lyrics.md)，初期不增加独立的 Worker stage 名称。
- `lyrics.transcribe`：首版要求，依赖适当的人声或原音和 ASR 模型，输出歌词草稿；已有独立开发脚本，正式 Worker 阶段和调度尚未实现。
- `readings.generate`：依赖歌词正文和词典，输出读音候选。
- `lyrics.align`：依赖歌词、对齐模型和分析音轨，输出时间候选。选用读音的对齐策略额外依赖 `readingRevision`。
- `subtitles.layout`：依赖已接受的正文、Cue、读音、样式、字体和目标画布，输出布局及 ASS。
- `video.proof`：依赖布局、选定音轨和原视频，输出短片段校样。
- `video.export`：依赖相同输入快照，输出完整视频和验证报告。

有已上传 Cue 时不自动创建对齐 Job。有外部伴奏时可跳过分离，但对齐仍使用原音或可选的人声音轨。导出默认遇到缺少 Cue、越界、重叠、未处理的文本版本冲突时阻止开始；自动读音尚未确认以提示呈现，用户可以明确接受后导出。

ASR 的分段时间是带来源的候选。获得这些 Cue 可先做草稿校样，仍保留 `asr-timing-not-forced-alignment` 等问题；不能自动沿用「用户上传并已确认」的语义。只有自动生成的草稿进入空项目，已存在的人工歌词和锁定时间始终经过候选应用规则。

## 2. Job 状态机

`pending → ready → running → validating → succeeded`。

`pending/ready → cancelled`；`running → cancelling → cancelled`；执行或验证失败进入 `failed`；进程/应用异常中断进入 `interrupted`。前置条件失败时保持 `pending` 并记录 `blockedBy`，不能展示虚假运行进度。

`validating` 期间的取消在原子提交前仍可接受：进入 `cancelling`，丢弃本次未提交候选，再进入 `cancelled`。提交完成后才接到取消则返回已完成。状态机需覆盖该竞争路径。

只有 Main 可以宣布 `succeeded`，Worker 的 `completed` 仅表示已生成输出。若 Worker 返回成功但文件缺失、hash 不符或媒体无法解码，Job 失败于 `validating`。

计算是否成功与候选是否应用为两个状态。`applicationState` 取 `not-applicable / pending-review / applied / stale / rejected`。输入变更导致候选 `stale`，不把成功的计算伪装成模型错误。

## 3. 输入快照和陈旧结果

启动时冻结输入清单、相关领域版本、文件内容 hash、模型/字体版本和参数。运行中不会读取变化中的 `project.json`。

完成时比较相关版本与输入 hash。仅改变窗口尺寸或项目名称不影响候选；歌词或所依赖的读音变化使对齐候选过期。Main 可以保留该结果供查看，但不能自动写入当前 Cue。

人工锁定结果始终通过命令层保护。局部应用应明确列出目标 line IDs，并在一次事务中校验这些行的版本和锁定标志。

## 4. 缓存键

每个阶段声明自己的依赖集合。使用 canonical JSON（字段排序、明确数字/空值）及 SHA-256 生成 cache key，包含：

`stage + engine/adapter version + input content hashes + selected settings + model hash + dictionary/font/layout version when used + output format version`。

缓存不以文件名、mtime 或全项目 revision 为唯一键。不同字典/字体/模型不能复用旧结果；修改某行读音不应导致重新做人声分离。

典型失效范围：

- 替换原视频：媒体、分离、对齐、布局时间校验、校样、导出。
- 修改歌词：对应读音和对齐候选、布局、校样、导出。
- 修改读音：布局、校样、导出；仅在对齐输入使用读音时使对齐缓存失效，不覆盖已接受的时间。
- 调整 Cue：布局、校样、导出。
- 改字体/字号：布局、校样、导出。
- 更换导出音轨：校样、导出，不影响已接受 Cue。

## 5. 取消和超时

Main 发 `job.cancel`，Worker 输入线程设置取消信号；可中断边界停止模型或 FFmpeg。默认宽限期目标 5 秒，超过后先终止已记录进程组，再强制清理；实际平台行为需打包验证。

取消先于结果提交被 Main 接受时，迟到的 `completed` 不得发布。已进入不可分割的原子发布步骤时完成提交，再返回「已完成，无法取消」，不谎报取消成功。

无进度心跳不等于卡死。模型下载、模型加载和长推理分别设置可观测状态、最长运行策略；最终超时值由基准记录确定，避免对低配 Mac 使用猜测的硬编码上限。

## 6. 恢复

重启把非终态执行记录标为 `interrupted`。校验已完成阶段的 manifest 和当前输入；命中缓存则复用，下一个未完成阶段创建新的 Attempt。首版的「恢复」是阶段级恢复，未完成的长分离或视频编码从该阶段重来，不承诺逐帧断点续跑。

损坏的 `.partial` 文件不注册为资产。磁盘不足时保留可读项目与完成的 Artifact，允许用户释放空间、改输出目录或再次运行。

## 7. 进度与资源

显示当前阶段、已处理媒体时长或确定的下载字节量。无法测量时使用不定进度；只有经过样本校准后才显示预计剩余时间，不把阶段数平均分配为总体百分比。

一个重任务槽；轻任务有界并发。队列项记录等待原因。连续运行需监控峰值内存、磁盘空间和温度导致的速度变化；自动 CPU 回退要显示实际设备及重试原因。

## 8. 错误分类

`INPUT_INVALID`、`MEDIA_UNSUPPORTED`、`SOURCE_MISMATCH`、`MODEL_MISSING`、`MODEL_INCOMPATIBLE`、`RESOURCE_EXHAUSTED`、`NETWORK_FAILED`、`ALIGNMENT_INCOMPLETE`、`LAYOUT_OVERFLOW`、`DISK_FULL`、`OUTPUT_INVALID`、`PROTOCOL_MISMATCH`、`INTERNAL_ERROR`。

每个错误包含可读描述、是否可重试、受影响阶段和建议动作。用户界面不直接展示 traceback；诊断中保留 attempt ID、版本、错误码和脱敏详情。
