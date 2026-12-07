/**
 * Reject new nested conditional (ternary) expressions (Core Guideline G.5)
 * while retiring legacy entries recorded in a ratchet baseline.
 *
 * Usage:
 *   npx tsx <skill-dir>/scripts/verify-no-nested-ternary.ts [--init | --prune] [--root <dir>] [--baseline <file>] [--exclude <prefix>]
 */

import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type * as TsModule from 'typescript'
import {
  listInventorySources,
  runInventoryGate,
  type InventoryGate,
  type TypeScriptApi,
} from './baseline-inventory.ts'

export interface NestedConditional {
  file: string
  line: number
  fingerprint: string
}

export function nestingFingerprint(node: TsModule.Node, source: TsModule.SourceFile, ts: TypeScriptApi): string {
  const kinds: number[] = []
  const visit = (child: TsModule.Node): void => {
    if (ts.isJSDoc(child)) return
    if (ts.isToken(child)) kinds.push(child.kind)
    else child.getChildren(source).forEach(visit)
  }
  visit(node)
  return createHash('sha256').update(JSON.stringify(kinds)).digest('hex')
}

function evaluatesLater(parent: TsModule.Node, child: TsModule.Node, ts: TypeScriptApi): boolean {
  if (ts.isFunctionLike(parent) && 'body' in parent && child === parent.body) return true
  if (ts.isPropertyDeclaration(parent) && child === parent.initializer) return true
  return ts.isClassStaticBlockDeclaration(parent)
}

function nestsConditional(node: TsModule.Node, ts: TypeScriptApi): boolean {
  if (ts.isConditionalExpression(node)) return true
  return ts.forEachChild(node, (child) => (evaluatesLater(node, child, ts) ? undefined : nestsConditional(child, ts))) ?? false
}

export function findNestedConditionals(file: string, text: string, ts: TypeScriptApi): NestedConditional[] {
  const normalized = file.replaceAll('\\', '/')
  const source = ts.createSourceFile(normalized, text, ts.ScriptTarget.Latest, true)
  const findings: NestedConditional[] = []

  const visit = (node: TsModule.Node): void => {
    if (
      ts.isConditionalExpression(node)
      && (nestsConditional(node.condition, ts) || nestsConditional(node.whenTrue, ts) || nestsConditional(node.whenFalse, ts))
    ) {
      findings.push({
        file: normalized,
        line: source.getLineAndCharacterOfPosition(node.condition.getStart(source)).line + 1,
        fingerprint: nestingFingerprint(node, source, ts),
      })
    }
    ts.forEachChild(node, visit)
  }

  visit(source)
  return findings
}

export function scanNestedConditionals(
  repoRoot: string,
  ts: TypeScriptApi,
  extraExcludes: readonly string[] = [],
): NestedConditional[] {
  return listInventorySources(repoRoot, 'verify-no-nested-ternary', extraExcludes)
    .flatMap((file) => findNestedConditionals(file, readFileSync(resolve(repoRoot, file), 'utf8'), ts))
}

export const nestedTernaryGate: InventoryGate<NestedConditional> = {
  name: 'verify-no-nested-ternary',
  defaultBaselinePath: '.agents/gates/no-nested-ternary.baseline.json',
  scan: scanNestedConditionals,
  rejection: 'new nested conditional expressions are forbidden (Core Guideline G.5). Use if/switch statements or lookup tables.',
  describe: (finding) => `${finding.file}:${String(finding.line)} (${finding.fingerprint.slice(0, 12)})`,
  success: (count) => `verify-no-nested-ternary: ok (${String(count)} legacy baseline item(s) remaining).`,
}

const entryPath = process.argv[1]
if (entryPath !== undefined && resolve(entryPath) === resolve(fileURLToPath(import.meta.url))) {
  runInventoryGate(nestedTernaryGate)
}
