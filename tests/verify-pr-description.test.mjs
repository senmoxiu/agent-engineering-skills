import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const scriptPath = join(repoRoot, 'skills/pr-description/scripts/verify-pr-description.ts');
const nodeBin = process.execPath;

function runVerify(content, extraArgs = []) {
  const dir = mkdtempSync(join(tmpdir(), 'pr-desc-test-'));
  const file = join(dir, 'pr.md');
  writeFileSync(file, content, 'utf8');
  try {
    return execFileSync(nodeBin, [scriptPath, '--file', file, ...extraArgs], {
      cwd: repoRoot,
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const VALID_LIGHTWEIGHT_PR = `## Motivation

修复 Windows 下 CRLF 换行导致归档脚本匹配失败的问题。

## Changes

- **Interface changes**: None
- **Behavior changes**: 归档脚本在解析头部前先归一 BOM 与 CRLF。
- **Module responsibilities and dependencies**: None

## Testing

**Test design**: Windows CRLF 笔记归档前后对比，改前失败，改后正常封印。

- 本地运行端到端验证通过。
`;

const VALID_WITH_AI_USAGE = `${VALID_LIGHTWEIGHT_PR}
## AI Usage

<!-- ai-declaration:start -->
[![AI-DECLARATION: copilot](https://img.shields.io/badge/䷼%20AI--DECLARATION-copilot-fee2e2?labelColor=fee2e2)](https://ai-declaration.md)

**AI declaration** ([v0.1.2](https://ai-declaration.md/en/0.1.2)): \`copilot\`
<!-- ai-declaration:end -->

| 阶段 | 级别 | AI 参与度 | 决策记录 |
|:--|:--|--:|:--|
| breakdown 问题拆解 | pair 人工引导 | 40% | 作者定位问题，Agent 排查细节。 |
| design 方案设计 | assist 人工主导 | 20% | 作者决定在读取层归一换行。 |
| testing 验收测试 | pair 人工引导 | 40% | 作者要求补 CRLF 回归测试。 |
| implementation 技术实现 | copilot 人工把关 | 60% | Agent 实现并自测，作者审阅 diff。 |
| review 评审处理 | n/a 暂不适用 | — | 尚无已处理评审意见。 |
`;

test('accepts lightweight PR without Issue reference or AI Usage section', () => {
  const out = runVerify(VALID_LIGHTWEIGHT_PR);
  assert.match(out, /ok: PR description verified/);
});

test('accepts PR with valid optional AI Usage section and matching highest level', () => {
  const out = runVerify(VALID_WITH_AI_USAGE, ['--require-ai-usage']);
  assert.match(out, /AI declaration: copilot/);
});

test('rejects missing AI Usage only when --require-ai-usage is set', () => {
  assert.throws(
    () => runVerify(VALID_LIGHTWEIGHT_PR, ['--require-ai-usage']),
    (err) => err.status === 1 && /missing `## AI Usage`/i.test(String(err.stderr)),
  );
});

test('rejects missing required change labels or out-of-order sections', () => {
  const missingLabel = `## Motivation
背景说明。

## Changes
- **Interface changes**: None

## Testing
已运行单元测试。
`;
  assert.throws(
    () => runVerify(missingLabel),
    (err) => err.status === 1 && /Behavior changes/.test(String(err.stderr)),
  );

  const wrongOrder = `## Testing
ok

## Motivation
why

## Changes
- **Interface changes**: None
- **Behavior changes**: None
- **Module responsibilities and dependencies**: None
`;
  assert.throws(
    () => runVerify(wrongOrder),
    (err) => err.status === 1 && /out of order/i.test(String(err.stderr)),
  );
});

test('rejects mismatched AI Usage declared level vs highest stage level', () => {
  const mismatched = VALID_WITH_AI_USAGE.replace('`copilot`', '`pair`');
  assert.throws(
    () => runVerify(mismatched),
    (err) => err.status === 1 && /does not match highest stage level `copilot`/.test(String(err.stderr)),
  );
});
