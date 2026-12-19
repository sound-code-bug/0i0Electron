# 本地技能注册表与 Agent Loop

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
每次扫描后还会维护当前 UID 根目录下的 `config.json`。旧版路由字段仍为兼容
保留，但当前运行时不再使用独立 Matcher / Router；技能列表只存在内存注册表中，
不写入配置文件：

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

1. 渲染进程从 IPC 读取当前可用 Skill、插件摘要，整理成结构化的
   `local_skills: [{ id, name, description, kind }]`。
2. 客户端只上报名称与描述，不在本地判断本轮该用哪一个；`/client/chat`
   由后端模型自行决定是否匹配某个 Skill，以及使用哪个插件能力组。
3. 匹配 Skill 时，模型调用 `load_skill` 读取完整 `SKILL.md`，客户端通过 IPC
   从当前 UID 的注册表取正文；需要子文档时继续用 `path` 读取。
4. 需要额外工具时，模型在同一个 Agent Loop 中调用 `list_capabilities` 查看
   能力组，再调用 `load_capability` 展开真实 schema；下一轮由客户端把 schema
   接回工具集。
5. 不存在 `/client/capability/route` 前置能力路由，也不存在强制
   `select_capability` 步骤。规划、加载 Skill、选择插件和调用工具都由主模型
   在多轮 tool call 中连续完成。

### 系统插件

启用中的系统插件会转换并同步为当前 UID 的本地 Skill：

```text
skill/uid-<UID>/system-plugin-<key>/SKILL.md
```

这些文件会进入同一个技能注册表。关闭插件时删除对应
`system-plugin-*` 目录；重新启用时恢复。该同步不会修改 `config.json`。

## 错误边界

- YAML 损坏：技能标记 `unavailable`，注册表继续工作，UI 显示红色警告。
- 能力目录查询或展开失败：以结构化工具错误回传主模型，由主模型换组或直接回答。
- `load_skill` 或技能脚本失败：以结构化工具错误回传主模型，由主模型生成
  用户可理解的提示，而不是直接把底层异常显示给用户。

## 代码入口

- `electron/main/skill-registry.ts`：解析、索引、监听和按 ID 读取。
- `src/services/progressive-catalog.ts`：能力目录、`load_capability` 与 `load_skill`。
- `src/services/agent-loop-tools.ts`：把展开后的 schema 和自建工具接回下一轮。
- `src/pages/dialogue/hooks/useDialogueChat.ts`：统一 Agent Loop。
- `app/Http/Controllers/Api/ClientDialogueController.php`：Skill 候选注入与模型调用。
