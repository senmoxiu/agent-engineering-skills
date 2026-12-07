/**
 * Reject empty `catch` clauses that violate the safety contract while retiring legacy debt.
 *
 * Rules for an empty `catch` (a block with zero non-empty statements):
 *  1. The binding names the expected discarded error (not bare `catch {}` or `catch (_)`).
 *  2. A comment inside/around the clause states why discarding the failure leaves state valid.
 *  3. The paired `try` block contains exactly one syntactic statement.
 *
 * Usage:
 *   npx tsx <skill-dir>/scripts/verify-empty-catch.ts [--init | --prune] [--root <dir>] [--baseline <file>] [--exclude <prefix>]
 */

import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type * as TsModule from 'typescript'
import {
  listInventorySources,
  runInventoryGate,
  syntaxFingerprint,
  type InventoryGate,
  type TypeScriptApi,
} from './baseline-inventory.ts'

export type EmptyCatchDefect = 'unnamed' | 'unexplained' | 'wide-try'

export interface EmptyCatch {
  file: string
  line: number
  fingerprint: string
  defects: readonly EmptyCatchDefect[]
}

function hasReason(clause: TsModule.CatchClause, source: TsModule.SourceFile, ts: TypeScriptApi): boolean {
  const hasCommentAt = (position: number): boolean =>
    (ts.getLeadingCommentRanges(source.text, position)?.length ?? 0) > 0
    || (ts.getTrailingCommentRanges(source.text, position)?.length ?? 0) > 0
  const visit = (node: TsModule.Node): boolean => {
    if (ts.isJSDoc(node)) return true
    return ts.isToken(node) ? hasCommentAt(node.pos) : node.getChildren(source).some(visit)
  }
  return visit(clause) || (ts.getTrailingCommentRanges(source.text, clause.end)?.length ?? 0) > 0
}

function boundNames(name: TsModule.BindingName, names: string[], ts: TypeScriptApi): void {
  if (ts.isIdentifier(name)) {
    names.push(name.text)
    return
  }
  for (const element of name.elements) {
    if (!ts.isOmittedExpression(element)) boundNames(element.name, names, ts)
  }
}

function bindingNames(clause: TsModule.CatchClause, ts: TypeScriptApi): readonly string[] {
  const declaration = clause.variableDeclaration
  if (declaration === undefined) return []
  const names: string[] = []
  boundNames(declaration.name, names, ts)
  return names
}

function nonEmptyStatements(block: TsModule.Block, ts: TypeScriptApi): readonly TsModule.Statement[] {
  return block.statements.filter((statement) => !ts.isEmptyStatement(statement))
}

export function findEmptyCatches(file: string, text: string, ts: TypeScriptApi): EmptyCatch[] {
  const normalized = file.replaceAll('\\', '/')
  const source = ts.createSourceFile(normalized, text, ts.ScriptTarget.Latest, true)
  const findings: EmptyCatch[] = []

  const visit = (node: TsModule.Node): void => {
    if (ts.isCatchClause(node)) {
      if (nonEmptyStatements(node.block, ts).length === 0) {
        const names = bindingNames(node, ts)
        const defects: EmptyCatchDefect[] = []
        if (!names.some((name) => name !== '_')) defects.push('unnamed')
        if (!hasReason(node, source, ts)) defects.push('unexplained')
        if (!ts.isTryStatement(node.parent) || nonEmptyStatements(node.parent.tryBlock, ts).length !== 1) {
          defects.push('wide-try')
        }
        if (defects.length > 0) {
          findings.push({
            file: normalized,
            line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1,
            fingerprint: createHash('sha256')
              .update(`${syntaxFingerprint(node, source, ts)}:${defects.join(',')}`)
              .digest('hex'),
            defects,
          })
        }
      }
    }
    ts.forEachChild(node, visit)
  }

  visit(source)
  return findings
}

export function scanEmptyCatches(
  repoRoot: string,
  ts: TypeScriptApi,
  extraExcludes: readonly string[] = [],
): EmptyCatch[] {
  return listInventorySources(repoRoot, 'verify-empty-catch', extraExcludes)
    .flatMap((file) => findEmptyCatches(file, readFileSync(resolve(repoRoot, file), 'utf8'), ts))
}

export const emptyCatchGate: InventoryGate<EmptyCatch> = {
  name: 'verify-empty-catch',
  defaultBaselinePath: '.agents/gates/empty-catch.baseline.json',
  scan: scanEmptyCatches,
  rejection: 'an empty catch must name the discarded error (not `_`), explain in a comment why discarding it is safe, and keep its try block to one statement.',
  describe: (finding) => `${finding.file}:${String(finding.line)} (${finding.defects.join(', ')})`,
  success: (count) => `verify-empty-catch: ok (${String(count)} legacy baseline item(s) remaining).`,
}

const entryPath = process.argv[1]
if (entryPath !== undefined && resolve(entryPath) === resolve(fileURLToPath(import.meta.url))) {
  runInventoryGate(emptyCatchGate)
}
