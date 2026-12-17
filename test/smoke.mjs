import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply, __test } from '../index.js'

const tmp = mkdtempSync(join(tmpdir(), 'dsh-session-persona-'))
try {
  const personaDir = join(tmp, 'personas')
  mkdirSync(join(personaDir, '角色人格'), { recursive: true })
  writeFileSync(join(personaDir, '01-example-assistant.txt'), '  You are a test persona.\n', 'utf8')
  writeFileSync(join(personaDir, '02-研究者-严谨顾问.txt'), 'You are a meticulous researcher.\n', 'utf8')
  writeFileSync(join(personaDir, '角色人格', '01-example-assistant.md'), '---\ntitle: Example Assistant\n---\n', 'utf8')
  const assignmentsFile = join(tmp, 'assignments.json')
  const cfg = { personaDir, assignmentsFile }

  const entries = __test.personaEntries(cfg)
  assert.equal(entries.length, 2)
  assert.equal(entries[0].alias, 'example')
  assert.equal(entries[0].title, 'Example Assistant')
  assert.equal(entries[1].alias, '研究者')
  assert.equal(__test.resolvePersona(entries, 'example').id, '01-example-assistant')
  assert.equal(__test.resolvePersona(entries, '研究').id, '02-研究者-严谨顾问')
  assert.equal(__test.resolvePersona(entries, '02').id, '02-研究者-严谨顾问')
  assert.equal(__test.resolvePersona(entries, 'missing'), undefined)

  let variableProvider
  const commands = {}
  let createdHandler
  const relocated = []
  const ctx = {
    logger: { warn: console.warn, info() {} },
    effect(fn) { fn() },
    on(event, fn) { if (event === 'agent/created') createdHandler = fn },
    systemPrompt: { variable(name, fn) { assert.equal(name, 'session_persona'); variableProvider = fn } },
    commands: { register(definition) { commands[definition.name] = definition; return () => {} } },
    agents: { list() { return [] } },
    workingDirectory: {
      get(session) { return session.cwd },
      set(agent, directory) { relocated.push([agent.session.id, directory]); return Promise.resolve(directory) },
    },
  }
  apply(ctx, { ...cfg, migrateFrom: 'C:\\old\\workspace', migrateTo: 'D:\\new\\workspace' })

  const sid = 'session-test'
  const context = { session: { id: sid }, modelSelection: { model: 'demo-model' } }
  assert.equal(variableProvider(context), 'You are a coding agent powered by the demo-model model.')
  assert.match(commands.persona.handler({ agent: { session: { id: sid } }, rawInput: ' list' }).text, /当前会话：默认 DSH 人格/)

  const set = commands.persona.handler({ agent: { session: { id: sid } }, rawInput: ' example' })
  assert.equal(set.kind, 'success')
  assert.equal(variableProvider(context), 'You are a test persona.')
  assert.equal(variableProvider({ session: { id: 'session-other' }, modelSelection: { model: 'demo-model' } }), 'You are a coding agent powered by the demo-model model.')
  assert.equal(__test.readAssignments(cfg).sessions[sid], '01-example-assistant')

  const reset = commands.persona.handler({ agent: { session: { id: sid } }, rawInput: ' default' })
  assert.equal(reset.kind, 'success')
  assert.equal(variableProvider(context), 'You are a coding agent powered by the demo-model model.')
  assert.equal(__test.readAssignments(cfg).sessions[sid], undefined)

  const bad = commands.persona.handler({ agent: { session: { id: sid } }, rawInput: ' no-such-persona' })
  assert.equal(bad.kind, 'error')

  createdHandler({ agent: { session: { id: 'session-old', cwd: 'C:\\old\\workspace' } } })
  await new Promise(resolve => setTimeout(resolve, 260))
  assert.deepEqual(relocated, [['session-old', 'D:\\new\\workspace']])

  unlinkSync(assignmentsFile)
  console.log('smoke test passed')
} finally {
  rmSync(tmp, { recursive: true, force: true })
}
