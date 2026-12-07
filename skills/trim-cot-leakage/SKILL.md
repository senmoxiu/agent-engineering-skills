---
name: trim-cot-leakage
description: Use when auditing or cleaning prose in comments, JSDoc, READMEs, docs, or Agent Notes that leaks authoring-session reasoning transcripts — dead draft citations like (decision 7) or §4.2, change narration ("used to", "no longer", "this PR adds"), review choreography ("rejected in review"), reviewer-addressed defenses ("this cast is safe because..."), control-flow narration, or vague planning hedges.
---

# Trim CoT Leakage（清理会话推导痕迹）

> 提炼并通用化自 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 的 `dsh-trim-cot-leakage` 实践。**CoT 泄露（Chain-of-Thought leakage）** 是站在「当时开发会话 / PR 讨论」视角、而不是站在「当前仓库 HEAD」视角写出来的文字：引用了别人看不到的草稿编号、把现行行为写成「以前怎样现在怎样」、或者对着已经离场的审稿人自证清白。
>
> **核心铁律**：只要段落里还包含真实技术事实，**修复绝不是一删了之**——先把幸存事实重述为站在 HEAD 独立成立的陈述，再删掉外层会话壳子；只有毫无信息量的纯痕迹（审计编号、控制流复述）才直接删除。

---

## 一、唯一判断测试（The One Test）

对每段可疑文字只问一句话：

> **如果一个只看当前仓库 `HEAD` 的读者，完全看不到历史聊天记录、PR 评审线程或未提交草稿，他能否解析每一处引用并验证每一条陈述？**

- **不能** → 属于 CoT 泄露：保留其中成立的技术事实，改为仓库当前视角重述，删掉其余痕迹。
- **能** → 不算死引用泄露；但若出现在**现行状态文档**（README、JSDoc、代码注释）里仍在讲「以前怎样、这次改成了怎样」，依然属于第 3 类「变更叙事」，应改为现在时事实（把历史缘由路由回 Agent Note 或 commit message）。

---

## 二、八类常见泄露（Taxonomy）

1. **死草稿/会话引用**：`(decision 7)`、`(audit C2)`、`design §4.7`、`plan §1.4`、阶段代号（`T4`、`W3`、`P-I`）、「设计台账」。
   - 修法：若仓库里确有已提交的规范文档/Agent Note，改为具名路径链接；否则删掉编号，让事实句独立成立。
2. **PR / 分支 / 提交栈视角**：「本 PR 新增」「后续 PR 再补」「上一 commit」「这个分支里」。
   - 修法：直接陈述已落地的机制或扩展点；确实延后的工作标为 `TODO` 或挂到对应跟踪项。
3. **变更叙事与相对时间邮戳**：「used to / 曾经 / 旧版 X」「no longer / 不再」「this cut / 本版 / today / now（用于对比过去）」。
   - 修法：陈述现在的行为；固定回归防线时改用**现在时反事实**（「若无 X，则会触发 Y」），绝不写「以前会触发 Y」。
4. **评审编排痕迹**：「评审时否决了…」「reviewer 确认」「本笔记 v5」「第二轮修改」。
   - 修法：只保留幸存下来的决定与技术理由，删掉「谁在什么时候说过」。
5. **面向审稿人的自证辩护**：「这个类型转换是安全的——它只是…」「这里之所以正确是因为…」。
   - 修法：写清使代码安全的**不变量（invariant）**；若代码本身已自明，直接删掉注释。
6. **控制流复述与测试走读**：「第一步先 X，然后 Y，最后返回 Z」「本测试先构造 A 再调用 B 断言 C」。
   - 修法：直接删除；仅保留非显而易见的契约、时序约束或为何必须用该测试入口的原因。
7. **含糊敷衍与无主占位**：「应该够用了」「暂时先这样」「probably fine for now」。
   - 修法：要么升格为带条件的明确上限/边界，要么写成可追踪的 `TODO`/`FIXME`，删掉敷衍语气。
8. **工作语言串台**：全英文注释或文档中混入未翻译的中文工作片段（如 `// 端侧逻辑`、`---- 私有 ----`），或中文文档里混入无必要的会话式英文碎词。
   - 修法：统一为所在文件语言，或直接删除无意义分隔注释。

---

## 三、豁免白名单（以下**不算**泄露，严禁误删）

- **可解析的跟踪引用**：仓库内真实的 `#123`、`TODO(owner):` 标记。
- **Agent Notes 与事故复盘（Postmortem）中的历史证据**：已合并 PR / Issue 引用、`Alternatives considered` 里的否决论证，本就属于该文体的合法主场。
- **门禁/抑制豁免理由**：`eslint-disable ... -- reason`、覆盖率忽略说明、空 `catch` 的安全说明注释——这些是必需契约，理由写错了就修正，绝不删除。
- **现在时反事实回归防线**：「若不先锁状态，重入调用会覆写结果」「朴素实现会导致 O(n²)」。
- **带实测依据的常量边界**：「`MAX_DEPTH = 512`（实测：512 层嵌套 ≈ 0.15s）」——其中「实测」和测量值属于承重溯源。
- **运行时的“旧/新”对象状态**：「旧连接排空后新连接才接管」描述的是运行时生命周期，不是代码库历史。
- **可解析的外部标准或已提交文档章节**：如 `RFC 9110 §10.1.5` 或仓库内实际拥有章节编号的正式文档。

---

## 四、四大「删过头」陷阱（Overcorrection Traps）

动剪刀前，先列出原段落里的全部命题（主体、动作、条件、时序、`must/may/never`、否定保证、例外、失败后果），核对绝不踩以下 4 个坑：

1. **把强制义务削弱成可选建议**：删掉 `must / never` 等限定词，导致红线变成「可以这样」。
2. **把「规划/假设」删成「已落地事实」**：删掉前提或状态词后，让未实现方案读起来像现行能力。
3. **误删伪装成过程描述的真实不变量**：一句像「先 X 再 Y」的话可能实际在规定不可颠倒的并发锁顺序——保留时序不变量，只删多余叙事。
4. **丢掉承重证据来源**：删掉「实测」「依据某协议」导致常量或约束变成无根魔法数字。

---

## 五、标准工作流

1. **明确范围与排除项**：必须先明确待审目录或文件范围，绝不默认扫全仓；永远排除 `vendor/`、`node_modules/`、`.agents/notes/archived/`（归档笔记永久冻结，禁止修改）及录制的只读测试快照。
2. **先只读审计**：运行 [`references/recall-batteries.md`](references/recall-batteries.md) 中的 `rg` 召回探针（**必带 `--hidden`** 以覆盖 `.agents/`），并人工通读范围内文字最密集的文档/JSDoc/Notes（正则探针必然漏检语义型泄露）。
3. **逐条语义裁决**：按「保留（白名单）/ 重述为 HEAD 视角 / 删纯痕迹 / 移交真正源头」分类；若文案来自生成文档或源码 JSDoc，始终**先改源头再重新生成衍生文件**；若涉及用户可见或模型可见字符串，改词即改行为，需配行为测试证据或报告延期。
4. **验证与复查**：改完后重跑探针，确认仅剩豁免白名单项与本 Skill 自身示例；核实所有留存引用在 HEAD 均可解析；跑改动面对应的文档/格式校验与 `git diff --check`。

## References

- [`references/recall-batteries.md`](references/recall-batteries.md) — 开箱即用的中英文 `rg` 召回探针命令与常见误报家族清单
