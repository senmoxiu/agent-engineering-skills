import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const skillsRoot = join(repoRoot, 'skills');

function stripFences(raw) {
  let inFence = false;
  return raw
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .filter((line) => {
      if (/^\s{0,3}```/.test(line)) {
        inFence = !inFence;
        return false;
      }
      return !inFence;
    })
    .join('\n');
}

test('all skills have valid frontmatter matching directory name and no broken local links', () => {
  const dirs = readdirSync(skillsRoot, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();

  assert.ok(dirs.length >= 11, `expected at least 11 skills, got ${dirs.join(', ')}`);

  for (const name of dirs) {
    assert.ok(!name.startsWith('dsh-'), `skill name must be generic without dsh- prefix: ${name}`);
    const skillPath = join(skillsRoot, name, 'SKILL.md');
    assert.ok(existsSync(skillPath), `missing SKILL.md in skills/${name}`);

    const raw = readFileSync(skillPath, 'utf8');
    const fm = /^---\r?\n([\s\S]*?)\r?\n---/u.exec(raw);
    assert.ok(fm, `missing YAML frontmatter in skills/${name}/SKILL.md`);

    const nameMatch = /^name:\s*(\S+)/m.exec(fm[1]);
    assert.equal(nameMatch?.[1], name, `frontmatter name must match folder name in skills/${name}`);
    assert.match(fm[1], /^description:\s*.+/m, `missing description in skills/${name}`);

    const cleaned = stripFences(raw);
    for (const match of cleaned.matchAll(/\[[^\]]+\]\(([^)]+)\)/g)) {
      const href = match[1].split('#')[0].trim();
      if (!href || href.startsWith('http://') || href.startsWith('https://') || href.startsWith('#')) continue;
      if (href.includes('…') || href.includes('<') || href.startsWith('..')) continue;
      const target = resolve(dirname(skillPath), href);
      assert.ok(existsSync(target), `broken local link in skills/${name}/SKILL.md -> ${href}`);
    }
  }
});
