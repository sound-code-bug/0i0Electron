export interface TerminalCommandReview {
  safe: boolean
  reason: string
}

const READ_ONLY_POWERSHELL_COMMANDS = new Set([
  'get-process',
  'get-ciminstance',
  'get-pnpdevice',
  'get-service',
  'get-computerinfo',
  'get-volume',
  'get-disk',
  'get-physicaldisk',
  'get-netadapter',
  'get-netip',
  'get-netipaddress',
  'get-netipconfiguration',
  'get-netroute',
  'get-host',
  'get-date',
  'get-uptime',
  'get-command',
  'get-help',
  'get-module',
  'get-location',
  'get-childitem',
  'get-content',
  'get-item',
  'get-filehash',
  'select-string',
  'resolve-path',
  'test-path',
])

const READ_ONLY_PIPELINE_COMMANDS = new Set([
  'where-object',
  'select-object',
  'sort-object',
  'measure-object',
  'select-string',
  'format-list',
  'format-table',
  'format-wide',
  'out-string',
])

const UNSAFE_COMMAND_PATTERN =
  /\b(?:remove|set|new|add|clear|copy|move|rename|start|stop|restart|suspend|resume|install|uninstall|update|invoke|export|import|enable|disable|register|unregister|mount|dismount|initialize|optimize|repair|reset|restore|save|exit)-/i
const UNSAFE_NATIVE_PATTERN =
  /\b(?:rm|rmdir|del|erase|diskpart|shutdown|reboot|takeown|icacls|reg\s+(?:add|delete|import)|sc\s+(?:create|delete|config)|curl|wget)\b/i
const UNSAFE_METHOD_PATTERN =
  /\.(?:kill|stop|delete|remove|set|write|clear|dispose)\s*\(/i
const READ_ONLY_CMD_COMMANDS = new Set([
  'dir',
  'type',
  'findstr',
  'tree',
  'where',
  'attrib',
  'fc',
  'more',
])

function commandName(stage: string): string {
  return stage.trim().split(/\s+/, 1)[0]?.toLowerCase() ?? ''
}

function unwrapPowerShell(command: string): string | null | undefined {
  const match = command.match(
    /^(?:powershell(?:\.exe)?|pwsh(?:\.exe)?)\s+-NoProfile\s+-Command\s+(?:"([\s\S]*)"|'([\s\S]*)')$/i,
  )
  if (match) return (match[1] ?? match[2] ?? '').trim()
  if (/^(?:powershell(?:\.exe)?|pwsh(?:\.exe)?)\b/i.test(command)) {
    return null
  }
  return undefined
}

function reviewPowerShell(script: string): TerminalCommandReview {
  const stages = script.split('|').map((stage) => stage.trim())
  if (stages.some((stage) => !stage)) {
    return { safe: false, reason: '命令管道不完整' }
  }

  const first = commandName(stages[0])
  if (!READ_ONLY_POWERSHELL_COMMANDS.has(first)) {
    return { safe: false, reason: '命令不在只读诊断白名单中' }
  }
  if (
    stages
      .slice(1)
      .some((stage) => !READ_ONLY_PIPELINE_COMMANDS.has(commandName(stage)))
  ) {
    return { safe: false, reason: '管道中包含非只读处理命令' }
  }

  return { safe: true, reason: '只读 PowerShell 诊断命令' }
}

export function reviewTerminalCommand(raw: string): TerminalCommandReview {
  const command = String(raw ?? '').trim()
  if (!command) return { safe: false, reason: '命令为空' }
  if (/[\r\n;`<>]/.test(command) || /\$\(/.test(command)) {
    return { safe: false, reason: '命令包含多语句、替换或输出重定向' }
  }
  if (
    UNSAFE_COMMAND_PATTERN.test(command) ||
    UNSAFE_NATIVE_PATTERN.test(command) ||
    UNSAFE_METHOD_PATTERN.test(command)
  ) {
    return { safe: false, reason: '命令包含写入、删除或进程控制操作' }
  }

  const powershellScript = unwrapPowerShell(command)
  if (powershellScript === null) {
    return { safe: false, reason: 'PowerShell 必须使用受支持的只读调用形式' }
  }
  if (powershellScript !== undefined) {
    return reviewPowerShell(powershellScript)
  }

  const stages = command.split('|').map((stage) => stage.trim())
  if (stages.length === 1) {
    const native = command.toLowerCase()
    if (
      /^(?:pwd|whoami|hostname|ver|ipconfig(?:\s+\/all)?|getmac|tasklist)$/i.test(
        native,
      ) ||
      /^(?:node|npm|pnpm|python|python3|php|java)\s+--?version$/i.test(native) ||
      /^dotnet\s+--info$/i.test(native) ||
      /^git\s+status(?:\s+--short)?$/i.test(native) ||
      /^git\s+branch\s+--show-current$/i.test(native)
    ) {
      return { safe: true, reason: '只读系统诊断命令' }
    }
  }

  const first = commandName(stages[0])
  /*
   * cmd 下浏览和读取用户内容同样属于只读操作。
   * 重定向、多语句和危险命令已在前面被拒绝，这里只放行固定读取命令。
   */
  if (
    stages.length === 1 &&
    READ_ONLY_CMD_COMMANDS.has(first)
  ) {
    return { safe: true, reason: '只读文件与目录命令' }
  }
  if (
    stages.length > 1 &&
    READ_ONLY_CMD_COMMANDS.has(first) &&
    stages
      .slice(1)
      .every((stage) =>
        ['findstr', 'more', 'sort'].includes(commandName(stage)),
      )
  ) {
    return { safe: true, reason: '只读文件与目录命令' }
  }
  if (
    READ_ONLY_POWERSHELL_COMMANDS.has(first) &&
    stages
      .slice(1)
      .every((stage) => READ_ONLY_PIPELINE_COMMANDS.has(commandName(stage)))
  ) {
    return reviewPowerShell(command)
  }

  return { safe: false, reason: '命令未通过只读自审' }
}
