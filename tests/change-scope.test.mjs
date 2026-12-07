import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const scriptPath = join(repoRoot, 'skills/code-review/scripts/change-scope.ts');
const nodeBin = process.execPath;

function git(cwd, args) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'Test',
      GIT_AUTHOR_EMAIL: 'test@example.com',
      GIT_COMMITTER_NAME: 'Test',
      GIT_COMMITTER_EMAIL: 'test@example.com',
    },
  }).trim();
}

function runChangeScope(cwd, args) {
  return execFileSync(nodeBin, [scriptPath, ...args], {
    cwd,
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'pipe'],
  });
}

function createFixtureRepo() {
  const dir = mkdtempSync(join(tmpdir(), 'change-scope-test-'));
  git(dir, ['init', '-b', 'main']);
  writeFileSync(join(dir, 'README.md'), '# demo\n', 'utf8');
  mkdirSync(join(dir, 'src'), { recursive: true });
  writeFileSync(join(dir, 'src/base.ts'), 'export const base = 1;\n', 'utf8');
  git(dir, ['add', '.']);
  git(dir, ['commit', '-m', 'init']);
  return dir;
}

test('reports committed, staged, unstaged, and untracked paths accurately', () => {
  const dir = createFixtureRepo();
  try {
    git(dir, ['checkout', '-b', 'feat/review']);
    writeFileSync(join(dir, 'src/committed.ts'), 'export const a = 1;\n', 'utf8');
    git(dir, ['add', 'src/committed.ts']);
    git(dir, ['commit', '-m', 'add committed file']);

    // Staged change
    writeFileSync(join(dir, 'src/staged.ts'), 'export const b = 2;\n', 'utf8');
    git(dir, ['add', 'src/staged.ts']);

    // Unstaged change
    writeFileSync(join(dir, 'src/base.ts'), 'export const base = 2;\n', 'utf8');

    // Untracked file
    writeFileSync(join(dir, 'src/untracked.ts'), 'export const c = 3;\n', 'utf8');

    const raw = runChangeScope(dir, ['--base', 'main']);
    const report = JSON.parse(raw);

    assert.equal(report.formatVersion, 1);
    assert.equal(report.input.base, 'main');
    assert.equal(report.input.head, 'HEAD');
    assert.equal(report.resolved.baseSha, report.resolved.mergeBaseSha);
    assert.deepEqual(report.paths.committed, ['src/committed.ts']);
    assert.deepEqual(report.paths.staged, ['src/staged.ts']);
    assert.deepEqual(report.paths.unstaged, ['src/base.ts']);
    assert.deepEqual(report.paths.untracked, ['src/untracked.ts']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('supports explicit --head ref distinct from HEAD', () => {
  const dir = createFixtureRepo();
  try {
    git(dir, ['checkout', '-b', 'feat/target']);
    writeFileSync(join(dir, 'src/first.ts'), 'export const first = 1;\n', 'utf8');
    git(dir, ['add', 'src/first.ts']);
    git(dir, ['commit', '-m', 'first']);
    const firstSha = git(dir, ['rev-parse', 'HEAD']);

    writeFileSync(join(dir, 'src/second.ts'), 'export const second = 2;\n', 'utf8');
    git(dir, ['add', 'src/second.ts']);
    git(dir, ['commit', '-m', 'second']);

    const report = JSON.parse(runChangeScope(dir, ['--base', 'main', '--head', firstSha]));
    assert.equal(report.resolved.headSha, firstSha);
    assert.deepEqual(report.paths.committed, ['src/first.ts']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('fails loudly when --base is missing or invalid', () => {
  const dir = createFixtureRepo();
  try {
    assert.throws(
      () => runChangeScope(dir, []),
      (err) => err.status === 1 && /missing required --base/i.test(String(err.stderr)),
    );
    assert.throws(
      () => runChangeScope(dir, ['--base', 'refs/heads/does-not-exist']),
      (err) => err.status === 1 && /does not resolve to a commit/i.test(String(err.stderr)),
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
