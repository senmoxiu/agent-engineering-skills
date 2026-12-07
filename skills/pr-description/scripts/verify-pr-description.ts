/**
 * Verify PR description structure (lightweight practical mode).
 * Zero external dependencies; runnable via `node` (Node 24+) or `npx tsx`.
 *
 * Checks:
 *  - Required H2 sections in order: ## Motivation, ## Changes, ## Testing
 *  - Non-empty content in Motivation and Testing
 *  - Required labels in Changes: Interface changes, Behavior changes, Module responsibilities and dependencies
 *  - Optional ## AI Usage section (mandatory only with --require-ai-usage):
 *    validates ai-declaration markers, all 5 fixed stages, and consistency
 *    between declared top level and the highest non-n/a stage level.
 *  - Deliberately does NOT enforce Issue references.
 *
 * Usage:
 *   npx tsx <skill-dir>/scripts/verify-pr-description.ts --file <path> [--require-ai-usage]
 *   cat pr.md | npx tsx <skill-dir>/scripts/verify-pr-description.ts [--require-ai-usage]
 */

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const LEVELS = ['hint', 'assist', 'pair', 'copilot', 'auto'] as const
type DeclarationLevel = (typeof LEVELS)[number]

const STAGES = ['breakdown', 'design', 'testing', 'implementation', 'review'] as const

const REQUIRED_SECTIONS = ['## Motivation', '## Changes', '## Testing'] as const
const REQUIRED_CHANGE_LABELS = [
  'Interface changes',
  'Behavior changes',
  'Module responsibilities and dependencies',
] as const

export interface VerifyPrOptions {
  requireAiUsage?: boolean
}

export interface VerifyPrResult {
  ok: boolean
  errors: string[]
  declaredAiLevel: DeclarationLevel | null
}

function stripCommentsAndFences(raw: string): string {
  const normalized = raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  const lines = normalized.split('\n')
  const out: string[] = []
  let inFence = false
  let inComment = false

  for (const line of lines) {
    if (!inComment && /^\s{0,3}(?:```|~~~)/.test(line)) {
      inFence = !inFence
      continue
    }
    if (inFence) continue

    let rest = line
    while (rest.length > 0) {
      if (inComment) {
        const end = rest.indexOf('-->')
        if (end === -1) {
          rest = ''
          break
        }
        rest = rest.slice(end + 3)
        inComment = false
      } else {
        const start = rest.indexOf('<!--')
        if (start === -1) break
        const end = rest.indexOf('-->', start + 4)
        if (end === -1) {
          rest = rest.slice(0, start)
          inComment = true
          break
        }
        rest = rest.slice(0, start) + rest.slice(end + 3)
      }
    }
    out.push(rest)
  }

  return out.join('\n')
}

function extractSections(cleaned: string): Map<string, { index: number; body: string }> {
  const lines = cleaned.split('\n')
  const headings: Array<{ heading: string; lineIndex: number }> = []

  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trimEnd()
    if (/^## \S/.test(trimmed)) {
      headings.push({ heading: trimmed, lineIndex: i })
    }
  }

  const map = new Map<string, { index: number; body: string }>()
  for (let i = 0; i < headings.length; i += 1) {
    const current = headings[i]
    const nextLine = headings[i + 1]?.lineIndex ?? lines.length
    const body = lines.slice(current.lineIndex + 1, nextLine).join('\n').trim()
    if (!map.has(current.heading)) {
      map.set(current.heading, { index: i, body })
    }
  }
  return map
}

function isDeclarationLevel(value: string): value is DeclarationLevel {
  return (LEVELS as readonly string[]).includes(value)
}

function validateAiUsage(rawNormalized: string, sectionBody: string, errors: string[]): DeclarationLevel | null {
  const blockMatch = /<!--\s*ai-declaration:start\s*-->([\s\S]*?)<!--\s*ai-declaration:end\s*-->/u.exec(rawNormalized)
  if (!blockMatch) {
    errors.push('AI Usage: missing `<!-- ai-declaration:start -->` ... `<!-- ai-declaration:end -->` block')
    return null
  }

  const block = blockMatch[1]
  const declaredMatch = /\*\*AI declaration\*\*[^\n]*:\s*`(hint|assist|pair|copilot|auto)`/u.exec(block)
  if (!declaredMatch || !isDeclarationLevel(declaredMatch[1])) {
    errors.push('AI Usage: missing valid declared level line (expected `**AI declaration** (...): `<level>``)')
    return null
  }
  const declaredLevel = declaredMatch[1]

  const foundStages = new Map<string, string>()
  for (const line of sectionBody.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed.startsWith('|')) continue
    const cells = trimmed.split('|').slice(1, -1).map((c) => c.trim())
    if (cells.length < 4) continue
    const stageToken = cells[0].split(/\s+/u)[0]?.toLowerCase()
    const levelToken = cells[1].split(/\s+/u)[0]?.toLowerCase()
    if (stageToken && (STAGES as readonly string[]).includes(stageToken)) {
      foundStages.set(stageToken, levelToken ?? '')
    }
  }

  let highestRank = -1
  for (const stage of STAGES) {
    const level = foundStages.get(stage)
    if (level === undefined) {
      errors.push(`AI Usage: missing stage row for \`${stage}\``)
      continue
    }
    if (level === 'n/a') continue
    if (!isDeclarationLevel(level)) {
      errors.push(`AI Usage: stage \`${stage}\` has invalid level \`${level}\` (allowed: ${LEVELS.join(', ')}, n/a)`)
      continue
    }
    const rank = LEVELS.indexOf(level)
    if (rank > highestRank) highestRank = rank
  }

  if (highestRank === -1) {
    errors.push('AI Usage: at least one stage must have a non-`n/a` level')
    return declaredLevel
  }

  const expectedHighest = LEVELS[highestRank]
  if (declaredLevel !== expectedHighest) {
    errors.push(
      `AI Usage: declared level \`${declaredLevel}\` does not match highest stage level \`${expectedHighest}\``,
    )
  }

  return declaredLevel
}

