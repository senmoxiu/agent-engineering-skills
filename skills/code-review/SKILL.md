---
name: code-review
description: Use when reviewing a pull request, branch diff, or local change set. Runs change-scope first to establish exact changed paths, loads owning repository rules and core/defensive guidelines before reading the diff, and checks correctness, necessity, lifecycle, contracts, tests, docs, and Agent Notes without nitpicking style already gated by tooling.
---

# Code Review（结构化代码评审）

> 方法提炼自 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 的 `dsh-code-review` 评审实践，通用化适配任意代码仓库。**本 Skill 是评审指南，而非机械勾选表。** 优先抓正确性、生命周期、安全、必要性和破坏契约的问题，而非代码风格吹毛求疵——一份包含 1 个扎实 blocker 的简短评审，远胜于一长串细枝末节。

## 铁律：先定改动面，先读规则，再读 Diff

凭记忆审 diff 是违规漏网的头号原因。每次评审严格按三步执行：

1. **锁定变更面**：先确认 PR 的实时 base 分支与精确 head（必要时 `git fetch`），运行 `change-scope.ts` 拿到完整路径清单（retarget 或 merge 后必须重跑）：
   ```sh
   npx tsx .agents/skills/code-review/scripts/change-scope.ts --base <verified-base-ref> --head <verified-head-ref>
   ```
   > 路径位于本 Skill 的 `scripts/`（Node 24+ 亦可用 `node` 直接运行）；根据实际安装目录调整前缀，始终在**宿主仓库根目录**执行。
2. **映射并先读权威规范**：根据 `change-scope` 输出的路径，先打开对应规则文档，再看 diff：
   - 宿主仓库的 `AGENTS.md` / `CLAUDE.md` / `CONTRIBUTING.md` 及改动目录下的子级 `AGENTS.md` / `README.md`；
   - 本 Skill 附带的 [`references/core-guidelines.md`](references/core-guidelines.md)（带编号的核心编码准则 `G.1`~`G.9`、`F.1`、`B.1`~`B.2`、`P.1` — 评审时直接引用编号，如「违反 G.4」）；
   - 本 Skill 附带的 [`references/defensive-patterns.md`](references/defensive-patterns.md)（5 条防御性习惯与异步/接口/状态/前端审查点）；
   - 若改动跨端请求、响应、事件或持久化语义，按[跨端契约审查](references/cross-boundary-contracts.md)核对实际输入和回读结果。
   - 若仓库启用了 `.agents/notes/`：查阅与改动模块相关的活跃 Agent Notes（`implemented/` 与 `rejected/`）。**注意**：与现有 Agent Note 的分歧应作为设计讨论提出，而非机械一票否决；`archived/` 仅作历史考据，不作为现行权威。
   - 若同套装安装了 `trim-cot-leakage` / `find-simplifications` / `pr-description` / `pre-push-gates`：涉及对应文本去泄露、简化评估、PR 描述或门禁时联动查阅。
3. **带上下文读 Diff**：阅读 diff 及足够多的周边源码，追踪接口双端调用方与被调用方，绝不孤立看单行变更。

---

## 一、阻塞性要求（Blocking Requirements）

命中以下任一项且缺乏充分证据时，应标为 Blocker：

1. **新增文本经过语义评审**：对本次新增或修改的 Markdown 文档、JSDoc、代码注释、提示词、诊断信息与用户可见文案做语义审查。核查必备契约是否完整、描述是否与实现一致、是否混入会话推导痕迹（CoT 泄露）；自动化门禁无法替代语义审查。
2. **文档与代码同批同步**：配置项、默认值、错误码、网络/落盘字段、事件和公开行为的变更，必须在同一 diff 中更新对应 README 与 JSDoc。注释只写代码表达不了的非显而易见契约；将复述控制流、测试走读、评审历史和重复原理标记为删除或改为链接。
3. **核心类型与公开接口契约匹配**：公开 API、跨模块契约或持久化格式的变更，必须同步更新所有受影响的消费方、类型声明与迁移/升级说明。
4. **资源所有权与释放闭环**：检查所有注册、订阅、定时器、子进程、文件句柄与锁：是否存在隐蔽单例状态、未配对撤销的副作用、或在消费方尚未退出前就提前释放了依赖资源。
5. **实跑验证证据齐备**：核实作者已针对改动面执行相称的本地或 CI 验证（明确区分「已实跑验证」与「仅静态检查」），并重点审查自动化测试未覆盖的语义缺口。
6. **国际化与用户可见文案规范（如项目启用 i18n）**：拒绝将产品文案硬编码在组件/模板/辅助函数中；核查错误提示、占位符、无障碍属性与双语含义一致性（不能只靠自动化配对检查通过就放行）。

---

## 二、人工深度审查维度（Manual Checks）

按改动面选择相关维度逐项深挖：

