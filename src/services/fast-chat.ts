/**
 * 明确不需要记忆、技能或工具的短消息。
 *
 * 这里只处理确定性的寒暄和确认，不替代决策模型；任何任务关键词都会
 * 退出快速路径，避免为了速度漏掉工具或记忆需求。
 */
export function isObviousFastChat(message: string): boolean {
  const text = String(message ?? '').trim()
  if (!text || Array.from(text).length > 40) return false
  if (
    /搜索|查询|最新|新闻|网页|浏览器|文件|目录|路径|桌面|微信|发送|执行|运行|脚本|终端|命令|代码|项目|源码|仓库|开源|排查|修复|开发|实现|重构|构建|部署|安装|配置|数据|导入|导出|表格|文档|图片|生成|拍照|定时|提醒|记忆|记住|回忆|[A-Za-z]:[\\/]/u.test(
      text,
    )
  ) {
    return false
  }
  return /^(?:你好|您好|嗨|hi|hello|在吗|早上好|中午好|下午好|晚上好|晚安|谢谢|多谢|哈哈+|嗯+|哦+|好+|行+|可以|收到|没事|算了|对|是|不是|知道了|明白了)[！!。.~～\s]*$/iu.test(
    text,
  )
}
