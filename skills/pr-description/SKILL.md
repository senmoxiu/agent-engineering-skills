---
name: pr-description
description: Use when creating or updating a pull request description. Structures the PR into Motivation, Changes (interfaces, observable behavior, and module responsibilities/dependency edges derived from git diff), Testing (scenario matrix plus verifiable Proof), and an optional AI Usage section (AI-DECLARATION v0.1.2) when needed.
---

# PR Description（结构化 PR 描述）

> 提炼自 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 的 `dsh-pr-description` 实践并裁剪为轻量通用版：聚焦高价值的「改动面 + 模块依赖边 + 可核验测试证据」，**不强制绑定 Issue**，`AI Usage` 声明按团队或开源场景按需启用。

## 核心结构

PR 描述固定包含三个必选二级标题（按此顺序），以及一个按需可选的第四段：

1. `## Motivation`（必选）
2. `## Changes`（必选）
3. `## Testing`（必选）
4. `## AI Usage`（可选——对外开源或团队需要披露 AI 参与度时添加）

固定标题和字段标签保留英文（`Interface changes`、`Behavior changes`、`Module responsibilities and dependencies`、`Test design`、`Test entries`），其余正文默认使用项目主语言（如简体中文）。

---

## 1. Motivation

- 用 1~2 句话直白说清要解决什么问题、为什么现在改。
- 若仓库刚好有对应 Issue，可顺手标注 `Fixes #N` / `Refs #N`；**没有 Issue 时直接说明背景即可，不强求建 Issue**。

---

## 2. Changes

只写本次 diff 真正保证、且有测试覆盖的事实，分三项列出（无该项变更时直接写 `None`）：

- **Interface changes**：命令行/脚本、参数标志、配置键、环境变量、公开导出、协议字段或持久化格式的变化。
- **Behavior changes**：用户、调用方、开发者或模型可观察到的结果变化（含默认值、性能、时序、输出、以及文档/Agent 指令更新）。
- **Module responsibilities and dependencies**：当本次变更**新增/删除模块、增删模块间运行时依赖、或转移职责**时填写（单模块内部改动写 `None`），按以下顺序写清三点：
  1. **职责表**：列（`模块` | `一句话职责` | `本 PR 变化`），覆盖新增/删除/增删依赖源/职责变更的模块。
  2. **依赖边（必须从 `git diff` 核对，严禁凭记忆）**：
     - 核查 `git diff <base>...HEAD -- '*package.json'`（或对应语言的依赖清单与 import 边），列出每一条新增/删除的运行时依赖 `A → B`（可选依赖标明「可选」，跳过纯 `devDependencies` 和测试夹具）；
     - 入口装配层（app/bundle）只做组装挂载的边单独列为「组合」；
     - **末尾必写「反向边检查」**：逐条核对每条新增边 `A → B` 中，`B` 是否反向依赖了 `A`（若无，明确写「反向边：无」）。
  3. **调用流（可选）**：仅在新增或改变跨模块调用链时，附 3~6 行伪代码展示主路径。

若涉及以下特殊变更，在 `## Changes` 下用加粗标签顺手披露（不另开标题）：
- **Existing test behavior**：修改了既有测试所描述的行为时，说明为何行为需要改变。
- **Breaking / Migration**：破坏性变更说明受影响调用方与迁移方式。
- **Visual / UI evidence**：前端可见交互改动附截图或录屏说明（或说明为何无需附）。

---

## 3. Testing

先写 **Test design**，再列 **Test entries**：

### Test design（按变更类型选一种或组合）

| 变更类型 | Test design 写什么 |
|---|---|
| **行为变更** | 场景 × 改前行为 × 改后行为 × 覆盖测试的对照矩阵，明确哪些场景在改前会失败或表现不同 |
| **性能变更** | 改动前后实测数据 + 测量条件（环境、运行次数、统计口径） |
| **纯重构 / 迁移（行为不变）** | 如何证明行为未变（如逐字节比对、未改动快照全过、新旧实现对照测试） |
| **纯文档 / 规范改动** | 检查方式（链接校验、格式门禁、示例运行等） |

### Test entries

- 每种测试方式占一条，写清**实际执行过的命令或步骤**、覆盖的行为、结果以及来源（本地 / CI）。
- 将关键输出、通过计数、日志或截图放进折叠块：
  ```markdown
  - 本地运行 `npm test`（覆盖模块依赖解析与错误路径）

    <details>
    <summary>Proof</summary>

    ```text
    tests 12 | pass 12 | fail 0
    ```
    </details>
  ```
