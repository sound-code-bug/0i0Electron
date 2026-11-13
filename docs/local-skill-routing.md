# 本地技能注册表与前置路由

## 启动与热更新

本地技能按登录用户 UID 隔离。开发模式的基础目录是项目下的 `skill/`，
安装版是执行文件旁的 `skill/`；实际读写和扫描路径为：

```text
skill/uid-<UID>/<技能ID>-<名称>/SKILL.md
```

例如 UID 为 `0001` 时，路径是
`skill/uid-0001/<技能ID>-<名称>/SKILL.md`。

主进程为每个 UID 维护独立注册表和文件监听，安装、停用、脚本执行与热更新
事件都携带 UID，账号切换后不会继续使用上一个账号的技能。

主进程扫描当前用户目录，解析每个 `SKILL.md` 的 YAML frontmatter。
注册表只保存 `id`、`name`、`description`、路径和状态，不常驻正文。
每次扫描后还会维护当前 UID 根目录下的 `config.json`。它只保存该用户的
全局偏好和路由规则；技能列表只存在内存注册表中，不写入配置文件：

```json
{
  "version": 1,
  "uid": "0001",
  "preferences": {},
  "routing": {
    "skillAutoMatch": true,
    "fallbackToMainModel": true,
    "confidenceThreshold": 0.8,
    "routerTimeoutMs": 3000
  }
}
```

登录后还会调用 `/client/skills/mine` 校准已安装技能：启用技能通过
`/client/skills/{id}/package` 拉取正文和脚本，并写入
`skill/<skillId>-<name>/SKILL.md`；停用技能会移除对应的本地副本。
因此清空 `skill/` 后重新启动应用，也会自动恢复历史安装内容。

主进程使用递归文件监听。文件新增、修改或删除后，会防抖重扫并通过
`skill-registry:changed` IPC 通知渲染进程。扫描结果会计算 `added`、`changed`
和 `unlinked`。YAML 损坏或缺少 `name` / `description` 的技能会标记为
`unavailable`，不会进入路由候选集。

frontmatter 的 `id` 可选；缺省时使用技能相对目录名。重复 ID 会附加 `#2` 等后缀。

## 每轮消息

1. 渲染进程从 IPC 读取当前可用技能摘要。
2. `POST /client/skills/route-local` 只把用户原文和技能摘要发给
   `decision-model-preview`，不调用主模型；后端和客户端的短超时均为 3 秒。
3. 置信度 `>= 0.8`：客户端通过 IPC 读取命中的完整 `SKILL.md`，作为
   `local_skill_context` 随对话请求发送，最终进入主模型 System Prompt。
4. 置信度 `< 0.8`、未知 ID、路由超时或降级：不预加载正文；只把可用技能目录
   作为 `local_skill_catalog` 发送，并下发 `load_local_skill` 工具，由主模型决定
   是否读取。
5. `other`：不加载任何本地技能，按普通对话处理。

低置信度选择不弹出阻塞式确认，避免日常聊天被打断。可选的轻提示 UI 可以监听
同一路由结果后自行加入。

### 系统插件

启用中的系统插件会转换并同步为当前 UID 的本地 Skill：

```text
skill/uid-<UID>/system-plugin-<key>/SKILL.md
```

这些文件会进入同一个技能注册表和路由流程。关闭插件时删除对应
`system-plugin-*` 目录；重新启用时恢复。该同步不会修改 `config.json`。

## 错误边界

- YAML 损坏：技能标记 `unavailable`，注册表继续工作，UI 显示红色警告。
- 路由模型超时或不可用：返回降级结果，主模型按目录自行判断。
- `load_local_skill` 或技能脚本失败：以结构化工具错误回传主模型，由主模型生成
  用户可理解的提示，而不是直接把底层异常显示给用户。

## 代码入口

- `electron/main/skill-registry.ts`：解析、索引、监听和按 ID 读取。
- `src/services/local-skill-router.ts`：0.8 门控、目录/正文组装和本地加载工具。
- `app/Http/Controllers/Api/ClientSkillRouterController.php`：3 秒决策模型调用。
- `app/Http/Controllers/Api/ClientDialogueController.php`：本地技能上下文注入。