- **意图与接口双端契约**：同时追踪每一处改动接口的生产方与全部消费方，确认实现与 PR 目标及对应 Agent Note 一致，重点核查错误返回、取消（`AbortSignal`）、所有权与释放路径。
- **错误处理与状态保证**：遇到真实故障或 CI 偶发失败且已安装 `diagnose-failures` 时，按需使用其诊断方法。
  - 区分可预期的业务/边界失败与不可预期的程序缺陷；拒绝解析错误文本做分支路由。
  - 核查「捕获后继续执行（catch-and-continue）」：只有受影响状态的所有者证明后续前置条件仍成立时才允许继续；单纯打日志不是恢复。
  - 核查空 `catch`：必须命名丢弃的错误、说明为何安全、且 `try` 块只包一条语句。
- **生命周期与并发**：对异步初始化、回调、后台任务、子进程和卸载逻辑，对照 `references/defensive-patterns.md` 核查发布前竞态、await 期间取消、独立错误上报、回调隔离、重入前所有权确立、彻底解绑清理以及静默退出（dispose-to-quiescence）。
- **范围、所有权与必要性（极其重要）**：
  - 先追问每个新增区分、字段、适配器、状态机、开关、防御性拷贝与兼容路径背后的**真实必需行为**。
  - **PR 自身引入的检查、字段或 Agent Note 是待评审的设计选择，不是必要性的独立证据。**
  - 先对比现有字段和消费方再接受新抽象；区分「删除概念」与「把声明挪个地方」——把不必要的概念挪近所有者不是简化。拒绝夹带无关特性和为假设未来预埋的过度抽象。
- **模块职责与依赖边**：若 PR 描述包含模块职责表与依赖边（见 `pr-description`），将其与 diff 中的 `package.json`/导入语句逐条核对；漏报、错报或未声明的边均属缺陷。进一步判断：每个模块是否职责单一、新增依赖是否必要、共享基础设施是否反向依赖了某个具体业务（违反 `G.6`）。
- **能力归属与消费方边界**：追踪全部现有消费方，标记渗入公共接口的单一消费方特化逻辑。反过来也要警惕：若在通用核心服务上新增公开方法，而全库只有单个内部消费方调用，往往是不必要的 API 膨胀，应优先用局部扩展点或构造注入的私有能力闭包。
- **配置与公开默认值**：追踪权威读取路径与优先级，确认透传的 CLI 参数或配置项不会被下游静默覆盖；追问每个新增默认值、公开操作或外部概念是否有当前消费方证据支撑。
- **模型视角（若项目含 AI/Agent/工具调用）**：逐字审查模型实际看到的提示词、工具 schema、返回值与错误诊断；标记与模型任务无关的概念，检查工具说明是否放进了工具 schema（`P.1`）。
- **门禁与拒绝路径闭环**：顺着每条权限/安全/校验拒绝路径一直追到真正执行操作的终点，检查是否存在绕过 schema、facade、wrapper 或监听器顺序的直连入口。
- **借用态 vs 拥有态与派生状态**：明确传入/保留的值是借用还是拥有所有权，追踪所有缓存、视图、重放和通知是否指向权威源且遵循单一真相（`G.4`）。
- **边界条件覆盖最终输出**：定位最终输出或持久化结果的真正所有者（含外层包装与元数据），用极小值、精确上限、超大单块和多字节字符（UTF-8）检验字节/长度上限。
- **真实入口路径与测试强度**：
  - 测试应尽量走真实加载器、CLI 入口或集成路径，避免仅测手搓 mock 导致真实装配缺陷漏网。
  - 断言必须能在目标回归发生时真正失败，并验证外部状态、日志、事件或资源释放，而不是复述实现代码。覆盖率是必要条件，不是场景正确的证明。
  - **负向对照（Negative controls）**：凡修改验收规则或门禁逻辑，必须验证一个故意构造的非法用例能通过真实执行器被拒绝。
- **已落地 Agent Note 与现实一致**：若 PR 实现了某篇 `proposed/` Note，必须在同一 diff 中迁移至 `implemented/`、重写为现在时事实，并逐项核对路径、符号与机制是否与最终代码一致。

---

## 三、评审报告与回复纪律

- **四要素汇报**：每条评审意见说清 **缺陷（Defect） + 位置（Location） + 影响（Impact） + 证据（Evidence）**，触发核心准则时直接标注编号（如 `违反 G.4` / `违反 G.8`）。
- **精准落位**：局部缺陷直接行内定位到最紧凑的文件/行范围；跨模块架构、范围必要性或整体结论放在总评。
- **高信噪比**：清晰区分 **Blocker（阻塞合并）** 与 **Suggestion（改进建议）**；省略已被绿灯门禁（lint/typecheck/formatter）覆盖的纯样式问题。
- **接收评审时的纪律**：当角色切换为 PR 作者处理评审意见时，逐条核查技术事实——成立则修，不成立则基于代码与证据直接反驳，**禁止表演式附和（"好主意！完全同意！"）**。

## References

按需加载：

- `references/core-guidelines.md` — 通用核心编码准则（`G.1`~`G.9`、`F.1`、`B.1`~`B.2`、`P.1`）
- `references/defensive-patterns.md` — 5 条防御性习惯与异步/接口/状态/前端高频缺陷审查手册
