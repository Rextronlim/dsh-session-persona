/**
 * Per-session persona prompts for DeepSeek Harness.
 *
 * - Registers a `session_persona` prompt variable. The bundled patch points the
 *   standard preset's `dsh-persona` prefix at `{{session_persona}}`, so every
 *   prompt assembly asks this plugin which persona the current Session uses.
 * - `/persona` lists, sets, or resets the persona of the current Session.
 * - Personas and their session assignments live under this package's
 *   `personas/` directory (override with `personaDir` / `assignmentsFile`).
 * - Optionally relocates sessions whose committed working directory equals
 *   `migrateFrom` to `migrateTo`, using the supported workingDirectory.set API.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const name = 'session-persona'
export const inject = ['systemPrompt', 'commands', 'agents', 'workingDirectory']

const DEFAULT_LABEL = '默认 DSH 人格'
const PACKAGE_ROOT = dirname(fileURLToPath(import.meta.url))

function normalizePath(value) {
  return String(value ?? '').replace(/[\\/]+$/, '').replace(/\//g, '\\').toLowerCase()
}

function stripLeadingNumber(file) {
  return file.replace(/^\d+\s*[-_.、]\s*/, '')
}

function aliasOf(id) {
  const rest = stripLeadingNumber(id)
  const pieces = rest.split(/\s*[-–—]\s*/)
  return (pieces[0] || id).trim()
}

function titleOf(dir, id, alias) {
  try {
    // The .txt prompts live in the persona directory; their role cards sit in
    // the sibling "角色人格" folder in the current 人格更新 layout.
    for (const md of [join(dir, '角色人格', `${id}.md`), join(dir, `${id}.md`)]) {
      if (!existsSync(md)) continue
      const raw = readFileSync(md, 'utf8')
      const front = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/)
      if (front) {
        const line = front[1].split(/\r?\n/).find(item => /^title\s*:/.test(item))
        if (line) {
          const title = line.slice(line.indexOf(':') + 1).trim().replace(/^["']|["']$/g, '')
          if (title) return title
        }
      }
    }
  } catch {
    // A missing or malformed role card is not fatal; the file name is enough.
  }
  return alias
}

function personaEntries(config) {
  const dir = config.personaDir
  if (!dir) return []
  try {
    return readdirSync(dir, { withFileTypes: true })
      .filter(entry => entry.isFile() && entry.name.toLowerCase().endsWith('.txt'))
      .map((entry) => {
        const id = entry.name.slice(0, -4)
        const alias = aliasOf(id)
        return { id, alias, title: titleOf(dir, id, alias), file: join(dir, entry.name) }
      })
      .sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }))
  } catch {
    return []
  }
}

function emptyAssignments() {
  return { version: 1, sessions: {} }
}

function readAssignments(config) {
  try {
    const parsed = JSON.parse(readFileSync(config.assignmentsFile, 'utf8'))
    if (parsed !== null && typeof parsed === 'object' && parsed.sessions !== null && typeof parsed.sessions === 'object' && !Array.isArray(parsed.sessions)) {
      return { version: 1, sessions: { ...parsed.sessions } }
    }
  } catch {
    // Missing or damaged file: no overrides yet.
  }
  return emptyAssignments()
}

function writeAssignments(config, assignments) {
  mkdirSync(dirname(config.assignmentsFile), { recursive: true })
  const temp = `${config.assignmentsFile}.${process.pid}.tmp`
  writeFileSync(temp, `${JSON.stringify({ version: 1, sessions: assignments.sessions }, null, 2)}\n`, 'utf8')
  renameSync(temp, config.assignmentsFile)
}

function resolvePersona(entries, query) {
  const q = String(query ?? '').trim()
  if (!q) return undefined
  const lower = q.toLowerCase()
  let hit = entries.find(p => p.id.toLowerCase() === lower) || entries.find(p => p.alias.toLowerCase() === lower)
  if (hit) return hit
  const prefixed = entries.filter(p => p.alias.toLowerCase().startsWith(lower) || p.id.toLowerCase().startsWith(lower))
  if (prefixed.length === 1) return prefixed[0]
  if (/^\d+$/.test(q)) {
    const numeric = entries.filter(p => p.id.startsWith(`${q.padStart(2, '0')}-`))
    if (numeric.length === 1) return numeric[0]
  }
  return undefined
}

function describe(entries, currentId) {
  const current = currentId ? entries.find(p => p.id === currentId) : undefined
  const lines = ['可用人格：']
  lines.push(`  default — ${DEFAULT_LABEL}（DeepSeek Harness 标准工程师人格）`)
  for (const p of entries) {
    const title = p.title && p.title !== p.alias ? ` — ${p.title}` : ''
    lines.push(`  ${p.alias}${title}`)
  }
  lines.push('')
  lines.push(`当前会话：${current ? `${current.title}（${current.alias}）` : currentId ? `未找到的有效设置 ${currentId}，按默认处理` : DEFAULT_LABEL}`)
  lines.push('用法：/persona <名字> 切换；/persona default 恢复默认；/persona list 查看列表。')
  return lines.join('\n')
}

