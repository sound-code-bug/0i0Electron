# persona（未启用）

这套模块是**候选实现**，当前**没有接入任何请求链路**。

## 为什么留着

它验证过的算法可以直接搬到服务端（PHP）：

| 文件 | 内容 | 服务端对应位置 |
|---|---|---|
| `engine.ts` | 五层状态、衰减、事件、认知重评、自评应用 | `App\Services\Ai\AgentPersonaService` |
| `affect.ts` | 状态 → 表达约束（不给原始数值） | `buildContext()` |
| `pde.ts` | 生成前选择动作 | `evolve()` 之后或 `buildContext()` 之内 |
| `store.ts` | localStorage 持久化 | 不需要，服务端有 `agent_memories` |
| `self-report.ts` | `<self_eval>` 解析 | 暂不启用 |

`*.test.ts` 里的断言（衰减收敛、阶段只升不降、特质调制、重评阈值）是语言无关的，可以直接照着写 PHPUnit。

## 结论

状态的真相只有一个：**服务端**。

- 跨会话关系、熟悉度、信任、mood、反思 → `AgentPersonaService`
- 多端（Electron / Web / 微信）共享 → 必须服务端
- 客户端只负责：渲染、采集本地能力、执行本地工具

保留这个目录不代表要启用它。如果确认不再移植，整个目录可以删除。
