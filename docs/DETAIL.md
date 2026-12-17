# 会话独立人格

为每个 DSH 会话单独记住一个人格提示词。

## 使用

在任意使用 **standard** 预设的会话输入框发送本地命令（不会发给模型）：

- `/persona list` — 查看已有的人格和当前会话正在使用的人格
- `/persona example` — 把当前会话切换为例子里的人格
- `/persona default` — 恢复 DeepSeek Harness 默认人格

可用别名取自 `personas/` 里的 `.txt` 文件名：例如 `01-example-assistant.txt` 的别名是 `example`。也可以输入完整文件名或文件编号（`/persona 01`）。

人格在下一轮模型请求时生效；不同会话可以同时使用不同人格，互不影响。新会话默认使用 DSH 标准人格。

## 工作方式

- 提示词内容读取自 `personaDir`（默认是插件包内 `personas/`）下的 `.txt` 文件；显示标题读取同名 `.md` 的 `title`。
- 每个会话的分配保存在 `assignmentsFile`（默认 `personas/assignments.json`）：`sessions` 对象的键是会话 id，值是人格 `.txt` 文件名（不含扩展名）。没有条目的会话使用默认人格。
- 插件的 `cordis.patch.yml` 覆盖 `preset-standard`，把 `dsh-persona` 的 `prefix` 指向 `{{session_persona}}` 这个提示词变量。插件在每次请求时按其读取的值返回当前会话的人格。
- 可选配置 `migrateFrom` / `migrateTo` 会把匹配旧绝对目录的会话通过 `workingDirectory.set` 迁到新目录，一次迁移后不再起作用；普通使用可忽略。

## 注意

- 仅 standard 预设接入了本插件；其他预设保留各自的人格。
- 人格提示词只是给模型的指令，不会改变模型提供商的安全策略或工具权限；实际行为仍受 DSH 的沙箱、权限与模型自身规则约束。
- 详细的人格文件写法与映射格式见 `docs/PERSONAS.md`。
