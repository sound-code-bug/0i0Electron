export interface DialogueToolSelection {
  browser: boolean
  desktop: boolean
  terminal: boolean
  clientActions: boolean
  interactions: boolean
}

const BROWSER_HINT =
  /(网页|网站|网址|浏览器|网上|侧边栏|小红书|知乎|百度|谷歌|bing|淘宝|京东|微博|B站|抖音|https?:\/\/|www\.|\.(?:com|cn|net|org)\b|搜索|搜一下|查一下|找一下|最新|实时|新闻|天气|汇率|股价|政策)/i

const DESKTOP_HINT =
  /(桌面|电脑|本地|文件|文件夹|目录|文档|表格|csv|excel|pdf|json|markdown|截图|图片|照片|相机|摄像头|系统信息|硬盘|下载目录|读取.{0,8}文件|写入.{0,8}文件)/i

const TERMINAL_HINT =
  /(终端|命令行|cmd|powershell|shell|命令|运行|执行|安装依赖|构建|编译|测试|脚本|代码|git|npm|pnpm|yarn|node|python|curl|wget)/i

const CLIENT_ACTION_HINT =
  /((打开|切换|修改|设置|调整|查看|创建|删除|启用|关闭|确认|取消|暂停).{0,12}(设置|主题|外观|通知|技能|页面|会话|角色|记忆|资料|偏好|任务|定时))|((设置|主题|外观|通知|技能|页面|会话|记忆|资料|偏好|任务|定时).{0,12}(打开|切换|修改|调整|查看|创建|删除|启用|关闭|确认|取消|暂停))|(定时|定期|每天|每周|每小时|间隔|提醒|以后.{0,8}(每次|定期))/i

const INTERACTION_HINT =
  /(选择|方案|确认|批准|授权|同意|拒绝|继续|取消)/i

/**
 * 只按当前消息选择需要下发的工具组。
 * 普通角色聊天不携带工具 schema，避免每轮都让模型预填充大量无关定义。
 */
export function selectDialogueToolGroups(
  message: string,
): DialogueToolSelection {
  const text = String(message ?? '').trim()
  if (!text) {
    return {
      browser: false,
      desktop: false,
      terminal: false,
      clientActions: false,
      interactions: false,
    }
  }

  const browser = BROWSER_HINT.test(text)
  const desktop = DESKTOP_HINT.test(text)
  const terminal = TERMINAL_HINT.test(text)
  const explicitClientAction = CLIENT_ACTION_HINT.test(text)
  const taskTools = browser || desktop || terminal || explicitClientAction
  const taskConfirmation = /(确认|同意|取消|暂停|恢复).{0,16}(任务|执行|方案|结果|定时)?/.test(
    text,
  )

  return {
    browser,
    desktop,
    terminal,
    // 可复用任务需要一并下发 Skill 创建能力，由模型判断是否值得沉淀。
    clientActions: taskTools || taskConfirmation,
    interactions: taskTools || INTERACTION_HINT.test(text),
  }
}
