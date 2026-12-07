import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const scriptsDir = join(repoRoot, 'skills/agent-notes/scripts');
const nodeBin = process.execPath;

function runNoteScript(script, cwd, args = [], expectOk = true) {
  try {
    const out = execFileSync(nodeBin, [join(scriptsDir, script), ...args], {
      cwd,
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    assert.equal(expectOk, true, `${script} was expected to fail but succeeded`);
    return out.trim();
  } catch (err) {
    assert.equal(expectOk, false, `${script} failed unexpectedly: ${String(err.stderr || err.stdout)}`);
    return String(err.stderr || err.stdout).trim();
  }
}

test('agent-notes end-to-end: tree, format, negative checks, CRLF archive, seal tampering, and board', () => {
  const host = mkdtempSync(join(tmpdir(), 'agent-notes-e2e-'));
  try {
    const implDir = join(host, '.agents/notes/implemented/architecture');
    mkdirSync(implDir, { recursive: true });
    const note1 = join(implDir, '2026-12-07-sample-crlf.md');
    const note2 = join(implDir, '2026-12-07-successor.md');

    writeFileSync(
      note1,
      '# Agent Note: Sample CRLF\r\n\r\nStatus: implemented\r\n\r\n## Problem\r\nLegacy issue.\r\n\r\n## Decision\r\nUse clean design.\r\n\r\n## Alternatives considered\r\n- **Do nothing** — simpler, but fails under load.\r\n\r\n## Consequences\r\n- Clear module boundary.\r\n',
      'utf8',
    );
    writeFileSync(
      note2,
      '# Agent Note: Successor Decision\n\nStatus: implemented\n\n## Problem\nSupersede legacy approach.\n\n## Decision\nUse unified architecture.\n\n## Alternatives considered\n- **Keep legacy** — high maintenance burden.\n\n## Consequences\n- Reduced complexity.\n',
      'utf8',
    );

    assert.match(runNoteScript('verify-agent-note-tree.ts', host), /ok: 2 note\(s\)/);
    assert.match(runNoteScript('verify-agent-note-format.ts', host), /ok: 2 note\(s\)/);
    assert.match(runNoteScript('verify-archived-agent-notes.ts', host), /ok: 0 archived/);

    // Negative control: proposal heading inside implemented must fail
    writeFileSync(note2, readFileSync(note2, 'utf8').replace('## Decision', '## Proposal'), 'utf8');
    assert.match(runNoteScript('verify-agent-note-format.ts', host, [], false), /missing one of/);
    writeFileSync(note2, readFileSync(note2, 'utf8').replace('## Proposal', '## Decision'), 'utf8');

    // Archive CRLF note and verify seal + successor cross-link
    runNoteScript('archive-agent-note.ts', host, [note1, '--superseded-by', note2]);
    const archivedPath = join(host, '.agents/notes/archived/architecture/2026-12-07-sample-crlf.md');
    assert.ok(existsSync(archivedPath));
    assert.match(readFileSync(note2, 'utf8'), /历史快照：Sample CRLF/);
    assert.match(runNoteScript('verify-archived-agent-notes.ts', host), /ok: 1 archived note\(s\) verified, 1 seal\(s\)/);

    // Negative control: modifying sealed archived note must fail
    writeFileSync(archivedPath, `${readFileSync(archivedPath, 'utf8')}\ntampered\n`, 'utf8');
    assert.match(runNoteScript('verify-archived-agent-notes.ts', host, [], false), /seal mismatch/);

    // Board init & bundle
    runNoteScript('build-board.ts', host, ['--init', 'board.html', 'Test Board']);
    assert.match(readFileSync(join(host, 'board.html'), 'utf8'), /Test Board/);
    runNoteScript('build-board.ts', host, ['--bundle', '.agents/notes', 'demo.html', 'Test Board']);
    assert.match(readFileSync(join(host, 'demo.html'), 'utf8'), /Successor Decision/);
  } finally {
    rmSync(host, { recursive: true, force: true });
  }
});
