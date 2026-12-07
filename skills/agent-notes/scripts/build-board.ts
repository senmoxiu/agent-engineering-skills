#!/usr/bin/env node

import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const templatePath = resolve(__dirname, '../assets/agent-notes-board.html');
const args = process.argv.slice(2);

if (!existsSync(templatePath)) {
  console.error(`❌ Template not found at: ${templatePath}`);
  process.exit(1);
}

const isInitMode = args.includes('--init');
const isServeMode = args.includes('--serve');
const isForce = args.includes('--force') || args.includes('-f');
const isMetadataOnly = args.includes('--metadata-only');

function readFlagValue(flag: string): string | undefined {
  const idx = args.indexOf(flag);
  if (idx === -1) return undefined;
  return args[idx + 1];
}

const portFlag = readFlagValue('--port');
const titleFlag = readFlagValue('--title');
const flagValueIndices = new Set<number>();
for (const flag of ['--port', '--title']) {
  const idx = args.indexOf(flag);
  if (idx !== -1) {
    flagValueIndices.add(idx);
    flagValueIndices.add(idx + 1);
  }
}
const cleanArgs = args.filter((a: string, i: number) => !a.startsWith('--') && !a.startsWith('-') && !flagValueIndices.has(i));

const LIFECYCLES = ['implemented', 'proposed', 'rejected', 'archived'] as const;
const SKIP_SUBREPO_DIRS = new Set([
  'node_modules', '.git', 'dist', 'build', 'out', 'coverage',
  '.next', '.nuxt', '.turbo', 'vendor', '__pycache__', '.venv', 'venv', 'target',
]);
const MAX_SUBREPO_DEPTH = 4;

interface DiscoveredNoteRoot {
  repoPrefix: string;
  notesDir: string;
}

interface ParsedBoardNote {
  id: string;
  repo: string;
  relPath: string;
  notePath: string;
  slug: string;
  lifecycle: string;
  cls: string;
  date: string;
  title: string;
  status: string;
  problem: string;
  decision: string;
  alternatives: string;
  consequences: string;
  outLinks: string[];
  rawBody: string;
}

function checkTargetSafety(targetPath: string): void {
  if (existsSync(targetPath) && !isForce) {
    let existing = '';
    try {
      existing = readFileSync(targetPath, 'utf8');
    } catch (_unreadable) {
      // Unreadable existing file is treated as non-board and blocked unless --force is passed.
      return;
    }
    const isBoard = existing.includes('generator" content="agent-notes-board"') || existing.includes('id="brand-project-title"');
    if (!isBoard) {
      console.error(`❌ 错误：目标文件已存在 (${targetPath}) 且并非看板生成文件！`);
      console.error('💡 为防止意外覆盖已有项目页面（如 Vite/React/Vue 项目的 index.html），请指定其他输出路径或传入 --force 确认覆盖。');
      process.exit(1);
    }
  }
}

