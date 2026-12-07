import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const gatesDir = join(repoRoot, 'skills/pre-push-gates/scripts');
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

function createRepo() {
  const dir = mkdtempSync(join(tmpdir(), 'gates-test-'));
  git(dir, ['init', '-b', 'main']);
  mkdirSync(join(dir, 'src'), { recursive: true });
  return dir;
}

function runGate(script, cwd, args = []) {
  return execFileSync(nodeBin, [join(gatesDir, script), ...args], {
    cwd,
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'pipe'],
  });
}

test('verify-empty-catch: accepts compliant empty catch, rejects broken ones, supports ratchet init/prune', () => {
  const dir = createRepo();
  try {
    // 1. Compliant code passes with zero baseline
    writeFileSync(
      join(dir, 'src/clean.ts'),
      `export function cleanup(fn: () => void) {
  try {
    fn()
  } catch (_cleanupFailed) {
    // Temporary file cleanup is best-effort and holds no state.
  }
}
`,
      'utf8',
    );
    assert.match(runGate('verify-empty-catch.ts', dir), /ok \(0 legacy/);

    // 2. Legacy violations fail before --init
    writeFileSync(
      join(dir, 'src/legacy.ts'),
      `export function bad(a: () => void, b: () => void) {
  try {
    a()
    b()
  } catch {}
}
`,
      'utf8',
    );
    assert.throws(
      () => runGate('verify-empty-catch.ts', dir),
      (err) => err.status === 1 && /unnamed, unexplained, wide-try/.test(String(err.stderr)),
    );

    // 3. --init records legacy debt; verify passes immediately
    assert.match(runGate('verify-empty-catch.ts', dir, ['--init']), /initialized baseline.*1 existing/);
    assert.ok(existsSync(join(dir, '.agents/gates/empty-catch.baseline.json')));
    assert.match(runGate('verify-empty-catch.ts', dir), /ok \(1 legacy/);

    // 4. --init refuses to overwrite existing baseline
    assert.throws(
      () => runGate('verify-empty-catch.ts', dir, ['--init']),
      (err) => err.status === 1 && /already exists/.test(String(err.stderr)),
    );

    // 5. Formatting & comment edits in legacy file keep fingerprint stable
    writeFileSync(
      join(dir, 'src/legacy.ts'),
      `// Added leading comment shifting line numbers\n\nexport function bad(a: () => void, b: () => void) {\n  try {\n    a()\n    b()\n  } catch {}\n}\n`,
      'utf8',
    );
    assert.match(runGate('verify-empty-catch.ts', dir), /ok \(1 legacy/);

    // 6. New violation is still rejected
    writeFileSync(join(dir, 'src/new.ts'), 'try { doWork() } catch (_) {}\n', 'utf8');
    assert.throws(
      () => runGate('verify-empty-catch.ts', dir),
      (err) => err.status === 1 && /src\/new\.ts:1 \(unnamed, unexplained\)/.test(String(err.stderr)),
    );
    unlinkSync(join(dir, 'src/new.ts'));
    assert.equal(existsSync(join(dir, 'src/new.ts')), false);

    // 7. Fixing legacy debt requires --prune and shrinks baseline to empty
    writeFileSync(join(dir, 'src/legacy.ts'), 'export const fixed = true\n', 'utf8');
    assert.throws(
      () => runGate('verify-empty-catch.ts', dir),
      (err) => err.status === 1 && /--prune/.test(String(err.stderr)),
    );
    assert.match(runGate('verify-empty-catch.ts', dir, ['--prune']), /ok \(0 legacy/);
    assert.deepEqual(JSON.parse(readFileSync(join(dir, '.agents/gates/empty-catch.baseline.json'), 'utf8')), {});
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('verify-no-nested-ternary: rejects nested ternary, allows flat ternary and function-body ternary', () => {
  const dir = createRepo();
  try {
    writeFileSync(
      join(dir, 'src/ok.ts'),
      `export const flat = (ok: boolean) => ok ? 'yes' : 'no'
export const deferred = (flag: boolean) => flag ? (() => (Math.random() > 0.5 ? 1 : 2)) : (() => 0)
`,
      'utf8',
    );
    assert.match(runGate('verify-no-nested-ternary.ts', dir), /ok \(0 legacy/);

    writeFileSync(
      join(dir, 'src/nested.ts'),
      `export const label = (s: string) => s === 'a' ? 'A' : s === 'b' ? 'B' : 'C'\n`,
      'utf8',
    );
    assert.throws(
      () => runGate('verify-no-nested-ternary.ts', dir),
      (err) => err.status === 1 && /src\/nested\.ts:1/.test(String(err.stderr)),
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('verify-no-unknown-casts: rejects as unknown, <unknown>, and union with unknown', () => {
  const dir = createRepo();
  try {
    writeFileSync(join(dir, 'src/ok.ts'), 'export const value: unknown = 1\n', 'utf8');
    assert.match(runGate('verify-no-unknown-casts.ts', dir), /ok \(0 legacy/);

    writeFileSync(
      join(dir, 'src/casts.ts'),
      `export const a = (1 as unknown) as string
export const b = <unknown>2
export const c = 3 as (string | unknown)
`,
      'utf8',
    );
    assert.throws(
      () => runGate('verify-no-unknown-casts.ts', dir),
      (err) => {
        const stderr = String(err.stderr);
        return err.status === 1
          && stderr.includes('src/casts.ts:1')
          && stderr.includes('src/casts.ts:2')
          && stderr.includes('src/casts.ts:3');
      },
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
