# 维护工程 Skill：如何核对上游

本页只供维护套装时查阅，不随单项 Skill 注入业务会话。对应关系记录方法来源，不表示逐行同步。核对基线：[DeepSeek Harness e018ed8](https://github.com/deepseek-ai/deepseek-harness/tree/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/.agents/skills)。

| 本地入口 | 上游 .agents/skills 下的参考项 | 适配取舍 |
|---|---|---|
| agent-notes | dsh-archive-agent-notes | 保留决策生命周期与归档约束；本地看板另见 [Agent Notes 底座](https://github.com/czm15053/write-notes-like-deepseek/tree/72573a5b1) |
| code-review | dsh-code-review、docs/core-guidelines（仓库根目录） | 关注实际调用方和变更范围，不要求特定客户端或框架 |
| diagnose-failures | dsh-error-handling、dsh-ci-test-reliability | 按失败后状态和测试环境分流，不依赖 DSH 错误类 |
| find-simplifications | dsh-find-simplifications | 先找到实际消费方再判断能否删减 |
| pre-push-gates | dsh-pre-push-checks | 由宿主选择验证命令，保留现有基线清理要求 |
| pr-description | dsh-pr-description、dsh-create-upgrade-guide | 外部破坏性变更才说明迁移，不强制双语目录 |
| trim-cot-leakage | dsh-trim-cot-leakage、dsh-prose-standard、dsh-doc-writing | 保留必要的局部契约，示例按实际环境核验，不引入站点构建规则 |
| frontend-quality | dsh-client-ui-ux、dsh-responsive-ui | 从交互方案阶段介入，按数据操作、布局输入、异步反馈分流；不引入特定框架或视觉风格 |
| public-content-check | dsh-public-content-check | 公开前按实际分发面审查，不要求内部 PR 填写无关声明 |

## 另外维护的入口

- `visual-design`：参考 [UI UX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) 的可读性、色彩和设计变量方法，独立编写为产品视觉决策指南。不打包素材、检索脚本或设计数据库，不随 DSH 客户端规范同步。
- `change-summary`：面向接手任务的人，按需说明影响、验收或升级。PR 模板、声明与校验器继续由 `pr-description` 管理。

## 跟进上游

例如检查响应式规范。先记录当前基线和待比较的提交，再核对实际差异；若规则指向其他参考文件，也要查对应路径。只更新已核对项目的基线，不把单项核对写成全套同步。

```sh
gh api 'repos/deepseek-ai/deepseek-harness/commits?path=.agents/skills/dsh-responsive-ui&per_page=5' --jq '.[] | [.sha, .commit.message] | @tsv'
```

## 新增能力前先判断入口

参考 [Agent Experience 的工具设计准则](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/preset/agent-preset/skills/dsh-doc/references/tool-design.md)：

- 在描述里写清用户什么时候需要它，避免为了查一个设计问题先加载整套代码审查。独立触发、允许单装的任务用独立入口；同一任务下的不同情况才拆成参考文件。
- 风险、授权和必要验证要在操作前可见。细节放到有明确触发条件和路径的参考文件里。单装时不要暗中依赖另一个未安装的 Skill。
- 用真实任务比较入口是否选对、有无遗漏和重复读取。能拿到用量时比较首轮和完成任务的总输入；文件大小不能代替 Token 测量。

维护方式参考 [Max-Null/dsh-skills 的来源标记](https://github.com/Max-Null/dsh-skills) 和 [按变更选择证据的工程实践](https://github.com/czm15053/dsh-development-practices)。