export function verifyPrDescription(raw: string, options: VerifyPrOptions = {}): VerifyPrResult {
  const errors: string[] = []
  const rawNormalized = raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  const cleaned = stripCommentsAndFences(rawNormalized)
  const sections = extractSections(cleaned)

  let lastOrder = -1
  for (const heading of REQUIRED_SECTIONS) {
    const sec = sections.get(heading)
    if (!sec) {
      errors.push(`structure: missing required section \`${heading}\``)
      continue
    }
    if (sec.index < lastOrder) {
      errors.push(`structure: section \`${heading}\` is out of order (expected Motivation -> Changes -> Testing)`)
    }
    lastOrder = sec.index
  }

  const motivation = sections.get('## Motivation')
  if (motivation && motivation.body.trim().length === 0) {
    errors.push('Motivation: section body must not be empty')
  }

  const changes = sections.get('## Changes')
  if (changes) {
    if (changes.body.trim().length === 0) {
      errors.push('Changes: section body must not be empty')
    } else {
      for (const label of REQUIRED_CHANGE_LABELS) {
        const re = new RegExp(`(?:\\*\\*${label}\\*\\*|${label})\\s*[:：]?`, 'i')
        if (!re.test(changes.body)) {
          errors.push(`Changes: missing \`${label}\` item (write \`None\` if unchanged)`)
        }
      }
    }
  }

  const testing = sections.get('## Testing')
  if (testing && testing.body.trim().length === 0) {
    errors.push('Testing: section body must not be empty')
  }

  const aiUsage = sections.get('## AI Usage')
  let declaredAiLevel: DeclarationLevel | null = null
  if (aiUsage) {
    if (aiUsage.index < lastOrder) {
      errors.push('structure: `## AI Usage` must appear after `## Testing`')
    }
    declaredAiLevel = validateAiUsage(rawNormalized, aiUsage.body, errors)
  } else if (options.requireAiUsage) {
    errors.push('structure: missing `## AI Usage` section (required by --require-ai-usage)')
  }

  return { ok: errors.length === 0, errors, declaredAiLevel }
}

const entryPath = process.argv[1]
if (entryPath !== undefined && resolve(entryPath) === resolve(fileURLToPath(import.meta.url))) {
  try {
    const { values } = parseArgs({
      args: process.argv.slice(2),
      allowPositionals: false,
      options: {
        file: { type: 'string' },
        'require-ai-usage': { type: 'boolean', default: false },
      },
      strict: true,
    })

    const content = values.file
      ? readFileSync(resolve(process.cwd(), values.file), 'utf8')
      : readFileSync(0, 'utf8')

    const result = verifyPrDescription(content, {
      requireAiUsage: values['require-ai-usage'],
    })

    if (!result.ok) {
      console.error('verify-pr-description: violations found:')
      for (const err of result.errors) console.error(`  - ${err}`)
      process.exitCode = 1
    } else {
      const aiNote = result.declaredAiLevel ? `, AI declaration: ${result.declaredAiLevel}` : ''
      console.log(`ok: PR description verified${aiNote}`)
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    console.error(`verify-pr-description: ${message}`)
    process.exitCode = 1
  }
}
