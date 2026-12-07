/**
 * Generic ratchet (baseline-inventory) engine for AST syntax gates.
 *
 * Records legacy violations predating a rule in a fingerprint inventory
 * (default `.agents/gates/<gate>.baseline.json`) and rejects any new violation.
 * Keying by repository-relative path and AST syntax fingerprint preserves
 * allowances across formatting and comment edits while catching structural
 * changes. Fixing a recorded finding leaves a stale allowance that `--prune`
 * retires. `--init` initializes a baseline strictly once (refuses to overwrite
 * an existing file).
 */

import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, relative, resolve } from 'node:path'
import type * as TsModule from 'typescript'

export type TypeScriptApi = typeof TsModule

const SOURCE_EXTENSIONS = /\.(?:[cm]?[jt]s|[jt]sx)$/u

const DEFAULT_EXCLUDED_PREFIXES = [
  'node_modules/',
  'dist/',
  'build/',
  'out/',
  'coverage/',
  '.next/',
  '.nuxt/',
  '.turbo/',
  'vendor/',
  '.agents/notes/archived/',
  '.agents/skills/',
  '.claude/skills/',
] as const

export type InventoryBaseline = Record<string, Record<string, number>>

export interface InventoryFinding {
  file: string
  fingerprint: string
}

export interface InventoryGate<T extends InventoryFinding> {
  name: string
  defaultBaselinePath: string
  scan: (repoRoot: string, ts: TypeScriptApi, extraExcludes: readonly string[]) => T[]
  rejection: string
  describe: (finding: T) => string
  success: (count: number) => string
}

export interface GateCliOptions {
  root: string
  baselinePath: string
  mode: 'verify' | 'prune' | 'init'
  extraExcludes: string[]
}

/**
 * Resolve the TypeScript compiler API from the host project first, then fallback to this package.
 */
function tryRequireTypeScript(anchor: string): unknown {
  const req = createRequire(anchor)
  try {
    return req('typescript')
  } catch (_notFoundHere) {
    // Absence of typescript at one resolution anchor is expected; caller tries the next anchor.
    return undefined
  }
}

export function loadTypeScript(searchRoot: string): TypeScriptApi {
  const candidates = [
    join(resolve(searchRoot), 'package.json'),
    join(resolve(import.meta.dirname), '..', '..', '..', 'package.json'),
    join(resolve(import.meta.dirname), 'package.json'),
  ]
  let sawUnsupportedVersion: string | null = null
  for (const anchor of candidates) {
    const raw = tryRequireTypeScript(anchor)
    if (raw === undefined) continue
    const mod = raw as Partial<TypeScriptApi> & { default?: Partial<TypeScriptApi>; version?: string }
    const api = (typeof mod.createSourceFile === 'function' ? mod : mod.default) as Partial<TypeScriptApi> | undefined
    if (api && typeof api.createSourceFile === 'function' && api.ScriptTarget !== undefined) {
      return api as TypeScriptApi
    }
    if (typeof mod.version === 'string') {
      sawUnsupportedVersion = mod.version
    }
  }
  if (sawUnsupportedVersion !== null) {
    throw new Error(
      `Loaded typescript@${sawUnsupportedVersion} does not expose the JS Compiler API (createSourceFile). `
      + 'Install TypeScript 5.x or 6.x (e.g. `npm i -D typescript@^6.0.0`) to run AST syntax gates.',
    )
  }
  throw new Error(
    'typescript package (5.x or 6.x) is required for AST syntax gates. '
    + 'Install it as a devDependency in the host repository (e.g. `npm i -D typescript@^6.0.0`).',
  )
}

