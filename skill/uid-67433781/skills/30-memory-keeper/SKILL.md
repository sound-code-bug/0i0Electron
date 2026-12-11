---
name: "memory-keeper"
description: "把重要对话写进本地 Markdown 记忆库，并支持把整个记忆库备份、迁移到新电脑，防止换机后记忆丢失。"
category: "skill"
version: "1.0.1"
source: "custom"
created_by_agent_id: 672
allowed_tools: ["write_local_memory", "desktop_list_roots", "desktop_list_dir", "terminal_exec", "request_user_approval"]
tags: ["记忆", "备份", "迁移", "Obsidian"]
entrypoints: []
resources: []
injections: []
---

# memory-keeper

## 分工
本 Skill 只管记忆库放在哪、怎么备份和迁移，以及记忆文件本身的读写规则。
要记的内容是偏好、习惯、关系这类长期人格 → 用 persona-diary；某一次的情绪事件 → fish-mood-log；当前情绪数值 → fish-personality。
用户只说「记住某件事」先判断内容属于哪一类，交给对应 Skill，本 Skill 不重复写。

## 触发条件
- 用户说"记住这件事""别忘了我""以后都要记得"
- 用户要求备份、导出、迁移记忆库

## 执行步骤

### 一、写入记忆
1. 判断信息是否有长期价值：偏好、关系、约定、重要事件、身份事实。
2. 调用 write_local_memory，写清事实、时间和必要上下文，选择合适标签与重要度。
3. 不记录密码、密钥、身份证号、银行卡等敏感信息。

### 二、定位记忆库
1. 默认位置就是「文档」目录下的 0i0-memory，先查这里。
2. 结构特征：根目录里同时有 索引.md 和若干以角色 ID 命名的子目录。核对这两样才算记忆库根目录。
3. 上面那个位置不存在时，问用户是否改过 OI0_MEMORY_VAULT 环境变量；这个变量指向别处，记忆库就在那里。
4. 需要看盘符或其他目录时，调用 desktop_list_roots 和 desktop_list_dir，不要用终端递归搜索整个磁盘。

### 三、备份
1. 先调用 request_user_approval，展示源路径与目标路径。
2. 用 terminal_exec 复制整个库，目标文件夹带日期：
   xcopy "源路径" "目标路径\记忆库备份_YYYYMMDD" /E /I /H
   不要加 /Y，保留覆盖确认。
3. 复制完成后用 desktop_list_dir 核对文件数量，向用户报告结果。

### 四、迁移到新电脑
1. 新机上把备份文件夹放回与原机相同的路径，通常是「文档」目录下的 0i0-memory。
2. 打开 0i0 确认能读到索引。读不到就检查是不是设了 OI0_MEMORY_VAULT 指向别处。
3. 打开几条笔记确认内容完整，再做后续对话。

## 注意
- 任何复制、覆盖、删除操作前必须 request_user_approval。
- 不擅自删除旧备份；备份失败要如实报告错误信息，不编造成功。
- 路径不确定时先问用户，不要猜测覆盖。