/** Blank out fenced code-block lines so `## ` headings and [](.md) links inside them are never parsed as note structure. */
function stripFencedBlocks(raw: string): string {
  let inFence = false;
  return raw
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => {
      if (/^\s{0,3}```/.test(l)) {
        inFence = !inFence;
        return '';
      }
      return inFence ? '' : l;
    })
    .join('\n');
}

function resolvePosixPath(baseFile: string, href: string): string {
  const cleanHref = href.split('#')[0].split('?')[0].trim();
  if (!cleanHref || /^(?:[a-z][a-z\d+.-]*:|\/)/i.test(cleanHref)) return '';
  const segs = baseFile.split('/').slice(0, -1);
  for (const part of cleanHref.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (segs.length === 0) return '';
      segs.pop();
    } else {
      segs.push(part);
    }
  }
  return segs.join('/').replace(/\.zh\.md$/, '.md');
}

function isDirectNotesDir(dir: string): boolean {
  return LIFECYCLES.some((lc) => existsSync(join(dir, lc)));
}

function discoverNoteRoots(rootDir: string): DiscoveredNoteRoot[] {
  if (isDirectNotesDir(rootDir)) {
    return [{ repoPrefix: '', notesDir: rootDir }];
  }

  const found: DiscoveredNoteRoot[] = [];
  const search = (currentDir: string, relPrefix: string, depth: number): void => {
    const candidate = join(currentDir, '.agents', 'notes');
    if (existsSync(candidate)) {
      found.push({ repoPrefix: relPrefix, notesDir: candidate });
    }
    if (depth >= MAX_SUBREPO_DEPTH) return;

    for (const entry of readdirSync(currentDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      if (entry.name.startsWith('.') || SKIP_SUBREPO_DIRS.has(entry.name)) continue;
      const nextPrefix = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
      search(join(currentDir, entry.name), nextPrefix, depth + 1);
    }
  };

  search(rootDir, '', 0);
  return found;
}

function parseNoteContent(
  raw: string,
  relPath: string,
  slugToId: Map<string, string>,
  meta: { repo: string; id: string; notePath: string },
): ParsedBoardNote {
  const parseable = stripFencedBlocks(raw);
  const { repo, id, notePath } = meta;
  const slug = relPath.split('/').pop()!.replace(/\.md$/, '');
  const parts = relPath.split('/');
  const lifecycle = parts[0];
  const cls = parts[1] || 'architecture';

  let title = slug;
  const status = lifecycle;
  let date = '';

  const dMatch = /^(\d{4}-\d{2}-\d{2})/.exec(slug);
  if (dMatch) date = dMatch[1];

  const h1Match = /^# Agent Note[^:：]*[:：]\s*(.*)$/m.exec(parseable);
  if (h1Match) title = h1Match[1].trim();

  function extractSection(secNamePattern: string): string {
    const re = new RegExp(`^## (?:${secNamePattern})(?:[（(][^\\n]*[)）])?\\s*\\n+([\\s\\S]*?)(?=^## |(?![\\s\\S]))`, 'm');
    const m = re.exec(parseable);
    return m ? m[1].trim() : '';
  }

  const problem = extractSection('Problem|问题');
  const decision = extractSection('Decision|Proposal|决策|决定|方案|提案|提议');
  const alternatives = extractSection('Alternatives considered|曾考虑的替代方案|曾考虑的备选|已考虑的替代方案|备选方案|替代方案|备选|其他做法');
  const consequences = extractSection('Consequences|后果|影响|结果|结果与代价|影响与验证|后果与边界');

  const links: string[] = [];
  for (const m of parseable.matchAll(/\]\(([^)]+\.md(?:#[^)]*)?)\)/g)) {
    let targetHref = m[1].split('#')[0].trim();
    if (targetHref.includes('://')) continue;
    targetHref = targetHref.replace(/\.zh\.md$/, '.md');

    let finalTarget = '';
    const crossPath = resolvePosixPath(notePath, targetHref);
    if (crossPath && slugToId.has(`path:${crossPath}`)) {
      finalTarget = slugToId.get(`path:${crossPath}`)!;
    }

    if (!finalTarget) {
      const segs = `${lifecycle}/${cls}/${targetHref}`.split('/');
      const resolved: string[] = [];
      for (const s of segs) {
        if (!s || s === '.') continue;
        if (s === '..') resolved.pop();
        else resolved.push(s);
      }
      const cleanTarget = resolved.join('/');
      const scopedTarget = repo ? `${repo}::${cleanTarget}` : cleanTarget;
      const targetSlug = targetHref.split('/').pop()!.replace(/\.md$/, '');
      const scopedSlug = repo ? `${repo}::slug:${targetSlug}` : targetSlug;

      if (slugToId.has(scopedTarget)) {
        finalTarget = slugToId.get(scopedTarget)!;
      } else if (slugToId.has(scopedSlug)) {
        finalTarget = slugToId.get(scopedSlug)!;
      } else if (!repo && slugToId.has(cleanTarget)) {
        finalTarget = slugToId.get(cleanTarget)!;
      } else if (!repo && slugToId.has(targetSlug)) {
        finalTarget = slugToId.get(targetSlug)!;
      }
    }

    if (finalTarget && finalTarget !== id) {
      links.push(finalTarget);
    }
  }

  return {
    id,
    repo,
    relPath,
    notePath,
    slug,
    lifecycle,
    cls,
    date,
    title,
    status,
    problem,
    decision,
    alternatives,
    consequences,
    outLinks: [...new Set(links)],
    rawBody: raw,
  };
}

function collectAllNotes(rootDir: string): { notes: ParsedBoardNote[]; repos: string[] } {
  const roots = discoverNoteRoots(rootDir);
  const multiRepo = roots.length > 1 || (roots.length === 1 && roots[0].repoPrefix !== '');
  const rootLabel = basename(rootDir) || 'root';

  const rawEntries: Array<{ repo: string; relPath: string; id: string; notePath: string; fullPath: string }> = [];
  const repoSet = new Set<string>();

  for (const rootInfo of roots) {
    const repoName = multiRepo ? (rootInfo.repoPrefix || rootLabel) : '';
    if (repoName) repoSet.add(repoName);
    const noteFiles = new Map<string, string>();

    const scan = (currentDir: string): void => {
      for (const entry of readdirSync(currentDir, { withFileTypes: true })) {
        if (entry.name.startsWith('.')) continue;
        const fullPath = join(currentDir, entry.name);
        if (entry.isDirectory()) {
          scan(fullPath);
        } else if (entry.isFile() && entry.name.endsWith('.md')) {
          const isZh = entry.name.endsWith('.zh.md');
          const relPath = relative(rootInfo.notesDir, fullPath).replace(/\\/g, '/');
          const cleanRel = isZh ? relPath.replace(/\.zh\.md$/, '.md') : relPath;
          const parts = cleanRel.split('/');
          if (parts.length >= 3 && (LIFECYCLES as readonly string[]).includes(parts[0])) {
            if (!noteFiles.has(cleanRel) || isZh) {
              noteFiles.set(cleanRel, fullPath);
            }
          }
        }
      }
    };

    scan(rootInfo.notesDir);
    for (const [cleanRel, fullPath] of noteFiles.entries()) {
      const id = repoName ? `${repoName}::${cleanRel}` : cleanRel;
      const notePath = rootInfo.repoPrefix
        ? `${rootInfo.repoPrefix}/.agents/notes/${cleanRel}`
        : `.agents/notes/${cleanRel}`;
      rawEntries.push({ repo: repoName, relPath: cleanRel, id, notePath, fullPath });
    }
  }

  const slugToId = new Map<string, string>();
  for (const item of rawEntries) {
    const slug = item.relPath.split('/').pop()!.replace(/\.md$/, '');
    slugToId.set(`path:${item.notePath}`, item.id);
    if (item.repo) {
      slugToId.set(`${item.repo}::${item.relPath}`, item.id);
      slugToId.set(`${item.repo}::slug:${slug}`, item.id);
    } else {
      slugToId.set(item.relPath, item.id);
      slugToId.set(slug, item.id);
    }
  }

  const notes: ParsedBoardNote[] = [];
  for (const item of rawEntries) {
    try {
      const raw = readFileSync(item.fullPath, 'utf8');
      notes.push(parseNoteContent(raw, item.relPath, slugToId, {
        repo: item.repo,
        id: item.id,
        notePath: item.notePath,
      }));
    } catch (err) {
      console.warn(`⚠️ Error reading ${item.notePath}:`, err);
    }
  }

  return { notes, repos: [...repoSet].sort() };
}

if (isInitMode) {
  const targetPath = cleanArgs[0] ? resolve(cleanArgs[0]) : resolve(process.cwd(), 'board.html');
  const projectName = titleFlag || cleanArgs[1] || '工程决策看板';

  checkTargetSafety(targetPath);

  let template = readFileSync(templatePath, 'utf8');
  template = template.replace('id="brand-project-title">工程决策看板<', () => `id="brand-project-title">${projectName}<`);

  writeFileSync(targetPath, template, 'utf8');
  console.log(`✅ [日常开发模式] 轻量看板已生成: ${targetPath}`);
  console.log('💡 用浏览器打开后，点击「连接本地目录」选择单仓 .agents/notes 或含多个子仓库的父目录即可自动发现并热刷新！');
  process.exit(0);
}

if (isServeMode) {
  const watchRoot = cleanArgs[0] ? resolve(cleanArgs[0]) : process.cwd();
  const projectName = titleFlag || cleanArgs[1] || `${basename(watchRoot) || '工程'}决策看板`;
  const port = portFlag !== undefined ? Number(portFlag) : 4173;

  if (!existsSync(watchRoot)) {
    console.error(`❌ Target directory not found at: ${watchRoot}`);
    process.exit(1);
  }
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    console.error(`❌ Invalid --port value: ${String(portFlag)}`);
    process.exit(1);
  }

  const server = createServer((req, res) => {
    const urlPath = (req.url || '/').split('?')[0];
    if (urlPath === '/api/notes') {
      const { notes, repos } = collectAllNotes(watchRoot);
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(JSON.stringify({ repos, notes, generatedAt: Date.now() }));
      return;
    }
    if (urlPath === '/' || urlPath === '/index.html') {
      let html = readFileSync(templatePath, 'utf8');
      html = html.replace('id="brand-project-title">工程决策看板<', () => `id="brand-project-title">${projectName}<`);
      html = html.replace('window.__LIVE_API__ = null;', () => "window.__LIVE_API__ = '/api/notes';");
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(html);
      return;
    }
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  });

  server.listen(port, '127.0.0.1', () => {
    const addr = server.address();
    const actualPort = typeof addr === 'object' && addr !== null ? addr.port : port;
    const { notes, repos } = collectAllNotes(watchRoot);
    const scopeSummary = repos.length > 0 ? `${repos.length} 个仓库 (${repos.join(', ')})，共 ${notes.length} 篇` : `${notes.length} 篇`;
    console.log(`🚀 [本地实时服务] http://127.0.0.1:${actualPort}`);
    console.log(`📂 监控目录: ${watchRoot}（${scopeSummary}）`);
    console.log('💡 浏览器打开即实时读取磁盘最新笔记，无需手工授权目录；按 Ctrl+C 停止服务。');
  });
} else {
  // 打包模式：支持传入单个 .agents/notes、单仓根目录，或包含多个子仓库的父目录
  const inputDir = cleanArgs[0] ? resolve(cleanArgs[0]) : resolve(process.cwd(), '.agents/notes');
  const outputPath = cleanArgs[1] ? resolve(cleanArgs[1]) : resolve(process.cwd(), 'demo.html');
  const projectName = titleFlag || cleanArgs[2] || '工程决策看板';

  checkTargetSafety(outputPath);

  if (!existsSync(inputDir)) {
    console.error(`❌ Target directory not found at: ${inputDir}`);
    process.exit(1);
  }

  console.log(`🔍 [打包模式] 正在扫描目录: ${inputDir}`);
  const { notes, repos } = collectAllNotes(inputDir);
  if (repos.length > 0) {
    console.log(`✅ 发现 ${repos.length} 个仓库 (${repos.join(', ')})，共 ${notes.length} 篇有效 Agent Notes。`);
  } else {
    console.log(`✅ 解析完成，共发现 ${notes.length} 篇有效 Agent Notes。`);
  }

  if (isMetadataOnly) {
    console.log('🔒 [安全脱敏] 启用 --metadata-only 模式，已剥离所有笔记的具体正文和详细论证，仅保留决策元数据与关联拓扑。');
    for (const n of notes) {
      n.problem = '[正文已脱敏]';
      n.decision = '[正文已脱敏]';
      n.alternatives = '';
      n.consequences = '';
      n.rawBody = `# Agent Note: ${n.title}\n\nStatus: ${n.status}\n\n<!-- content redacted for public demo -->`;
    }
  } else {
    console.log('⚠️ [安全提示] 正在生成包含完整正文的数据包。如需对外公开发布且避免泄露内部决策细节，请添加 --metadata-only 参数。');
  }

  let template = readFileSync(templatePath, 'utf8');
  template = template.replace('id="brand-project-title">工程决策看板<', () => `id="brand-project-title">${projectName}<`);

  const jsonSafe = JSON.stringify(notes).replace(/</g, '\\u003c');
  template = template.replace(
    'window.__INLINE_DATA__ = null;',
    () => `window.__INLINE_DATA__ = ${jsonSafe};`,
  );

  writeFileSync(outputPath, template, 'utf8');
  console.log(`🎉 [打包完成] 看板已生成: ${outputPath}`);
  console.log(`💡 该文件内置了 ${notes.length} 篇笔记数据，可脱机分发、离线演示或部署至 GitHub Pages。`);
}