export function isInventorySource(file: string, extraExcludes: readonly string[] = []): boolean {
  const normalized = file.replaceAll('\\', '/')
  if (!SOURCE_EXTENSIONS.test(normalized)) return false
  for (const prefix of DEFAULT_EXCLUDED_PREFIXES) {
    if (normalized.startsWith(prefix) || normalized.includes(`/${prefix}`)) return false
  }
  for (const raw of extraExcludes) {
    const clean = raw.replaceAll('\\', '/').replace(/^\.\//u, '')
    if (!clean) continue
    if (normalized === clean || normalized.startsWith(clean.endsWith('/') ? clean : `${clean}/`)) return false
  }
  return true
}

/**
 * Hash a node's syntax token texts so whitespace and comment edits keep one identity.
 */
export function syntaxFingerprint(node: TsModule.Node, source: TsModule.SourceFile, ts: TypeScriptApi): string {
  const tokens: string[] = []
  const visit = (child: TsModule.Node): void => {
    if (ts.isJSDoc(child)) return
    if (ts.isToken(child)) tokens.push(child.getText(source))
    else child.getChildren(source).forEach(visit)
  }
  visit(node)
  return createHash('sha256').update(JSON.stringify(tokens)).digest('hex')
}

function walkFilesystemSources(repoRoot: string, extraExcludes: readonly string[]): string[] {
  const results: string[] = []
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === '.git' || entry.name === 'node_modules') continue
      const full = join(dir, entry.name)
      const rel = relative(repoRoot, full).replaceAll('\\', '/')
      if (entry.isSymbolicLink()) continue
      if (entry.isDirectory()) {
        if (DEFAULT_EXCLUDED_PREFIXES.some((p) => `${rel}/`.startsWith(p))) continue
        walk(full)
      } else if (entry.isFile() && isInventorySource(rel, extraExcludes)) {
        results.push(rel)
      }
    }
  }
  walk(repoRoot)
  return results.sort()
}

/**
 * List first-party source files in a Git repository (falls back to filesystem walk outside Git).
 */
function tryGitListFiles(repoRoot: string): string | null {
  try {
    return execFileSync(
      'git',
      ['-c', 'core.quotepath=false', 'ls-files', '--cached', '--others', '--exclude-standard', '-z'],
      { cwd: repoRoot, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, stdio: ['pipe', 'pipe', 'pipe'] },
    )
  } catch (_notGitRepo) {
    // Non-Git directories fall back to filesystem walking in the caller.
    return null
  }
}

export function listInventorySources(
  repoRoot: string,
  name: string,
  extraExcludes: readonly string[] = [],
): string[] {
  const stdout = tryGitListFiles(repoRoot)
  if (stdout === null) {
    return walkFilesystemSources(repoRoot, extraExcludes)
  }

  const gitFiles = [...new Set(
    stdout
      .split('\0')
      .filter(Boolean)
      .map((f) => f.replaceAll('\\', '/'))
      .filter((f) => isInventorySource(f, extraExcludes)),
  )].sort()

  return gitFiles.filter((file) => {
    const stat = lstatSync(resolve(repoRoot, file), { throwIfNoEntry: false })
    if (stat?.isSymbolicLink()) {
      throw new Error(`${name}: source symlink is unsupported: ${file}`)
    }
    return stat?.isFile() === true
  })
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function readInventoryBaseline(
  gateName: string,
  baselineFullPath: string,
  extraExcludes: readonly string[] = [],
): InventoryBaseline {
  if (!existsSync(baselineFullPath)) {
    // Missing baseline defaults to zero-tolerance empty inventory.
    return {}
  }
  const value: unknown = JSON.parse(readFileSync(baselineFullPath, 'utf8'))
  if (!isRecord(value)) throw new Error(`${gateName}: baseline must be a file-to-counts object`)
  const baseline: InventoryBaseline = {}
  for (const [file, counts] of Object.entries(value)) {
    if (
      !isInventorySource(file, extraExcludes)
      || file.startsWith('/')
      || file.includes('\\')
      || file.split('/').includes('..')
      || !isRecord(counts)
      || Object.keys(counts).length === 0
    ) {
      throw new Error(`${gateName}: invalid baseline file: ${file}`)
    }
    const parsed: Record<string, number> = {}
    for (const [fingerprint, count] of Object.entries(counts)) {
      if (!/^[a-f0-9]{64}$/u.test(fingerprint) || typeof count !== 'number' || !Number.isSafeInteger(count) || count <= 0) {
        throw new Error(`${gateName}: invalid baseline count: ${file}:${fingerprint}`)
      }
      parsed[fingerprint] = count
    }
    baseline[file] = parsed
  }
  return baseline
}

export function countInventory(findings: readonly InventoryFinding[]): InventoryBaseline {
  const baseline: InventoryBaseline = {}
  for (const { file, fingerprint } of findings) {
    const counts = baseline[file] ??= {}
    counts[fingerprint] = (counts[fingerprint] ?? 0) + 1
  }
  return Object.fromEntries(
    Object.entries(baseline)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([file, counts]) => [
        file,
        Object.fromEntries(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b))),
      ]),
  )
}

