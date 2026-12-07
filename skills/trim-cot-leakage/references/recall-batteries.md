# Recall Batteries（`rg` 召回探针清单）

> 配合 [`SKILL.md`](../SKILL.md) 使用。探针刻意偏高召回，每一条命中都必须做**语义人工裁决**；同时探针必然存在漏检，因此必须搭配人工通读范围内文字最密集的 README、JSDoc 与 Agent Notes。

## 调用纪律

1. **必带 `--hidden --glob '!.git/**'`**：`ripgrep` 默认跳过点目录，不加 `--hidden` 会漏掉 `.agents/notes/`。
2. **排除项放最后**：避免后续 include 重新把排除目录拉回来。常规排除模板：
   ```sh
   --hidden --glob '!.git/**' --glob '!node_modules/**' --glob '!vendor/**' --glob '!dist/**' --glob '!.agents/notes/archived/**' --glob '!.agents/skills/trim-cot-leakage/**'
   ```
3. **先校准再信任**：跑出 0 命中前，先用一个已知正例确认命令没有被 glob 或转义写错。
4. **自然语言行加 `-i`，代码代号行保持区分大小写**：对 `\bT\d\b` / `\bP-I\b` 开 `-i` 会引入大量噪音。

---

## 英文探针（English Battery）

将末尾 `<scope>` 替换为目标目录或文件（如 `src/ docs/ .agents/notes/`）：

```sh
# 1. 死草稿/设计会话引用（区分大小写）
rg -n --hidden '\(decision \d|\(audit [A-Z]\d|design §|plan §|design ledger|\(B ruling|\bP-I\b|\bW\d\b|\bT\d\b' \
  --glob '!.git/**' --glob '!node_modules/**' --glob '!vendor/**' --glob '!.agents/notes/archived/**' --glob '!.agents/skills/trim-cot-leakage/**' <scope>

# 2. PR / 分支 / 提交栈视角
rg -n --hidden -i '\bthis PR\b|\bthis branch\b|\bthis stack\b|\blater PRs?\b|\bprevious commits?\b|\bthis commit\b' \
  --glob '!.git/**' --glob '!node_modules/**' --glob '!vendor/**' --glob '!.agents/notes/archived/**' --glob '!.agents/skills/trim-cot-leakage/**' <scope>

# 3. 变更叙事（现行文档与注释中高危）
rg -n --hidden -i '\bused to\b|\bno longer\b|\bpreviously\b|\bthe old\b|\bwas renamed\b|\bwas moved\b' \
  --glob '!.git/**' --glob '!node_modules/**' --glob '!vendor/**' --glob '!.agents/notes/archived/**' --glob '!.agents/skills/trim-cot-leakage/**' <scope>

# 4. 相对版本与临时时间邮戳
rg -n --hidden -i '\bv1\b|this cut|\bcut \d|\btoday\b|\bfor now\b|roadmap' \
  --glob '!.git/**' --glob '!node_modules/**' --glob '!vendor/**' --glob '!.agents/notes/archived/**' --glob '!.agents/skills/trim-cot-leakage/**' <scope>

# 5. 评审编排痕迹
rg -n --hidden -i 'rejected in review|review round|reviewer|as of v\d' \
  --glob '!.git/**' --glob '!node_modules/**' --glob '!vendor/**' --glob '!.agents/notes/archived/**' --glob '!.agents/skills/trim-cot-leakage/**' <scope>

# 6. 敷衍语气与面向审稿人的自证辩护
rg -n --hidden -i 'probably |should be enough|should suffice|it simply|is safe —|is safe --' \
  --glob '!.git/**' --glob '!node_modules/**' --glob '!vendor/**' --glob '!.agents/notes/archived/**' --glob '!.agents/skills/trim-cot-leakage/**' <scope>

# 7. 未锚定章节号引用
rg -n --hidden '§\d' \
  --glob '!.git/**' --glob '!node_modules/**' --glob '!vendor/**' --glob '!.agents/notes/archived/**' --glob '!.agents/skills/trim-cot-leakage/**' <scope>
```

---

## 中文探针（Chinese Battery）

```sh
# 1. 中文文档与注释中的变更叙事 / 评审痕迹
rg -n --hidden '评审|上一?轮|本 PR|本次修改|旧版|老的|不再|以前|本版|遗留|暂时先|应该够用' \
  --glob '!.git/**' --glob '!node_modules/**' --glob '!vendor/**' --glob '!.agents/notes/archived/**' --glob '!.agents/skills/trim-cot-leakage/**' <scope>

# 2. 英文代码注释 / JSDoc 中混入的中文工作语言片段（仅适用于以英文注释为主的仓库）
rg -n --hidden '(^[[:space:]]*(//|/\*|\*)|//|/\*)[^\r\n]*(设计稿|评审|上一?轮|旧版|老的|不再|以前|本版|遗留|私有)' \
  --glob '*.{ts,tsx,js,jsx,mjs,cjs,css}' --glob '!node_modules/**' --glob '!vendor/**' <scope>
```

---

## 常见误报家族（人工裁决时直接放行）

- **工具意义的 `used to`**：「the key used to sign requests（用于签名的密钥）」表示用途，不是过去时。
- **运行时的新旧对象**：「the old connection drains before the new one accepts」描述的是运行时切换，而非仓库变更史。
- **流程文档中的 `this PR`**：「PR 模板」「代码评审指南」本身就在讲 PR 流程，提及 PR 属于主题本身。
- **协议或路径里的 `v1`**：如 `/v1/chat`、API 版本号，属于真实标识符。
- **可解析的 `§N`**：指向外部标准（`RFC 9110 §10.1.5`）或仓库内带真实章节编号的正式文档。
- **Agent Note 的 `## Alternatives considered` 章节**：该结构位本来就用于记录被否决方案及其原因。