function safeLogger(ctx) {
  try {
    if (ctx.logger && typeof ctx.logger.warn === 'function') return ctx.logger
  } catch {
    // fall through
  }
  return { warn: (...args) => console.warn('[session-persona]', ...args), info: (...args) => console.info('[session-persona]', ...args) }
}

/**
 * @param {any} ctx Cordis context
 * @param {{ personaDir?: string, assignmentsFile?: string, migrateFrom?: string, migrateTo?: string }} config
 */
export function apply(ctx, config = {}) {
  const cfg = {
    personaDir: join(PACKAGE_ROOT, 'personas'),
    assignmentsFile: join(PACKAGE_ROOT, 'personas', 'assignments.json'),
    migrateFrom: '',
    migrateTo: '',
    ...config,
  }
  const log = safeLogger(ctx)
  if (!cfg.personaDir || !cfg.assignmentsFile) {
    log.warn('session-persona: personaDir and assignmentsFile are required')
    return
  }

  ctx.effect(() => ctx.systemPrompt.variable('session_persona', (context) => {
    try {
      const sessionId = context && context.session ? context.session.id : undefined
      if (sessionId) {
        const id = readAssignments(cfg).sessions[sessionId]
        if (typeof id === 'string') {
          const hit = personaEntries(cfg).find(p => p.id === id)
          if (hit) {
            const text = readFileSync(hit.file, 'utf8').trim()
            if (text) return text
          }
        }
      }
    } catch (error) {
      log.warn(`session-persona: could not resolve a persona: ${String(error)}`)
    }
    const model = context && context.modelSelection && context.modelSelection.model
      ? context.modelSelection.model
      : 'deepseek-flash'
    return `You are a coding agent powered by the ${model} model.`
  }), 'session-persona: session_persona prompt variable')

  ctx.effect(() => ctx.commands.register({
    name: 'persona',
    description: '查看或切换当前会话的人格（/persona list | /persona 名字 | /persona default）',
    input: { hint: '<名字|list|default>' },
    handler: ({ agent, rawInput }) => {
      const sessionId = agent && agent.session ? agent.session.id : undefined
      if (!sessionId) return { kind: 'error', text: '/persona 需要一个活动会话' }
      const entries = personaEntries(cfg)
      const assignments = readAssignments(cfg)
      const data = assignments.sessions
      const query = String(rawInput ?? '').trim()
      const currentId = typeof data[sessionId] === 'string' ? data[sessionId] : undefined

      if (!query || query.toLowerCase() === 'list' || query === '列表') {
        return { kind: 'success', text: describe(entries, currentId) }
      }
      const defaultWords = ['default', 'reset', '默认', '默认人格', '重置', '恢复默认']
      if (defaultWords.includes(query.toLowerCase())) {
        delete data[sessionId]
        try {
          writeAssignments(cfg, assignments)
        } catch (error) {
          return { kind: 'error', text: `保存人格设置失败：${String(error)}` }
        }
        return { kind: 'success', text: '当前会话已恢复默认 DSH 人格；将在下一轮请求生效。' }
      }
      if (entries.length === 0) {
        return { kind: 'error', text: `人格目录里没有可用的 .txt 人格文件：${cfg.personaDir}` }
      }
      const picked = resolvePersona(entries, query)
      if (!picked) {
        return { kind: 'error', text: `未找到人格“${query}”。${describe(entries, currentId)}` }
      }
      data[sessionId] = picked.id
      try {
        writeAssignments(cfg, assignments)
      } catch (error) {
        return { kind: 'error', text: `保存人格设置失败：${String(error)}` }
      }
      return { kind: 'success', text: `当前会话的人格已切换为 ${picked.title}（${picked.alias}）；将在下一轮请求生效。` }
    },
  }), 'session-persona: /persona command')

  const migrate = (agent) => {
    try {
      if (!cfg.migrateFrom || !cfg.migrateTo) return
      const current = ctx.workingDirectory.get(agent.session)
      if (normalizePath(current) !== normalizePath(cfg.migrateFrom)) return
      void ctx.workingDirectory.set(agent, cfg.migrateTo).then((directory) => {
        log.info(`session-persona: session ${agent.session.id} now works in ${directory}`)
      }, (error) => {
        log.warn(`session-persona: could not relocate session ${agent.session.id}: ${String(error)}`)
      })
    } catch (error) {
      log.warn(`session-persona: relocation check failed: ${String(error)}`)
    }
  }

  ctx.on('agent/created', ({ agent }) => {
    migrate(agent)
    return undefined
  })

  ctx.effect(() => {
    const timer = setTimeout(() => {
      try {
        for (const agent of ctx.agents.list()) migrate(agent)
      } catch (error) {
        log.warn(`session-persona: relocation sweep failed: ${String(error)}`)
      }
    }, 200)
    return () => clearTimeout(timer)
  }, 'session-persona: relocate loaded sessions')
}

// Exported for the local smoke test only; not part of the plugin contract.
export const __test = { aliasOf, resolvePersona, personaEntries, readAssignments, writeAssignments }
