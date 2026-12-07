import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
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

test('build-board auto-discovers sub-repo .agents/notes, isolates same-slug links, and validates HTML script syntax', () => {
  const workspace = mkdtempSync(join(tmpdir(), 'agent-notes-multi-'));
  try {
    // Sub-repo A: two notes with same-repo link + Chinese section headings
    const repoADir = join(workspace, 'repo-a/.agents/notes/implemented/architecture');
    mkdirSync(repoADir, { recursive: true });
    writeFileSync(
      join(repoADir, '2026-12-01-core.md'),
      '# Agent Note: Repo A Core\n\nStatus: implemented\n\n## 问题\nA 背景。\n\n## 决策\nA 决定。\n\n## 备选方案\n- 方案 X：淘汰。\n\n## 后果\nA 后果。\n',
      'utf8',
    );
    writeFileSync(
      join(repoADir, '2026-12-02-follow.md'),
      '# Agent Note: Repo A Follow\n\nStatus: implemented\n\n## Problem\nSee [core](2026-12-01-core.md).\n\n## Decision\nFollow A.\n\n## Alternatives considered\nNone.\n\n## Consequences\nLinked inside repo-a.\n',
      'utf8',
    );

    // Sub-repo B: intentionally reuses exact same filename `2026-12-01-core.md`
    const repoBDir = join(workspace, 'packages/repo-b/.agents/notes/implemented/architecture');
    mkdirSync(repoBDir, { recursive: true });
    writeFileSync(
      join(repoBDir, '2026-12-01-core.md'),
      '# Agent Note: Repo B Core\n\nStatus: implemented\n\n## Problem\nB problem.\n\n## Decision\nB decision.\n\n## Alternatives considered\nNone.\n\n## Consequences\nB consequences.\n',
      'utf8',
    );

    // Root repo note linking across repositories via relative markdown path
    const rootNotesDir = join(workspace, '.agents/notes/implemented/process');
    mkdirSync(rootNotesDir, { recursive: true });
    writeFileSync(
      join(rootNotesDir, '2026-12-03-cross-link.md'),
      '# Agent Note: Cross Repo Link\n\nStatus: implemented\n\n## Problem\nCoordinate repos.\n\n## Decision\nLink [Repo A Core](../../../../repo-a/.agents/notes/implemented/architecture/2026-12-01-core.md).\n\n## Alternatives considered\nNone.\n\n## Consequences\nCross-repo lineage works.\n',
      'utf8',
    );

    // Noise under node_modules must be skipped
    const noiseDir = join(workspace, 'node_modules/fake-pkg/.agents/notes/implemented/process');
    mkdirSync(noiseDir, { recursive: true });
    writeFileSync(
      join(noiseDir, '2026-12-01-noise.md'),
      '# Agent Note: Should Ignore\n\nStatus: implemented\n\n## Problem\nNoise.\n\n## Decision\nNoise.\n\n## Alternatives considered\nNone.\n\n## Consequences\nNoise.\n',
      'utf8',
    );

    const outHtml = join(workspace, 'multi-board.html');
    const stdout = runNoteScript('build-board.ts', workspace, ['--bundle', workspace, outHtml, '多仓看板']);
    assert.match(stdout, /发现 3 个仓库/);
    assert.match(stdout, /共 4 篇有效 Agent Notes/);

    const html = readFileSync(outHtml, 'utf8');
    const inlineMatch = /window\.__INLINE_DATA__ = (\[[\s\S]*?\]);/.exec(html);
    assert.ok(inlineMatch, 'missing embedded __INLINE_DATA__');
    const data = JSON.parse(inlineMatch[1]);

    assert.equal(data.length, 4);
    assert.ok(!data.some((n) => n.title === 'Should Ignore'), 'node_modules note must be ignored');

    const aCore = data.find((n) => n.id === 'repo-a::implemented/architecture/2026-12-01-core.md');
    const aFollow = data.find((n) => n.id === 'repo-a::implemented/architecture/2026-12-02-follow.md');
    const bCore = data.find((n) => n.id === 'packages/repo-b::implemented/architecture/2026-12-01-core.md');
    const rootCross = data.find((n) => n.title === 'Cross Repo Link');
    assert.ok(aCore && aFollow && bCore && rootCross, 'expected namespaced ids for all repos');
    assert.equal(aCore.repo, 'repo-a');
    assert.equal(aCore.notePath, 'repo-a/.agents/notes/implemented/architecture/2026-12-01-core.md');
    assert.equal(aCore.decision, 'A 决定。');
    assert.equal(aCore.alternatives, '- 方案 X：淘汰。');
    assert.equal(bCore.repo, 'packages/repo-b');
    assert.deepEqual(aFollow.outLinks, ['repo-a::implemented/architecture/2026-12-01-core.md']);
    assert.deepEqual(rootCross.outLinks, ['repo-a::implemented/architecture/2026-12-01-core.md']);

    // Verify browser-side <script> in board HTML has valid JS syntax
    const scriptMatch = /<script>\s*'use strict';([\s\S]*?)<\/script>/.exec(html);
    assert.ok(scriptMatch, 'missing main board script block');
    new Function(scriptMatch[1]);
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
});

test('build-board --serve streams live disk updates without restarting', async () => {
  const workspace = mkdtempSync(join(tmpdir(), 'agent-notes-serve-'));
  const child = spawn(nodeBin, [join(scriptsDir, 'build-board.ts'), '--serve', workspace, '--port', '0', '--title', '实时测试看板'], {
    cwd: workspace,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  try {
    const repoDir = join(workspace, 'svc-a/.agents/notes/implemented/feature');
    mkdirSync(repoDir, { recursive: true });
    writeFileSync(
      join(repoDir, '2026-12-07-initial.md'),
      '# Agent Note: Initial Note\n\nStatus: implemented\n\n## Problem\nInitial.\n\n## Decision\nDone.\n\n## Alternatives considered\nNone.\n\n## Consequences\nOk.\n',
      'utf8',
    );

    const baseUrl = await new Promise((resolveUrl, rejectUrl) => {
      let buf = '';
      const timer = setTimeout(() => rejectUrl(new Error(`server startup timeout: ${buf}`)), 8000);
      child.stdout.on('data', (chunk) => {
        buf += chunk.toString('utf8');
        const m = /http:\/\/127\.0\.0\.1:\d+/.exec(buf);
        if (m) {
          clearTimeout(timer);
          resolveUrl(m[0]);
        }
      });
      child.stderr.on('data', (chunk) => { buf += chunk.toString('utf8'); });
      child.on('exit', (code) => {
        clearTimeout(timer);
        rejectUrl(new Error(`server exited early (${code}): ${buf}`));
      });
    });

    const pageRes = await fetch(`${baseUrl}/`);
    assert.equal(pageRes.status, 200);
    const pageHtml = await pageRes.text();
    assert.match(pageHtml, /实时测试看板/);
    assert.match(pageHtml, /window\.__LIVE_API__ = '\/api\/notes';/);

    const api1 = await (await fetch(`${baseUrl}/api/notes`)).json();
    assert.equal(api1.notes.length, 1);
    assert.equal(api1.notes[0].title, 'Initial Note');

    // Write a brand-new note on disk while server is running
    writeFileSync(
      join(repoDir, '2026-12-07-added-live.md'),
      '# Agent Note: Live Added Note\n\nStatus: implemented\n\n## Problem\nAdded live.\n\n## Decision\nAppears immediately.\n\n## Alternatives considered\nNone.\n\n## Consequences\nAuto updated.\n',
      'utf8',
    );

    const api2 = await (await fetch(`${baseUrl}/api/notes`)).json();
    assert.equal(api2.notes.length, 2);
    assert.ok(api2.notes.some((n) => n.title === 'Live Added Note'));
  } finally {
    child.kill();
    rmSync(workspace, { recursive: true, force: true });
  }
});
