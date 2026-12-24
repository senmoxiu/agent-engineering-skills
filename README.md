# agent-engineering-skills

> **面向 AI 密集编程的通用工程协作多 Skill 套装。** 提炼并通用化自 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 的核心工程实践，基于 [czm15053/write-notes-like-deepseek](https://github.com/czm15053/write-notes-like-deepseek) 扩展重构，可按需叠加到任意代码仓库。

按任务安装。维护现有页面选 `frontend-quality`；新产品定调或明确改版才选 `visual-design`。给测试同事写交接用 `change-summary`，只有写 GitHub PR 正文才需要 `pr-description`。这四项都可单装，不互相加载。

---

## 一、套装一览（12 个 Skill）

| Skill | 核心定位 | 内置脚本 / 模板 | 外部依赖 |
|---|---|---|---|
| **[`agent-experience`](skills/agent-experience/SKILL.md)** | 设计或精简 Skill、MCP 工具和 Agent 工作流，检查触发边界与上下文成本。仅维护此类能力时选用 | 单文件 | 无 |
| **[`agent-notes`](skills/agent-notes/SKILL.md)** | 工程决策笔记闭环：`proposed / implemented / rejected / archived × 6 分类`、原地事实同步、SHA-256 归档封印与单文件决策看板 | `verify-agent-note-tree.ts`<br>`verify-agent-note-format.ts`<br>`verify-archived-agent-notes.ts`<br>`archive-agent-note.ts`<br>`check-note-anchors.ts`<br>`build-board.ts` + 看板模板 | 零依赖 |
| **[`code-review`](skills/code-review/SKILL.md)** | 结构化代码评审：强制「先跑 `change-scope` 定改动面 → 先读规则 → 再审 diff」，附通用化**核心编码准则（`G.1`~`G.9` / `F.1` / `B.1`~`B.2` / `P.1`）**与**防御性模式**速查库 | `change-scope.ts` | 零依赖 |
| **[`diagnose-failures`](skills/diagnose-failures/SKILL.md)** | 从失败样本定位首个偏差，区分部分生效与结果未知；按需诊断并行、时间与环境导致的 CI 偶发失败 | 失败恢复与测试可靠性指南 | 无 |
| **[`pr-description`](skills/pr-description/SKILL.md)** | 轻量实用 PR 描述规范：`Motivation` / `Changes`（含从 `git diff` 提取的模块职责表、依赖边与反向边核查）/ `Testing`（场景矩阵 + `Proof` 折叠块）；无 Issue 强绑定，`AI-DECLARATION v0.1.2` 按需可选 | `verify-pr-description.ts`<br>`templates/pull_request_template.md` | 零依赖 |
| **[`pre-push-gates`](skills/pre-push-gates/SKILL.md)** | 推前精准验证与 **G.3 棘轮式 AST 门禁**：按改动面选最小验证集、安全 `--force-with-lease`、以及用 AST 指纹锁死存量旧债（只减不增）的 3 个 TS/JS 代码门禁 | `baseline-inventory.ts`<br>`verify-empty-catch.ts`<br>`verify-no-nested-ternary.ts`<br>`verify-no-unknown-casts.ts`<br>`templates/lefthook.yml` & CI | 需宿主安装 `typescript@^5` 或 `^6`（仅 AST 门禁） |
| **[`find-simplifications`](skills/find-simplifications/SKILL.md)** | 代码删减与简化专项审计：6 维可删义务探针、`rg` 生产可达性实证、所有权与失败语义红线、引入成熟依赖的净删减门槛 | — | 无 |
| **[`trim-cot-leakage`](skills/trim-cot-leakage/SKILL.md)** | 按读者任务核对示例与契约，清理注释 / JSDoc / README / Notes 中的会话推导痕迹（CoT 泄露）：HEAD 独立可验证法则、8 类泄露分类、豁免白名单、4 大「删过头」防护与中英文 `rg` 探针清单 | `references/recall-batteries.md` | 无 |
| **[`frontend-quality`](skills/frontend-quality/SKILL.md)** | 沿用现有视觉体系，规划、实现和验收 Web 或小程序交互 | 数据与操作、布局与输入、状态与反馈、无障碍 | 无 |
| **[`visual-design`](skills/visual-design/SKILL.md)** | 新界面、视觉改版或图表选型，按任务确定视觉方向 | 构图与排版、配色与主题、图表选择 | 无 |
| **[`change-summary`](skills/change-summary/SKILL.md)** | 按接收人的任务写变更说明、提测交接或升级指引 | 单文件 | 无 |
| **[`public-content-check`](skills/public-content-check/SKILL.md)** | 在材料公开前核查隐私、真实数据、能力声明与第三方关系，不执行发布 | 公开风险审查 | 无 |

---

## 二、快速安装与挂载

支持通过 `npx skills add` 整套安装或按 `--skill` 单独挑选（兼容 `.agents/skills/` 与 `.claude/skills/`）：

```bash
# 在本地克隆或解压后的仓库根目录查看名称和中文用途（不安装）
npx skills@1.7.1 add . --list

# 在目标项目中按名称选择；本地未发布版本可把仓库名替换成解压后的绝对路径
npx skills add senmoxiu/agent-engineering-skills --skill agent-experience
npx skills add senmoxiu/agent-engineering-skills --skill frontend-quality
npx skills add senmoxiu/agent-engineering-skills --skill visual-design
npx skills add senmoxiu/agent-engineering-skills --skill change-summary
npx skills add senmoxiu/agent-engineering-skills --skill public-content-check

# 或者按需只安装其中几个 Skill
npx skills add senmoxiu/agent-engineering-skills --skill agent-notes --skill code-review --skill pre-push-gates
```

例如改列表跨页勾选，只查 `frontend-quality` 的“数据与操作”，无需查询视觉资料。若同时改版，先用 `visual-design` 确定方向，将选定的变量和构图交给实现者即可。只有面向公众分发时才需要 `public-content-check`。推前检查 `pre-push-gates` 会调用 `code-review` 提供的 `change-scope.ts`，请一同安装。

在宿主仓库的 `AGENTS.md` 或 `CLAUDE.md` 中加入一段最小挂载规则（按你实际安装的 Skill 裁剪）：

```markdown
## 工程纪律与协作工作流

1. **非平凡改动必留笔记**：涉及行为、架构、跨文件契约、流程工具链、测试策略或持久化/协议格式改动时，遵循 `.agents/skills/agent-notes/SKILL.md` 先检索再原地同步或新建笔记；提交前跑 `npm run verify-notes`。
2. **评审先定变更面再读规则**：评审分支或 PR 时遵循 `.agents/skills/code-review/SKILL.md`，先运行 `change-scope.ts --base <base>`，对照 `references/core-guidelines.md` 与 `references/defensive-patterns.md` 审查，禁止凭记忆审 diff。
3. **推前精准验证与代码门禁**：推送前按 `.agents/skills/pre-push-gates/SKILL.md` 按改动面运行最小必要测试与 AST 门禁（空 `catch`、嵌套三元、`as unknown`），严禁裸 `--force`。
4. **定期瘦身与去会话痕迹**：阶段性重构或整理文档时，按需调用 `find-simplifications` 与 `trim-cot-leakage`。
5. **故障定位**：排查异常结果或 CI 偶发失败时使用 `diagnose-failures`，先确认失败前已发生的副作用，再判断能否重试。
```

---

## 三、核心工具命令速查

> 所有脚本均在**宿主项目根目录**运行（Node 24+ 可直接用 `node` 执行，Node 20/22 使用 `npx tsx`）；默认路径以 `.agents/skills/<skill>/scripts/` 为例。

### 1. Agent Notes 校验、归档与决策看板

```bash
# 树结构、分类、文件名与内部相对链接校验
npx tsx .agents/skills/agent-notes/scripts/verify-agent-note-tree.ts

# 头部块、状态行、骨架与备选方案校验
npx tsx .agents/skills/agent-notes/scripts/verify-agent-note-format.ts

# 归档区头部布局、SHA-256 封印与只增不改校验
npx tsx .agents/skills/agent-notes/scripts/verify-archived-agent-notes.ts

# 一键归档被取代的旧决策（自动封印 + 入站死链扫描 + 可选在新笔记追加互链）
npx tsx .agents/skills/agent-notes/scripts/archive-agent-note.ts \
  .agents/notes/implemented/<class>/<old>.md \
  --superseded-by .agents/notes/implemented/<class>/<new>.md

# 1. 生成轻量看板或脱机快照（支持直接选/传入父目录自动发现子仓库；快照模式也支持一键续权热同步）
npx tsx .agents/skills/agent-notes/scripts/build-board.ts --init board.html "项目决策看板"
npx tsx .agents/skills/agent-notes/scripts/build-board.ts --bundle . demo.html "多仓库决策看板"

# 2. 启动零依赖本地实时服务（打开浏览器即免授权实时读取磁盘最新笔记）
npx tsx .agents/skills/agent-notes/scripts/build-board.ts --serve . --port 4173 --title "多仓库决策看板"
```

<p align="center">
  <img src="assets/board-baseline.png" alt="决策看板总览界面" width="100%" />
</p>

### 2. 变更面分析（驱动 Code Review 与推前验证）

```bash
npx tsx .agents/skills/code-review/scripts/change-scope.ts --base origin/main
```

### 3. PR 描述校验（轻量模式，不强制 Issue）

```bash
npx tsx .agents/skills/pr-description/scripts/verify-pr-description.ts --file .artifacts/pr/body.md
# 需要强制 AI-DECLARATION v0.1.2 时追加：--require-ai-usage
```

### 4. G.3 棘轮式 AST 代码门禁（TypeScript / JavaScript 仓库）

```bash
# 正常校验（无基线时零容忍；有基线时拦截一切新增违规）
npx tsx .agents/skills/pre-push-gates/scripts/verify-empty-catch.ts
npx tsx .agents/skills/pre-push-gates/scripts/verify-no-nested-ternary.ts
npx tsx .agents/skills/pre-push-gates/scripts/verify-no-unknown-casts.ts

# 老仓库首次启用（一次性建账到 .agents/gates/*.baseline.json，后续拒绝覆写）
npx tsx .agents/skills/pre-push-gates/scripts/verify-empty-catch.ts --init

# 修掉存量旧债后永久划掉已退休条目
npx tsx .agents/skills/pre-push-gates/scripts/verify-empty-catch.ts --prune
```

---

## 四、本仓库开发与回归验证

本仓库通过 Node 原生测试运行器（`node:test`）覆盖全部脚本与 Skill 结构校验：

```bash
# 运行全部单元测试（agent-notes 端到端、change-scope、pr-description、AST 棘轮门禁、Skill 元数据与链接）
npm test

# 在临时宿主仓库中验证多 Skill 安装（symlink 与 --copy 双模式；需联网获取 skills CLI）
npm run test-skill-install
```

[上游检查](https://github.com/senmoxiu/agent-engineering-skills/actions/workflows/upstream-watch.yml) 每周比较 DSH 规则和六张 UI 数据表，有相关变化时更新跟踪 Issue。采纳前请查阅[上游参考与适配取舍](UPSTREAM.md)。

## 致谢与许可证

故障诊断方法参考 DSH 仓库的 [错误处理](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/.agents/skills/dsh-error-handling/SKILL.md) 和 [CI 测试可靠性](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/.agents/skills/dsh-ci-test-reliability/SKILL.md)，按通用项目的错误契约与测试环境改写。

- 工程方法论与核心脚本设计提炼自 [deepseek-ai/deepseek-harness](https://github.com/deepseek-ai/deepseek-harness)
- Agent Notes 通用化底座与单文件决策看板衍生自 [czm15053/write-notes-like-deepseek](https://github.com/czm15053/write-notes-like-deepseek)
- 许可证：MIT
