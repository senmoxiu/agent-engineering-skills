# 维护工程 Skill：如何核对上游

本页只供维护套装时查阅，不随单项 Skill 注入业务会话。对应关系记录方法来源，不表示逐行同步。核对基线：[DeepSeek Harness e018ed8](https://github.com/deepseek-ai/deepseek-harness/tree/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/.agents/skills)。

| 本地入口 | 上游 .agents/skills 下的参考项 | 适配取舍 |
|---|---|---|
| [agent-experience](skills/agent-experience/SKILL.md) | agent-experience、[Agent Experience 的工具设计准则](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/preset/agent-preset/skills/dsh-doc/references/tool-design.md) | 提炼触发边界、渐进加载和工具返回规则；维护时同时跟踪入口与实际规范文件 |
| agent-notes | dsh-archive-agent-notes | 保留决策生命周期与归档约束；本地看板另见 [Agent Notes 底座](https://github.com/czm15053/write-notes-like-deepseek/tree/72573a5b1) |
| code-review | dsh-code-review、docs/core-guidelines（仓库根目录） | 关注实际调用方和变更范围，不要求特定客户端或框架 |
| diagnose-failures | dsh-error-handling、dsh-ci-test-reliability | 按失败后状态和测试环境分流，不依赖 DSH 错误类 |
| find-simplifications | dsh-find-simplifications | 先找到实际消费方再判断能否删减 |
| pre-push-gates | dsh-pre-push-checks | 由宿主选择验证命令，保留现有基线清理要求 |
| pr-description | dsh-pr-description、dsh-create-upgrade-guide | 外部破坏性变更才说明迁移，不强制双语目录 |
| trim-cot-leakage | dsh-trim-cot-leakage、dsh-prose-standard、dsh-doc-writing | 保留必要的局部契约，示例按实际环境核验，不引入站点构建规则 |
| frontend-quality | dsh-client-ui-ux、dsh-responsive-ui | 从交互方案阶段介入，按数据操作、布局输入、异步反馈分流；不引入特定框架或视觉风格 |
| public-content-check | dsh-public-content-check | 公开前按实际分发面审查，不要求内部 PR 填写无关声明 |

## UI 资料：只提炼判据

[UI UX Pro Max 8b5fb8c](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill/tree/8b5fb8cac306bca82d2842e99231f3ff561955ef/src/ui-ux-pro-max/data) 是以下六张表的参考基线。只采纳通用方法，表的行数、阈值和素材不构成本地契约。CSV 留在上游，运行 Skill 时无需下载或检索。

| 上游文件（相对 data/） | 本地归属 | 核对时关注 |
|---|---|---|
| charts.csv | [图表选择](skills/visual-design/references/chart-selection.md) | 问题、适用条件和误读风险；不照搬固定数据量阈值 |
| colors.csv | [配色与主题](skills/visual-design/references/color-principles.md) | 前景与表面、焦点与状态的关系；对比度以适用标准为准，不维护行业色板 |
| typography.csv、styles.csv | [构图与排版](skills/visual-design/references/visual-hierarchy.md) | 阅读任务、密度、字体适用性；不分发字体和风格目录 |
| ux-guidelines.csv、app-interface.csv | [无障碍](skills/frontend-quality/references/accessibility.md) | 语义、焦点、手势替代和动效；平台属性留给宿主 |

## 跟进上游

[Upstream Watch](.github/workflows/upstream-watch.yml) 每周一北京时间 09:17（UTC 01:17）计划运行，也可在 Actions → Upstream Watch → Run workflow 选择 main 手动运行。报告见运行摘要。无需本机在线或调用模型。

- [检查脚本](scripts/upstream-watch.py) 读取本页顶部两条固定版本的 GitHub tree 链接作为基线。DSH 检查全部工程 Skill、核心和防御规范、工具设计文档及所列关联检查脚本；UI 只检查上表六个文件，忽略行列顺序和 No 编号。CSV 按完整字段比较，修改一行会同时出现在旧版独有和新版独有中，不能将两者相加当成修改条数。
- 有相关差异时创建或更新一条由 Actions 维护的 Issue。请把自己的判断写在评论里，正文会重建。相同报告不重复写入。无差异不新建 Issue，原跟踪项会标明可关闭。仅关闭而不更新基线，下次仍有差异时会重新创建。检查失败看 Actions 日志，不按无变化处理。
- 本地只读预览：在仓库根目录使用 Python 3.10+ 和已登录的 GitHub CLI 运行 `python scripts/upstream-watch.py`。工作流只写报告，不改源码、基线或业务项目。

1. **固定两端。** 使用上面对应来源的基线，先取得候选提交。DSH 追踪 `master`，UI UX Pro Max 追踪 `main`。分支更新只表示有候选，不代表某个 Skill 变了。
2. **按路径看差异。** 在对应的上游 Git 克隆中，先确认两端提交都可用，再执行下面的只读命令。DSH 不仅查 Skill 入口，还查它实际引用的规范和脚本；新增或改名先看目录列表。UI 表格用 CSV 解析器按列名读取两版，按问题和适用场景配对，区分重排与语义变化；不要依赖行号或假定编号跨版本稳定。
3. **记录裁决。** 写明上游路径、旧版与候选提交、行为差异、采纳或暂缓的依据，以及本地对应文件。仅部分核对时在对应表格行标出单项版本；自动检查仍对照该来源的总基线。只有全部相关项核对完才更新来源总基线。无法访问、路径消失和证据不足都不等于“无变化”。
4. **验证后再分发。** 用命中与不命中的任务核对入口。变动参考文件时验证链接和单装可用性。观察上游不自动覆盖本地规则、提交、推送或更新业务项目。

候选版本查询（需要 GitHub CLI）：

```sh
gh api repos/deepseek-ai/deepseek-harness/commits/master --jq .sha
gh api repos/nextlevelbuilder/ui-ux-pro-max-skill/commits/main --jq .sha
```

在对应上游仓库内将 `BASE`、`TARGET` 替换为上面两端的提交。没有本地克隆时也可用 GitHub 的固定版本文件页逐项核对。

```sh
# DSH：先看改动路径，再按实际影响缩小到入口、引用和脚本
git diff --name-status BASE TARGET -- .agents/skills docs/core-guidelines docs/defensive-patterns scripts packages/preset/agent-preset/skills/dsh-doc/references/tool-design.md
git diff BASE TARGET -- .agents/skills/dsh-responsive-ui .agents/skills/dsh-client-ui-ux

# UI UX Pro Max：按上表选择需要解析的 CSV
git diff --name-status BASE TARGET -- src/ui-ux-pro-max/data
```

维护方法参考 [Max-Null 的来源标记](https://github.com/Max-Null/dsh-skills) 和[按变更选择证据的工程实践](https://github.com/czm15053/dsh-development-practices)。本地另有 `change-summary` 负责交接说明，未对应 DSH 的专用 Skill。
