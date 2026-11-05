# 进程通信契约

状态：设计基线 · 更新：2026-11-04 · Schema：[Worker 消息](../contracts/worker-message.schema.json)。

## 1. Renderer → Main

Preload 暴露显式方法，返回 Promise 和取消订阅函数。所有方法由 Main 校验调用方 webContents、顶层 frame、可信应用 origin 和 payload，拒绝外部 frame。

- `project.create/open/save/saveAs`：原生文件选择与项目生命周期。
- `project.getSnapshot(projectId)`：当前状态与保存版本。
- `project.applyEdit({projectId, commandId, expectedRevision, operation})`：领域命令，返回新 revision 和 patch 或冲突。
- `project.undo/redo`：会话内命令撤销。
- `media.choose/relink`：通过原生选择器获得授权资产，不接受 UI 任意路径执行。
- `jobs.start({projectId, stage, targetLineIds?, options})`：Main 创建快照并解析输入。
- `jobs.cancel(jobId)`、`jobs.subscribe(projectId, listener)`。
- `models.list/install/remove`、`export.chooseDestination/start`。
- 自定义服务接口（目标）：`providers.list/save` 只返回非密钥配置；`lyrics.generateCandidate` 与 `audio.transcribeCandidate` 使用固定适配器，运行前冻结输入和目标服务。首轮开发预览使用窄 IPC `profile:save`、`model:generate`、`audio:transcribe`，尚未接入完整 Job/项目协议，见[模型设置](../specs/model-settings.md)。
- 生成开发预览新增 `video:inspect`、`generation:start`、`generation:progress` 和 `generation:reveal`：Main 解析已选择素材，校验保存正文/版本及受限选项，公开结果不含内部目录；reveal 仅接受当前记录 ID。开发专用结果持久化在独立 generation，详见[生成方案](../specs/generation.md)，未替代正式 Worker 契约。
- 校对预览新增 `review:open/save/media/export/reveal-export`。Main 校验 generation、正文摘要和 review revision；媒体按随机 token 映射已选择文件，Range 响应支持 seek；导出冻结快照并通过正式项目校验。详情见[校对方案](../specs/review.md)。

`options` 按 stage 的封闭 schema 校验。禁止通用 `exec(command)`、任意 SQL、任意 URL fetch 或任意文件读写接口。事件仅发送业务数据，不把 Electron event 对象转交 Renderer。

## 2. Main ↔ Worker 传输

通过 stdin/stdout 的 UTF-8 JSONL，全双工。每行一个 JSON 对象，以 LF 结束；正文中换行必须 JSON 转义。stderr 用于日志。Worker 启动先发送 `worker.ready`，Main 校验协议版本和支持阶段后发送 `job.start`。

一进程一 Attempt；stdin 后续只接收取消请求。输入快照、模型路径、输出目录通过结构化请求传递，不拼接 shell 字符串，不使用 shell 模式启动。

单条消息限制 1 MiB；较大结果通过文件返回。解析器必须处理拆包、粘包、非法 UTF-8、超长行和进程中途退出。日志有界保存，进度事件节流目标不超过每秒 4 次；terminal 事件不可节流丢弃。

## 3. 公共信封

所有消息有 `protocolVersion: 1` 和 `type`。任务消息另含 `jobId`、`attemptId`；Worker 事件有单调递增 `seq`。seq 在每个 Attempt 从 1 开始，用于丢弃重复事件；协议不依赖跨启动的 seq 连续。

类型包含 `worker.ready`、`job.start`、`job.cancel`、`job.progress`、`job.completed`、`job.failed`、`job.cancelled`。只有一个 terminal 事件有效；重复 terminal 记录诊断且不重复提交。

进程在 `completed` 后异常退出或仍有子进程未结束时，不立即注册结果。Main 等待进程树收尾并验证输出。

## 4. 请求载荷

`job.start` 包含 stage、项目/领域版本、`inputManifestPath`、`inputDigest` 和 `outputDir`。输入清单由 Main 写入本次只读快照区域；包含经授权的资产路径、hash、时间映射、目标行、模型路径、参数和输出格式要求。

`inputDigest` 是输入清单 canonical 内容的摘要；路径本身不代替数据校验。Worker 验证摘要、阶段支持和模型兼容性。清单按每个 stage 的 contract 验证，**公共信封校验通过后仍不得直接执行**。

在实现每个模块之前，必须补充该阶段的输入/结果 schema 和有效、无效 fixture；当前公共 Schema 不冒充所有阶段已实现的完整 RPC 系统。

## 5. 结果载荷

`job.progress`：`phase`、`fraction`（0..1 或 null）、`message`。fraction 仅针对当前 phase，不强制跨 phase 单调。

`job.completed`：`resultManifest`、文件列表。文件列表包含相对输出目录的路径、SHA-256、字节数、媒体类型。路径不得绝对、包含 `..` 或通过符号链接逃出 outputDir；Main 再次独立验证。

`job.failed`：错误码、消息、retryable、可选脱敏 details。`job.cancelled`：停止原因。终态事件不包含整段歌词或原始音频。

## 6. Worker 接口语义

一次 `job.start` 的 `jobId/attemptId/inputDigest` 唯一。若 Main 意外重复发送同一 start，Worker 拒绝第二次执行；若请求标识冲突返回协议错误。Main 的 `commandId` 幂等表保护项目提交，不能仅依赖 UI 禁用按钮。

Main 不信任 Worker 计算结果天然合法。应用对齐候选前需检查 line IDs、文本版本、时间范围和人工锁定；发布视频前需要探测、解码与轨道验证。

## 7. 版本兼容

应用发布时锁定引擎构建与协议版本。协议主版本不兼容时不启动任务，显示修复安装入口；不猜测字段含义。新增 stage 通过 ready 的 capabilities 声明，UI 根据能力启用功能。

JSON Schema 的封闭字段用于暴露意外变化。真正的协议变更须更新版本、双端实现、样例和兼容测试。

## 8. 最低契约测试

有效/无效消息；乱序/重复/迟到完成；取消与完成竞争；截断 JSON；stdout 混入日志；不存在文件；路径穿越与符号链接；模型失败；进程突然结束；版本不符；完成事件后输出仍被写入；编辑期间候选变旧。