export function verifyInventory<T extends InventoryFinding>(
  gate: InventoryGate<T>,
  options: GateCliOptions,
): number {
  const ts = loadTypeScript(options.root)
  const baselineFullPath = resolve(options.root, options.baselinePath)

  if (options.mode === 'init') {
    if (existsSync(baselineFullPath)) {
      throw new Error(
        `${gate.name}: baseline already exists at ${options.baselinePath}. `
        + 'Refusing to overwrite (G.3 ratchet baselines are strictly shrink-only; use --prune after fixing legacy debt).',
      )
    }
    const findings = gate.scan(options.root, ts, options.extraExcludes)
    mkdirSync(dirname(baselineFullPath), { recursive: true })
    writeFileSync(baselineFullPath, `${JSON.stringify(countInventory(findings), null, 2)}\n`, 'utf8')
    return findings.length
  }

  const baseline = readInventoryBaseline(gate.name, baselineFullPath, options.extraExcludes)
  const findings = gate.scan(options.root, ts, options.extraExcludes)
  const remaining = structuredClone(baseline)
  const added: T[] = []

  for (const finding of findings) {
    const counts = remaining[finding.file]
    const allowance = counts?.[finding.fingerprint] ?? 0
    if (counts !== undefined && allowance > 0) {
      counts[finding.fingerprint] = allowance - 1
    } else {
      added.push(finding)
    }
  }

  if (added.length > 0) {
    throw new Error(
      `${gate.name}: ${gate.rejection}\n`
      + added.map((finding) => `  ${gate.describe(finding)}`).join('\n'),
    )
  }

  const stale = Object.entries(remaining).flatMap(([file, counts]) =>
    Object.entries(counts)
      .filter(([, count]) => count > 0)
      .map(([fingerprint]) => `  ${file} (${fingerprint})`),
  )

  if (stale.length > 0) {
    if (options.mode !== 'prune') {
      throw new Error(
        `${gate.name}: remove retired baseline entries with --prune.\n` + stale.join('\n'),
      )
    }
    writeFileSync(baselineFullPath, `${JSON.stringify(countInventory(findings), null, 2)}\n`, 'utf8')
  }

  return findings.length
}

export function parseGateCliArgs(args: string[], defaultBaselinePath: string, defaultRoot = process.cwd()): GateCliOptions {
  let root = resolve(defaultRoot)
  let baselinePath = defaultBaselinePath
  let mode: 'verify' | 'prune' | 'init' = 'verify'
  const extraExcludes: string[] = []

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i]
    if (arg === '--prune') {
      if (mode !== 'verify') throw new Error('cannot combine --prune with --init')
      mode = 'prune'
    } else if (arg === '--init') {
      if (mode !== 'verify') throw new Error('cannot combine --init with --prune')
      mode = 'init'
    } else if (arg === '--root') {
      const next = args[i + 1]
      if (!next) throw new Error('--root requires a directory path')
      root = resolve(next)
      i += 1
    } else if (arg === '--baseline') {
      const next = args[i + 1]
      if (!next) throw new Error('--baseline requires a file path')
      baselinePath = next
      i += 1
    } else if (arg === '--exclude') {
      const next = args[i + 1]
      if (!next) throw new Error('--exclude requires a path prefix')
      extraExcludes.push(next)
      i += 1
    } else {
      throw new Error(`unknown argument: ${arg}`)
    }
  }

  return { root, baselinePath, mode, extraExcludes }
}

export function runInventoryGate<T extends InventoryFinding>(gate: InventoryGate<T>): void {
  try {
    const options = parseGateCliArgs(process.argv.slice(2), gate.defaultBaselinePath)
    const count = verifyInventory(gate, options)
    if (options.mode === 'init') {
      console.log(`${gate.name}: initialized baseline at ${options.baselinePath} with ${String(count)} existing item(s).`)
    } else {
      console.log(gate.success(count))
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exitCode = 1
  }
}
