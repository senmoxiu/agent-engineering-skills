---
name: pre-push-gates
description: Use before pushing, force-pushing, or claiming checks pass, and when adding mechanical code gates (Core Guideline G.3) or handling errors/empty catches. Selects the smallest relevant verification set from change-scope, enforces safe history rewrites, and ships ratchet-based TypeScript/JavaScript AST gates (empty catch, nested ternary, unknown casts).
---

# Pre-Push Gates（推前精准验证与 G.3 棘轮门禁）

> 提炼并通用化自 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 的 `dsh-pre-push-checks`、`dsh-error-handling` 与 `baseline-inventory` 棘轮门禁体系。核心信条：**对 AI 来说，写在散文里的规矩等于没有规矩；凡能机械检查的纪律，一律用门禁咬合，且按改动面做精准验证而非机械跑全量。**

---

## 一、推前精准验证流程

### 1. 先锁定真实改动面
先确认当前分支、工作树状态，并基于实时 base 分支跑 `change-scope.ts`（位于同套装 `code-review/scripts/change-scope.ts`）：

```sh
git status --short --branch
npx tsx .agents/skills/code-review/scripts/change-scope.ts --base <verified-base-ref>
```

> 合并或变基目标分支后，必须重跑 `change-scope` 并仅重跑受合并影响的检查。

### 2. 按改动面选择最小必要证据

| 改动类型 | 最小必要验证集 |
|---|---|
| **单模块业务逻辑** | 仅跑对应测试文件（及聚焦单文件的覆盖率）；涉及跨模块共享契约时补充直接消费方测试 |
| **文档 / Agent Notes** | 仅跑 `verify-notes`、文档链接检查和 `git diff --check`，不跑无关单测 |
| **构建配置 / 导出面 / CLI 入口** | 跑完整 `build` + 产物冒烟测试（验证真实入口而非仅源码单测） |
| **TS/JS 语法与错误纪律** | 跑 G.3 AST 门禁（`verify-empty-catch`、`verify-no-nested-ternary`、`verify-no-unknown-casts`） |
| **验收规则或门禁本身** | 必补一条**负向对照（Negative control）**：故意构造非法样例确认真实执行器将其拒绝 |

- **不要无脑重跑已通过的检查**（例如 pre-push hook 已经会跑 typecheck，就不必在推送前再手工空跑一遍）；
- **只报告真实执行过的命令与结果**；明确区分「已实跑验证」与「仅静态检查」；
- 只有在用户明确要求、诊断 CI 故障、或改动横跨整个仓库时，才在本地演练全量套件。

### 3. 安全推送与冲突诊断
- **严禁裸 `git push --force`**；变基改写历史前先记录远端精确 commit OID，使用：
  ```sh
  git push --force-with-lease=<branch>:<observed-oid>
  ```
- 改写推送后必须重新拉取远端头并核对未解决评审线程，改写前的评审行号锚点不再有效。
- **推送后若 CI 零运行（`total_count: 0`）**：先查 PR 是否处于 `CONFLICTING`/`DIRTY` 状态——GitHub 对冲突 PR 不会触发 `pull_request` workflow，空提交或切换 draft 都无效，唯有解冲突才是解法。

---

## 二、错误处理与空 `catch` 铁律

1. **边界转换，保留根因**：外部 SDK、文件系统 errno、网络/协议、Worker 或子进程错误，在拥有该依赖的集成边界转换为结构化领域错误（带稳定错误码与 `cause`），绝不通过解析错误消息文本做条件分支。
2. **明确恢复所有权**：`catch` 只阻断异常传播，不会回滚已发生的半截状态修改；只有受影响状态的所有者能证明后续前置条件仍成立时，才允许 catch-and-continue。单纯 `console.error` 不是恢复。
3. **空 `catch` 三要素（由 `verify-empty-catch.ts` 机械强制）**：
   - **`try` 块仅包含 1 条语句**（防止顺手吞掉相邻语句的真实缺陷）；
   - **绑定具名异常变量**（如 `catch (_cleanupFailed)`，禁止 `catch {}` 或 `catch (_)`）；
   - **附说明注释**：解释哪类失败可预期以及为何丢弃后状态依然合法（禁止无意义的 `// ignore`）。
   ```ts
   // ✅ 合规示例
   try {
     await unlink(tempFile)
   } catch (_cleanupFailed) {
     // 残留临时文件无任何读取方，不影响后续状态。
   }
   ```

---

## 三、G.3 棘轮式 AST 门禁（Ratchet Gates）

当老仓库引入新代码规范时，直接开启往往爆出几十处旧债导致规则推不下去。本 Skill 内置的 `scripts/baseline-inventory.ts` 通过**AST 语法指纹 + 只减不增账本**彻底解决此痛点：

- **新仓库（零配置）**：无基线文件时默认按空基线 `{}` 运行，零容忍拦截一切违规。
- **存量老仓库（首次建账）**：加 `--init` 将既有违规按「路径 + AST 语法指纹 SHA-256」写入 `.agents/gates/<gate>.baseline.json`（文件已存在时 `--init` 拒绝覆写，严防偷加新债）。
- **日常拦截**：AI 或人新写任何 1 处违规，立刻红灯非零退出；但给旧文件加注释、格式化或移动行号**不会**误伤历史指纹。
- **自动还债（`--prune`）**：当旧债被修掉，门禁提示存在已退休条目，运行 `--prune` 将其从账本永久删除，技术债单向递减。

### 开箱即用的 3 个 TS/JS AST 门禁

> 需宿主项目已安装 `typescript`（绝大多数 TS/JS 仓库已有）；Node 24+ 可将 `npx tsx` 替换为 `node`。

```sh
# 1. 禁止静默空 catch（必须具名 + 注释理由 + 单语句 try）
npx tsx .agents/skills/pre-push-gates/scripts/verify-empty-catch.ts

# 2. 禁止新增嵌套三元表达式（落实核心准则 G.5）
npx tsx .agents/skills/pre-push-gates/scripts/verify-no-nested-ternary.ts

# 3. 禁止新增 as unknown / <unknown> 强转
npx tsx .agents/skills/pre-push-gates/scripts/verify-no-unknown-casts.ts

# 老仓库首次启用时（仅跑一次，提交生成的 .agents/gates/*.baseline.json）：
npx tsx .agents/skills/pre-push-gates/scripts/verify-empty-catch.ts --init

# 修掉存量旧债后淘汰退休条目：
npx tsx .agents/skills/pre-push-gates/scripts/verify-empty-catch.ts --prune
```

支持可选参数：`--root <dir>`（指定扫描根目录）、`--baseline <file>`（自定义基线路径）、`--exclude <prefix>`（追加忽略目录，可多次传入）。

---

## 四、本地 Hooks 与 CI 模板

- [`templates/lefthook.yml`](templates/lefthook.yml)：将 `pre-commit`（快速局部校验 + 空白检查）与 `pre-push`（门禁 + 类型检查）接入本地 Git Hooks。
- [`templates/verify-gates.yml`](templates/verify-gates.yml)：GitHub Actions CI 工作流模板，复制到宿主 `.github/workflows/verify-gates.yml` 即可启用。
