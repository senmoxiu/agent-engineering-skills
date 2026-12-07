# 核心编码准则（Core Guidelines）

> 提炼并通用化自 [DeepSeek Harness Core Guidelines](https://github.com/deepseek-ai/deepseek-harness/tree/master/docs/core-guidelines)（风格沿用 C++ Core Guidelines）。每条规则拥有稳定编号，**写代码前查阅，代码评审时直接按编号引用（例如「违反 G.4」）**。

## 目录

- **G：通用（General）**
  - [G.1：每条规则都按标准格式编写](#g1)
  - [G.2：避免在公共接口参数中使用回调](#g2)
  - [G.3：新增规则如果能用脚本检查，同时加上门禁](#g3)
  - [G.4：只存储状态，用函数或方法计算派生值](#g4)
  - [G.5：不要嵌套条件表达式，操作数保持字面量级别](#g5)
  - [G.6：不在基础设施中实现特定业务的诉求](#g6)
  - [G.7：在集成处将外部数据转换为领域类型](#g7)
  - [G.8：让类型无法表示无效状态](#g8)
- **F：前端（Frontend）**
  - [F.1：布局和动画优先用 CSS 与浏览器机制，不用 JS 实时标定](#f1)
- **B：后端与运行时（Backend）**
  - [B.1：用生命周期事件驱动工作，而不是用轮询状态的循环](#b1)
  - [B.2：通过注册表注册独立条目，不要把它们硬编码堆在单个配置列表中](#b2)
- **P：提示词与 AI 工具（Prompt）**
  - [P.1：把单个工具的用法说明写进它的 schema 描述，不要写进系统提示词段落](#p1)

---

<a id="g1"></a>
## G.1：每条规则都按标准格式编写

- **原因**：固定格式让规则的要求、理由和检查方式落于同一位置；稳定编号让评审无需复述原文即可引用。
- **规范**：采用 `<组字母>.<编号>：<祈使句标题>`，正文包含 `原因`、`检查方式`（必选），至少给出 `反例` 或 `示例` 之一，按需补充 `替代方案`、`例外`、`注解`。已删除的编号永不复用。
- **检查方式**：审查新增项目规范文档是否具备稳定编号、可操作约束与明确检查手段。

---

<a id="g2"></a>
## G.2：避免在公共接口参数中使用回调

- **原因**：
  1. 难以推理：函数参数无法从类型上说明何时调用、调用几次、或在 promise 落定后是否还会触发，也无法说清回调抛异常后的语义。
  2. 无法序列化：回调不能跨越进程、Worker、RPC 或网络边界。
- **反例**：
  ```ts
  export declare function upload(
    data: Uint8Array,
    onProgress?: (progress: { loaded: number; total?: number }) => void,
  ): Promise<string>
  ```
- **示例**：
  ```ts
  export type UploadEvent =
    | { readonly type: 'progress'; readonly loaded: number; readonly total?: number }
    | { readonly type: 'done'; readonly fileId: string }

  export declare function upload(data: Uint8Array): AsyncIterable<UploadEvent>
  ```
- **替代方案**：单结果返回 `Promise`；多阶段流式进度返回 `AsyncIterable`；多订阅者广播用类型化事件总线（返回取消函数）；策略/工厂通过依赖注入或服务接口提供。
- **例外**：
  - 显式注册的事件监听器（注册返回取消/释放函数）或 UI 组件事件 prop（如 `onClick`）；
  - 在本次调用返回或 promise 落定前同步执行完毕、不保留引用、且异常直接传播回调用方的纯函数（如比较函数、`withLock(fn)`）。
- **检查方式**：审查新增或修改的公开导出函数、服务方法、RPC/SDK 方法，标记不属于例外的函数类型参数或选项对象中的函数字段。

---

<a id="g3"></a>
## G.3：新增规则如果能用脚本检查，同时加上门禁

- **原因**：评审者会遗忘散文式规则，同类违规会反复回流。脚本门禁自动拦截一切新增违规；存量历史违规记录在基线清单中，使规则立刻生效而无需一次性迁移旧代码。
- **落地步骤**：
  1. 在引入规则的同一变更中编写校验脚本并接入 CI；
  2. 记录存量违规到只减不增的基线清单（如 `*.baseline.json`，基于 AST 语法指纹）；
  3. 存量被修掉导致基线条目失效时，门禁应提示 `--prune` 淘汰旧债；
  4. 评审拒绝任何向基线新增条目的变更。
- **检查方式**：审查标记「可用脚本机械识别却仅靠口头/评审约束」的新规则，以及向基线清单追加条目的改动。（参考同套装 `pre-push-gates` 中的 `baseline-inventory.ts`。）

---

<a id="g4"></a>
## G.4：只存储状态，用函数或方法计算派生值

- **原因**：存储的派生值极易陈旧——任何新增写入路径、提前返回或异常中断漏更新都会产生静默不一致，导致系统里同时出现两个互相冲突的答案。
- **反例**：
  ```ts
  export class TaskTracker {
    private readonly done = new Map<string, boolean>()
    private pendingCount = 0 // 派生值被存储：重复调用 start/finish 会导致计数漂移
  }
  ```
- **示例**：
  ```ts
  export class TaskTracker {
    private readonly done = new Map<string, boolean>()
    pending(): number {
      return [...this.done.values()].filter((v) => !v).length
    }
  }
  ```
- **例外**：
  - 从不可变数据源构造一次的只读常量或 `readonly` 字段；
  - 单次渲染期内派生的临时 `const`（不被陈旧回调捕获）；
  - 确因性能需要保留的**受控缓存**：必须只有单一所有者写入、记录所反映的输入版本或同步失效、不让未察觉版本的读取方读到陈旧结果、且移除缓存仅影响耗时不影响正确性。
- **检查方式**：审查新增或修改的类字段、状态 store 字段、React state/ref 或持久化字段，标记可由现有状态纯函数推导且不符合缓存例外的存储值。

---

<a id="g5"></a>
## G.5：不要嵌套条件表达式，操作数保持字面量级别

- **原因**：三元表达式的可读性建立在「一个条件配两个直白值」上。嵌套三元（`a ? x : b ? y : z`）或在操作数中做复杂计算/调用会把第二层决策藏进值里，难以核对覆盖范围。
- **反例**：
  ```ts
  return status === 'ok' ? 'ok' : status === 'warn' ? 'warn' : 'error'
  ```
- **示例**：
  ```ts
  if (status === 'ok') return 'ok'
  if (status === 'warn') return 'warn'
  return 'error'
  ```
- **替代方案**：早返回 `if`、判别联合 `switch`、或静态查表 `Record<Status, string>`。
- **例外**：函数体、类属性初始化器、静态块内部的条件表达式在后续调用时才求值，不视为外层三元的嵌套。
- **检查方式**：机械门禁 `verify-no-nested-ternary` 拦截一切新增嵌套三元；审查标记超出字面量/简单变量访问/单次简单比较的操作数。

---

<a id="g6"></a>
## G.6：不在基础设施中实现特定业务的诉求

- **原因**：基础设施被所有业务共享，塞入单个业务的分支、直接调用或开关会污染所有消费方契约，造成反向依赖甚至循环依赖，且业务下线后留下无人敢删的僵尸代码。
- **反例**：
  ```ts
  export async function handle(source: string, id: string): Promise<void> {
    if (source === 'billing-v2') prepareForBillingV2(source)
    await billingV2Publisher.onArchived(id)
  }
  ```
- **示例**：基础设施只暴露通用注册面（`register(handler): () => void`）或类型化事件，具体业务在加载时自行注册并在卸载时注销。
- **例外**：对所有业务一视同仁的通用能力（排序、虚拟化、可访问性等）；纯配置值驱动而非按业务名特判的开关。
- **检查方式**：审查基础设施/共享核心层中出现的具体业务名、产品代号、外部系统名分支、反向依赖调用或为单一业务新增的控制开关。

---

<a id="g7"></a>
## G.7：在集成处将外部数据转换为领域类型

- **原因**：外部 API、供应商、数据库或协议随时可能变更字段名、枚举值或默认值；在集成边界完成转换后，内部领域逻辑只需面对统一、纯净的领域类型。
- **反例**：
  ```ts
  export type Server = { url: string; disabled?: 'Y' | 'N' } // 泄露外部供应商字段
  ```
- **示例**：
  ```ts
  type VendorServer = { url: string; disabled?: 'Y' | 'N' }
  export type Server = { url: string; enabled: boolean }
  export function fromVendor(raw: VendorServer): Server {
    return { url: raw.url, enabled: raw.disabled !== 'Y' }
  }
  ```
- **检查方式**：审查标记暴露外部来源专属字段的领域类型，以及在领域逻辑中散落解析外部状态码/默认值的代码（写回外部系统时在同一适配边界转回）。

---

<a id="g8"></a>
## G.8：让类型无法表示无效状态

- **原因**：若类型允许非法字段组合，每个消费方都必须各自防错；将不变量编码进判别联合类型后，编译器替所有消费方守住边界。
- **反例**：
  ```ts
  export type Upload = { phase: 'idle' | 'running'; abort?: AbortController }
  ```
- **示例**：
  ```ts
  export type Upload =
    | { readonly phase: 'idle' }
    | { readonly phase: 'running'; readonly abort: AbortController }
  ```
- **注解**：跨信任边界（用户输入、网络、文件）的解析函数返回已编码约束的领域类型，非法输入直接拒绝；状态迁移时构造全新变体而非原地改标签字段。
- **检查方式**：审查允许非法组合的可选字段袋（property bag）、返回值未承载校验结果的解析函数，以及未检验前置阶段就发起的状态转换。

---

<a id="f1"></a>
## F.1：布局和动画优先用 CSS 与浏览器机制，不用 JS 实时标定

- **原因**：在 `useLayoutEffect` 中读写布局属性、`ResizeObserver`/`MutationObserver` 算布局或 `requestAnimationFrame` 逐帧改样式会引发同步重排、额外重渲染与主线程卡顿，且绝大多数布局与动效用现代 CSS 即可更流畅地完成。
- **替代方案**：
  - 尺寸与布局：`clamp()`、CSS Grid/Flex、Container Queries（`container-type` / `cqh`）、`position: sticky`、`scroll-snap`、局部作用域 `:has()`；
  - 动画：`transition`、`@keyframes`、Scroll/View Timelines，仅对 `transform` 与 `opacity` 做合成层动画。
- **例外**：虚拟列表、Canvas/WebGL 原生绘制、必须回传宿主或持久化的尺寸、命令式第三方控件（地图/编辑器）。
- **检查方式**：审查新增的 `useLayoutEffect` 布局测量 + `setState`、高频 `getBoundingClientRect`/`scrollHeight` 读取、用于布局的 Observer 和逐帧 rAF 样式动画，要求说明浏览器 CSS 机制为何无法满足。

---

<a id="b1"></a>
## B.1：用生命周期事件驱动工作，而不是用轮询状态的循环

- **原因**：`while (true)` + `sleep` / `whenIdle()` 轮询存在 TOCTOU（检查与使用间竞态）、漏掉短间隔内的多次状态切换、且脱离上下文作用域后难以随资源释放一起停止，失败也容易成为未处理 rejection。
- **替代方案**：订阅权威状态所有者发出的生命周期事件，并在上下文释放时自动移除监听器；若缺少所需生命周期事件，在状态所有者上显式补齐事件而非从外部轮询。
- **例外**：测试中的单次非循环等待；实现底层空闲检测机制本身的代码。
- **检查方式**：审查后台服务与插件代码中每次迭代读取运行时状态或 `setTimeout` 轮询决定下一步动作的循环。

---

<a id="b2"></a>
## B.2：通过注册表注册独立条目，不要把它们硬编码堆在单个配置列表中

- **原因**：把多个相互独立的条目（如模型路由、外部服务器、插件预设、数据源）塞进同一个插件/模块的巨大数组或字典配置中，会导致配置覆写互相覆盖、无法单独启停某一项、且单个无效条目拖垮全部条目。
- **替代方案**：暴露带 `register(entry): () => void` 的注册表服务，让每个独立条目单独声明、独立校验、独立失败隔离并随自身生命周期注销。
- **例外**：无独立标识的标量集合（如重试码白名单、允许域名列表）；从属于单个条目的子属性列表。
- **检查方式**：审查新增或扩展的配置 schema，标记用单一数组/字典承载多个独立实体且缺乏逐条隔离的设计。

---

<a id="p1"></a>
## P.1：把单个工具的用法说明写进它的 schema 描述，不要写进系统提示词段落

- **原因**：单一工具的使用细则紧贴工具 schema 维护，才能在工具动态增删或按场景裁剪时自动同步，避免工具未挂载却仍在系统提示词里残留幽灵说明。
- **例外**：描述**多个工具协作策略**的规则（如「编辑前先读文件」「普通检索优先 grep，符号消歧再用 LSP」），或针对不可信第三方/MCP 工具的宿主级安全约束，留在系统提示词段落中。
- **检查方式**：审查新增或修改的系统提示词段落，标记仅针对单一工具行为且不属于例外的说明文字。