- **绝不把未运行或跳过的检查写成已通过**；pending 的 CI 如实标为 pending。

---

## 4. AI Usage（按需可选 — `AI-DECLARATION v0.1.2`）

仅在对外开源 PR 或团队明确需要透明披露人机分工时添加此段；日常自用或小团队可完全省略。

### 参与级别（取 5% 的倍数，衡量决策参与度而非代码行数）

| Level | 含义 | AI 参与度 |
|---|---|---|
| `hint 人工独立` | 人工完成；AI 不参与或仅给被动建议 | 0–10% |
| `assist 人工主导` | 人工提供主体方案或所有关键决策；AI 补全局部 | 15–25% |
| `pair 人工引导` | 人工给关键方向/约束并多轮修正；理解内部实现 | 30–50% |
| `copilot 人工把关` | AI 完成主体；人工评审筛选、拍板关键点 | 55–85% |
| `auto 模型自主` | AI 自主完成；人工仅定目标或验收 | 90–100% |
| `n/a 暂不适用` | 阶段尚未发生或不适用 | — |

### 徽章 URL（`AI-DECLARATION v0.1.2`）

| 最高级别 | Badge URL |
|---|---|
| `hint` | `https://img.shields.io/badge/䷼%20AI--DECLARATION-hint-ecfccb?labelColor=ecfccb` |
| `assist` | `https://img.shields.io/badge/䷼%20AI--DECLARATION-assist-fef9c3?labelColor=fef9c3` |
| `pair` | `https://img.shields.io/badge/䷼%20AI--DECLARATION-pair-ffedd5?labelColor=ffedd5` |
| `copilot` | `https://img.shields.io/badge/䷼%20AI--DECLARATION-copilot-fee2e2?labelColor=fee2e2` |
| `auto` | `https://img.shields.io/badge/䷼%20AI--DECLARATION-auto-ede9fe?labelColor=ede9fe` |

### 区块格式

```markdown
## AI Usage

<!-- ai-declaration:start -->
[![AI-DECLARATION: pair](https://img.shields.io/badge/䷼%20AI--DECLARATION-pair-ffedd5?labelColor=ffedd5)](https://ai-declaration.md)

**AI declaration** ([v0.1.2](https://ai-declaration.md/en/0.1.2)): `pair`
<!-- ai-declaration:end -->

| 阶段 | 级别 | AI 参与度 | 决策记录 |
|:--|:--|--:|:--|
| breakdown 问题拆解 | pair 人工引导 | 40% | 作者锁定根因方向，Agent 完成子问题拆解。 |
| design 方案设计 | assist 人工主导 | 20% | 作者给出模块划分与接口结构，Agent 补全实现细节。 |
| testing 验收测试 | pair 人工引导 | 40% | 作者指定关键边界场景，Agent 编写自动化用例。 |
| implementation 技术实现 | copilot 人工把关 | 60% | Agent 编写改动与笔记，作者逐项审阅 diff 并调整 2 处实现。 |
| review 评审处理 | n/a 暂不适用 | — | 尚无已处理的评审意见。 |
```

> 规则：徽章级别取 5 个阶段中非 `n/a` 行的**最高 AI 参与级别**；更新 PR 时原地覆写各行，不追加历史记录。

---

## 5. 创建、更新与本地校验

- 将 PR 正文写入临时文件（如 `.artifacts/pr/body.md`，加入 `.gitignore`），通过 `gh pr create --body-file <file>` 或 `gh pr edit <n> --body-file <file>` 提交；更新已有 PR 时保留作者手写内容与媒体链接，仅刷新变更段落。
- 本地或 CI 可运行零依赖校验脚本检查结构完整性：
  ```sh
  npx tsx .agents/skills/pr-description/scripts/verify-pr-description.ts --file .artifacts/pr/body.md
  # 如团队要求强制附带 AI Usage 段：
  npx tsx .agents/skills/pr-description/scripts/verify-pr-description.ts --file .artifacts/pr/body.md --require-ai-usage
  ```
- 模板见 [`templates/pull_request_template.md`](templates/pull_request_template.md)（可复制到宿主仓库 `.github/pull_request_template.md`）。
