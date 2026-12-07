/**
 * Reject new direct assertions to `unknown` (`as unknown`, `<unknown>`, or union containing `unknown`)
 * while retiring legacy entries recorded in a ratchet baseline.
 *
 * Usage:
 *   npx tsx <skill-dir>/scripts/verify-no-unknown-casts.ts [--init | --prune] [--root <dir>] [--baseline <file>] [--exclude <prefix>]
 */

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

export interface UnknownCast {
  file: string
  line: number
  fingerprint: string
}

function assertsUnknown(type: TsModule.TypeNode, ts: TypeScriptApi): boolean {
  if (ts.isParenthesizedTypeNode(type)) return assertsUnknown(type.type, ts)
  return type.kind === ts.SyntaxKind.UnknownKeyword
    || (ts.isUnionTypeNode(type) && type.types.some((member) => assertsUnknown(member, ts)))
}

export function findUnknownCasts(file: string, text: string, ts: TypeScriptApi): UnknownCast[] {
  const normalized = file.replaceAll('\\', '/')
  const source = ts.createSourceFile(normalized, text, ts.ScriptTarget.Latest, true)
  const casts: UnknownCast[] = []

  const visit = (node: TsModule.Node): void => {
    if (ts.isAsExpression(node) || ts.isTypeAssertionExpression(node)) {
      if (assertsUnknown(node.type, ts)) {
        casts.push({
          file: normalized,
          line: source.getLineAndCharacterOfPosition(node.type.getStart(source)).line + 1,
          fingerprint: syntaxFingerprint(node, source, ts),
        })
      }
    }
    ts.forEachChild(node, visit)
  }

  visit(source)
  return casts
}

export function scanUnknownCasts(
  repoRoot: string,
  ts: TypeScriptApi,
  extraExcludes: readonly string[] = [],
): UnknownCast[] {
  return listInventorySources(repoRoot, 'verify-no-unknown-casts', extraExcludes)
    .flatMap((file) => findUnknownCasts(file, readFileSync(resolve(repoRoot, file), 'utf8'), ts))
}

export const unknownCastsGate: InventoryGate<UnknownCast> = {
  name: 'verify-no-unknown-casts',
  defaultBaselinePath: '.agents/gates/no-unknown-casts.baseline.json',
  scan: scanUnknownCasts,
  rejection: 'new assertions to `unknown` are forbidden. Use typed values or explicit runtime validation at the trust boundary.',
  describe: (cast) => `${cast.file}:${String(cast.line)} (${cast.fingerprint.slice(0, 12)})`,
  success: (count) => `verify-no-unknown-casts: ok (${String(count)} legacy baseline item(s) remaining).`,
}

const entryPath = process.argv[1]
if (entryPath !== undefined && resolve(entryPath) === resolve(fileURLToPath(import.meta.url))) {
  runInventoryGate(unknownCastsGate)
}
