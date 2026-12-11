---
name: "desk-sweeper"
description: "扫描本机指定文件夹，按类型统计并生成一份可读的文件清单报告，不改动既有文件。"
category: "skill"
version: "1.0.1"
source: "custom"
created_by_agent_id: 672
allowed_tools: ["desktop_list_roots", "desktop_list_dir", "desktop_write_file", "terminal_exec", "request_user_approval"]
tags: ["文件整理", "清单", "桌面清理", "报告", "文件夹统计"]
entrypoints: []
resources: []
injections: []
---

# desk-sweeper

## 触发条件
- 用户说“桌面太乱了”“帮我看看文件夹里都有什么”“整理一下文件”
- 用户要求统计某个目录的文件数量、类型分布、大文件
- 用户想生成一份文件清单或整理建议

## 执行步骤

### 一、确认目标目录
1. 用户给出路径就直接用；没给就调用 desktop_list_roots 了解可用盘符与 C 盘开放目录，再问用户想扫哪个（桌面／下载／文档等）。
2. 不要自己猜路径就动手，尤其不要碰系统目录。

### 二、读取目录内容
1. 调用 desktop_list_dir 列出目标目录的文件与子目录。
2. 需要文件大小、修改时间等细节时，用 terminal_exec 执行只读命令：
   dir /a /s /-c "目标路径"
   powershell -NoProfile -Command "Get-ChildItem -LiteralPath '目标路径' -Recurse -File | Sort-Object Length -Descending | Select-Object -First 20 FullName,Length,LastWriteTime"
   这两条都会被要求审批一次，属于正常；不要为了省这一步改用写操作。

### 三、生成报告
按以下结构整理：
- 目录路径与扫描时间
- 文件总数、总占用空间
- 按扩展名分类统计（类型／数量／占比）
- 体积最大的 10 个文件
- 重复或疑似临时文件（.tmp、副本、未命名、旧版本）
- 整理建议：只写建议，不动手

### 四、写入文件
1. 先调用 request_user_approval，展示报告保存路径与内容摘要。
2. 用户同意后用 desktop_write_file 保存为 Markdown，文件名建议「文件清单_YYYYMMDD.md」。用户没说放哪就放桌面，「桌面」目录也拿不到时问一次。

## 注意
- 不改动既有文件：不移动、不重命名、不删除，只新增一份报告。
- 不读取文件正文内容做判断，只看名称、大小、时间。
- 涉及系统目录、Program Files、AppData 一律跳过。
- 扫描失败如实报告错误，不编造统计结果。
- 只做当下这一件事，不擅自扩展到清理、备份等操作。
