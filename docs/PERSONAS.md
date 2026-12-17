# 人格文件与映射

## 目录

默认人格目录在插件包内：

```text
dsh-session-persona/personas/
```

可用配置项 `personaDir` 改变位置，`assignmentsFile` 改变映射文件位置。

## 人格提示词：`.txt`

- 每个人格是一个独立的 UTF-8 `.txt` 文件，直接放在 `personas/` 根目录下，不要放在子文件夹里。
- 文件名（去掉 `.txt`）就是人格 id：
  - `01-example-assistant.txt` → id `01-example-assistant`，别名 `example`
  - `02-研究者-严谨技术顾问.txt` → id `02-研究者-严谨技术顾问`，别名 `研究者`
- 别名生成规则：去掉开头编号与分隔符，再取下一个 `-` / `–` / `—` 之前的部分。
- `/persona` 支持完整 id、别名（不区分大小写）、唯一前缀和编号快捷方式（`/persona 01` 或 `/persona 1`）。
- 文件内容就是该会话的系统提示词人格前缀。不要在里面留模板变量；它会被当作纯文本。
- 修改文件后，下一次模型请求或下一次 `/persona list` 就会读取新版本，无需重启 DSH。

## 可选的角色卡：`.md`

为了在 `/persona list` 中显示更长标题，可以在 `personas/角色人格/` 下放一个与 `.txt` 同名的 Markdown 文件，并在开头用 YAML front matter 写 `title`：

```yaml
---
title: 研究者 · 严谨技术顾问
---

# 人格角色定义
……
```

- `title` 只用于显示；真正发送给模型的是同名 `.txt` 的内容。
- 没有 `.md` 或没有 `title` 时直接显示别名。
- 也接受 `.md` 直接放在 `personas/` 根目录（优先读取 `角色人格/` 下的同名文件）。

## 会话映射：`assignments.json`

```json
{
  "version": 1,
  "sessions": {
    "session-xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx": "01-example-assistant"
  }
}
```

- `sessions` 的键是 DSH 会话 id；值是 `personas/` 下某个 `.txt` 去掉扩展名后的文件名。
- 没有出现在 `sessions` 里的会话使用 DeepSeek Harness 默认人格。
- 推荐让 `/persona` 自动维护此文件；手动编辑时请确保 id 文件夹名对应正确。
- 映射只是 JSON 数据，不参与模型提示词；内容为空的会话不受其他会话选择影响。

## 新增人格的完整步骤

1. 在 `personas/` 放入 `03-my-role.txt`，内容写人格提示词。
2. 可选：在 `personas/角色人格/03-my-role.md` 写 `title`。
3. 在某个会话发送 `/persona list`，应看到 `my-role`（别名取 `-` 前一段）。
4. 发送 `/persona my-role`，当前会话切换；下一次模型请求生效。
5. 另一个会话仍是它原来的映射，不会跟随变化。

## 注意

- 文件名即 id；重命名 `.txt` 后，已有映射会失效并按默认人格处理，需要重新 `/persona` 或手动更新映射。
- 不要把人私有的人格文本、映射或会话 id 提交到公开仓库；项目 `.gitignore` 已默认忽略这些本地文件。
- 人格文本只影响模型的系统提示词人格前缀，不会改变工具权限、沙箱或模型提供商的安全策略。
