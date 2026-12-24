import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const scratch = realpathSync(mkdtempSync(join(tmpdir(), 'skills-install-')));
const env = { ...process.env, DISABLE_TELEMETRY: '1' };
delete env.AGENT_NOTE_ROOT;
delete env.AGENT_NOTE_ARCHIVE_BASE_REF;

const EXPECTED_SKILLS = [
  'agent-experience',
  'agent-notes',
  'change-summary',
  'code-review',
  'diagnose-failures',
  'pr-description',
  'pre-push-gates',
  'find-simplifications',
  'frontend-quality',
  'public-content-check',
  'trim-cot-leakage',
  'visual-design',
];

function run(cwd, args, success = true) {
  const result = spawnSync('npx', ['--yes', ...args], { cwd, env, encoding: 'utf8' });
  if (result.error) throw result.error;
  assert.equal(result.status === 0, success, `${args.join(' ')}\n${result.stdout}\n${result.stderr}`);
  return result.stdout;
}

try {
  for (const name of ['agent-experience', 'frontend-quality', 'visual-design', 'change-summary', 'public-content-check']) {
    const host = join(scratch, name);
    mkdirSync(host);
    run(host, ['skills@1.7.1', 'add', repo, '--skill', name, '--agent', 'codex', '-y']);
    const root = join(host, '.agents/skills');
    assert.deepEqual(readdirSync(root), [name]);
    assert.ok(existsSync(join(root, name, 'SKILL.md')));
    console.log(`ok: selective installation of ${name}`);
  }

  for (const mode of ['symlink', 'copy']) {
    const host = join(scratch, mode);
    mkdirSync(host);
    run(host, [
      'skills@1.7.1',
      'add',
      repo,
      '--agent',
      'codex',
      'claude-code',
      '-y',
      ...(mode === 'copy' ? ['--copy'] : []),
    ]);

    for (const base of ['.agents/skills', '.claude/skills']) {
      assert.deepEqual(readdirSync(join(host, base)).sort(), [...EXPECTED_SKILLS].sort());
      for (const skill of EXPECTED_SKILLS) {
        const installed = join(host, base, skill);
        assert.ok(existsSync(join(installed, 'SKILL.md')), `missing installed ${base}/${skill}/SKILL.md`);
        const refs = join(repo, 'skills', skill, 'references');
        if (existsSync(refs)) {
          assert.deepEqual(readdirSync(join(installed, 'references')).sort(), readdirSync(refs).sort());
        }
        assert.equal(
          readFileSync(join(installed, 'SKILL.md'), 'utf8'),
          readFileSync(join(repo, 'skills', skill, 'SKILL.md'), 'utf8'),
        );
      }
    }

    // Smoke test installed agent-notes scripts from host root
    const noteDir = join(host, '.agents/notes/implemented/process');
    mkdirSync(noteDir, { recursive: true });
    const note = join(noteDir, '2026-12-07-install-check.md');
    writeFileSync(
      note,
      '# Agent Note: Install check\n\nStatus: implemented\n\n## Problem\nValidate installed paths.\n\n## Decision\nRun from the host project.\n\n## Alternatives considered\nRunning from the skill directory targets the wrong notes.\n\n## Consequences\nHost notes are checked.\n',
    );
    const notesScripts = join(host, '.agents/skills/agent-notes/scripts');
    for (const name of ['verify-agent-note-tree', 'verify-agent-note-format', 'verify-archived-agent-notes']) {
      run(host, ['tsx', join(notesScripts, `${name}.ts`)]);
    }
    console.log(`ok: ${mode} multi-skill installation (${EXPECTED_SKILLS.length} skills verified)`);
  }
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
