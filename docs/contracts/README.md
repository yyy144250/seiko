# 契约与可执行示例

状态：v1 设计草案 · 更新：2026-11-04。

## 文件

- [project.schema.json](project.schema.json)：项目持久化结构。
- [worker-message.schema.json](worker-message.schema.json)：Main/Worker 公共 JSONL 信封。
- [examples/project.json](examples/project.json)：自制日语句子的项目示例。
- [examples/job-start.json](examples/job-start.json)：启动布局任务的请求。
- [examples/job-completed.json](examples/job-completed.json)：布局任务完成的文件清单。

采用 JSON Schema Draft 2020-12。未使用虚构的线上 schema 托管地址，局部 `$ref` 指向本文件内的 `$defs`。

## 示例边界

示例是结构测试数据，不是实际任务产物。媒体、字体和结果文件不随文档提供；其中 hash、字节数和时间为明确的示意值，不能用于下载、验证真实文件或直接执行任务。

项目 schema 覆盖首版核心持久化实体；Worker schema 只覆盖公共信封。每个阶段在实现前还需补充 input/result manifest schema 与 fixtures，不能把任意 manifest 当合法业务请求。

## 校验层次

1. JSON 可解析。
2. Schema 自身有效，实例符合结构约束。
3. 语义校验：ID 唯一与引用存在、范围有效、字幕与媒体时长关系、spans 不重叠、领域版本一致。
4. IO 校验：路径授权、realpath、文件 hash、媒体内容、运行时能力。

Schema 本身不会跨数组检查引用，也不会证明文件存在。项目语义规则见[数据模型](../architecture/data-model.md)，消息执行规则见[IPC](../architecture/ipc.md)。

## 实现时的落地

将本目录 Schema 迁入代码契约包并生成或验证 TS/Python 类型。保留单一事实源，文档通过链接引用。CI 同时运行有效和无效 fixtures，修改格式必须配套版本或迁移。

## 本地文档检查

在独立 Python 环境安装本目录 [requirements.txt](requirements.txt)，再运行 [validate.py](validate.py)：

```sh
python -m pip install -r docs/contracts/requirements.txt
python docs/contracts/validate.py
```

命令以项目根目录为工作目录。脚本校验 Schema、3 个示例、空项目结构、部分跨字段关系、5 类无效输入和 Markdown 本地文件链接。它不是应用的完整语义/IO 校验器，也不测试真实模型、字素分割或媒体效果。
