# 会话独立人格 · dsh-session-persona

为每个 [DeepSeek Harness](https://github.com/deepseek-ai) 会话单独配置人格提示词的本地插件。

同一个 DSH 进程里，不同会话可以使用不同人格；切换只影响当前会话，新会话默认使用 DeepSeek Harness 标准工程师人格。

## 功能

- 在**标准（standard）预设**下，把 DSH 自带的人格前缀改为按会话取值。
- `/persona list` 查看已有的人格与当前会话的人格。
- `/persona <名字>` 只切换当前会话；`/persona default` 恢复默认。
- 人格文本和会话映射都是普通文件，随时可改，无需重新构建。
- 默认读取插件包内的 `personas/` 目录，不依赖固定盘符或用户目录。

## 目录结构

```text
dsh-session-persona/
├─ index.js              # Host 插件：提示词变量、/persona 命令、可选的目录迁移
├─ cordis.patch.yml      # bundle patch：注册插件并覆盖 standard 预设的人格前缀模板
├─ package.json
├─ icon.svg
├─ assets/
│  └─ icon-180.png        # 插件市场卡片图标（180×180 位图）
├─ locale/               # 插件管理页显示文案（英文 / 中文）
├─ docs/
│  ├─ DETAIL.md          # 插件详情页
│  └─ PERSONAS.md        # 人格文件与映射文件的写法
├─ examples/personas/    # 示例人格（可复制到 personas/）
├─ personas/             # 本地人格目录：*.txt 与 assignments.json（默认被 git 忽略）
└─ test/smoke.mjs
```

## 安装

1. 克隆或下载本仓库到一个固定目录（更新插件时代码和人格目录都在一起）：

   ```sh
   git clone https://github.com/Rextronlim/dsh-session-persona.git
   ```

2. 在 DSH 的**插件**页面添加本目录为本地插件，或使用支持本地 bundle 的安装方式安装该目录。插件包名是 `@local/dsh-session-persona`，启用后 `session` 相关行应处于 `active`。
3. 把人格 `.txt` 文件放入 `personas/` 根目录；如需显示标题，把同名角色卡 `.md` 放进 `personas/角色人格/`。仓库不附带任何真实人格，请先用 `examples/personas/01-example-assistant.txt` 试一下。
4. 在会话输入框发送 `/persona list` 查看，再发送 `/persona example` 切换当前会话。

> 插件会覆盖 DSH 的 `preset-standard` 声明，并新增名为 `session-persona` 的插件行。不要只禁用 `session-persona` 这一行而保留覆盖，否则 standard 预设中的 `{{session_persona}}` 变量会没有提供者。停用请停用整个 `@local/dsh-session-persona` bundle。

## 使用

在任意使用 **standard 预设** 的会话里输入：

| 命令 | 作用 |
| --- | --- |
| `/persona` 或 `/persona list` | 列出可用人格和当前会话的人格 |
| `/persona example` | 把当前会话切换为 `01-example-assistant.txt` 对应的人格 |
| `/persona 01` 或 `/persona 1` | 按文件编号切换 |
| `/persona default` | 删除当前会话映射，恢复默认人格 |

- 拉丁字母名字不区分大小写，也支持无歧义的前缀匹配。
- `/persona` 是本地命令，不会作为用户消息发给模型；命令结果只显示在界面上。
- 人格在下一次模型请求组装提示词时生效。切换不会删除历史消息。
- 每个会话的选择互相独立；保存后对新会话不生效（新会话仍用默认人格）。

## 工作原理

1. `cordis.patch.yml` 把自带 `standard` 预设里 `dsh-persona` 的 `prefix` 改为 `{{session_persona}}`，其余插件清单与该版本 DSH 自带预设一致。
2. 插件启动时通过 `ctx.systemPrompt.variable('session_persona', ...)` 注册提示词变量。
3. 每次请求组装时，DSH 传入当前 `session`；插件用 `session.id` 查询 `personas/assignments.json`：
   - 有映射：读取映射指向的 `.txt`（去掉首尾空白）作为该会话的人格前缀；
   - 没有映射或文件缺失：返回 `You are a coding agent powered by the <模型 id> model.`。
4. `/persona` 只改写 `assignments.json`。下一次请求时提示词发生变化，DSH 会按系统提示词更新机制记录新版本。

插件只替换系统提示词中的人格前缀部分；DSH 的身份行、工具说明、运行时上下文仍保留。工具权限、沙箱和模型自身的安全限制不受人格文本影响。

## 人格与映射文件

完整说明见 [docs/PERSONAS.md](docs/PERSONAS.md)。最少只需要：

```text
personas/
├─ 01-example-assistant.txt
└─ assignments.json
```

`assignments.json` 形如：

```json
{
  "version": 1,
  "sessions": {
    "session-xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx": "01-example-assistant"
  }
}
```

通常不需要手动改它，直接在对应会话发送 `/persona example` 即可。

## 可选配置

bundle 中 `session-persona` 行不配置任何字段时使用上述默认目录。需要自定义时，可在你的 profile 的 `cordis.patch.yml` 里覆盖该行，例如：

```yaml
- id: session-persona
  config:
    personaDir: 'D:\somewhere\my-personas'
    assignmentsFile: 'D:\somewhere\my-personas\assignments.json'
```

其他可选字段：`migrateFrom` 与 `migrateTo`（把仍记录为旧绝对路径的会话，通过官方 `workingDirectory.set` 迁到新目录；迁移一次后成为空操作，日常使用无需配置）。默认值均相对于插件自身目录。

## 兼容性与限制

- 在 Windows 上的 DeepSeek Harness `0.3.0-rc.2` 中开发并验证。需要运行环境提供 `systemPrompt.variable` 与 `commands.register`。
- 目前只接入 **standard** 预设。Chat、Minimal、PTC、Creator(cordis) 等预设仍显示它们各自的人格，`/persona` 不会改变它们。
- `cordis.patch.yml` 保存了所适配 DSH 版本的 `preset-standard` 插件清单副本。升级 DSH 后，如果官方修改了该预设，需要对照新版重新同步；只看人格模板改动即可。
- 插件在 DSH Host 进程中运行，具有与本地插件相同的权限；请只安装你信任的版本。

## 隐私

仓库的 `.gitignore` 会忽略 `personas/*.txt`、`personas/角色人格/` 和 `personas/assignments.json`，避免把个人角色设定或会话 id 推到公开仓库。发布前请自行确认没有把私有人格文本加入暂存区。

## 开发 / 测试

```sh
node --check index.js
node test/smoke.mjs
```

## 许可

MIT，见 [LICENSE](LICENSE)。
