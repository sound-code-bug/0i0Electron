import { clientFetch } from "@/services/api"
import { resolveApiBaseURL } from "@/utils/request"

/**
 * 语音合成的文本切分与请求。
 *
 * 从原来的通话面板组件里抽出来：这些是纯函数，和 UI 无关，
 * 放在 services 下不会让页面组件互相 import。
 */

/**
 * 把文本按句子切开，逐句合成。
 *
 * TTS 接口单次上限 600 字，而模型的回答常常更长。整段截断会丢掉后半句，
 * 这里按中文标点切句，逐句请求并依次播放，第一句到了就能先开口。
 */
/**
 * 括注里是否含「需要念出来」的实质信息。
 *
 * 判据是出现下列任一特征就算实质内容，保留括注：
 * - 路径分隔符或盘符（H:\0i0\..、/usr/bin）
 * - 小数点连接的版本号（v1.2.6、1.2）
 * - 较长的英文标识符（API、fileName）
 * 只有「靠过去挨了挨」「小声」「叹气」这类纯中文动作/语气才会被判为表演性。
 */
function isInformativeAside(inner: string): boolean {
  const value = String(inner ?? "").trim()
  if (!value) return false
  if (/[\\/]/.test(value)) return true
  // 版本号 / 小数：数字中间或前后带点
  if (/\d+(?:\.\d+)+/.test(value)) return true
  // 纯数字（如「3 个文件」）也算有效信息
  if (/^\s*\d+\s*$/.test(value)) return true
  // 英文标识符：连续两个以上字母
  if (/[A-Za-z]{2,}/.test(value)) return true
  return false
}

export function splitForSpeech(text: string, limit = 500): string[] {
  const clean = String(text ?? "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    /*
     * 去掉括注。
     *
     * 角色台词里的括号是「（靠过去挨了挨）」「（小声）」这类动作/语气描述，
     * 属于给人看的表现，不该念出来——TTS 会把括号里的字一字不差读成
     * 「靠过去挨了挨」，听起来像旁白在念剧本。
     * 中文全角括号、英文圆括号、方头括号都按同一规则处理；
     * 只删成对括注，落单的括号原样保留，避免误删正常括号内容。
     */
    /*
     * 只删「表演性」括注，保留有实际信息的括注。
     *
     * 判断依据：括注里如果含路径分隔符、盘符、数字、英文标识符，
     * 多半是文件名、命令、代码片段这类需要念出来的内容，不能删；
     * 其余（「靠过去挨了挨」「小声」「叹气」）是动作与语气描述，去掉。
     */
    .replace(/（([^（）]*)）/g, (match, inner: string) =>
      isInformativeAside(inner) ? match : " ",
    )
    .replace(/\(([^()]*)\)/g, (match, inner: string) =>
      isInformativeAside(inner) ? match : " ",
    )
    .replace(/【([^【】]*)】/g, (match, inner: string) =>
      isInformativeAside(inner) ? match : " ",
    )
    .replace(/[*_`#>]/g, "")
    // 删除括注后可能留下连续标点（「，。（」），收成单个。
    .replace(/[，,]\s*(?=[。！？!?])/g, "")
    .replace(/([。！？!?])\1+/g, "$1")
    .replace(/\s+/g, " ")
    .trim()
  if (!clean) return []

  const sentences = clean.split(/(?<=[。！？!?；;\n])/).filter(Boolean)
  const chunks: string[] = []
  let buffer = ""
  for (const sentence of sentences) {
    if (buffer.length + sentence.length > limit) {
      if (buffer) chunks.push(buffer)
      if (sentence.length > limit) {
        for (let i = 0; i < sentence.length; i += limit) {
          chunks.push(sentence.slice(i, i + limit))
        }
        buffer = ""
      } else {
        buffer = sentence
      }
    } else {
      buffer += sentence
    }
  }
  if (buffer) chunks.push(buffer)
  // 纯标点、省略号或空白没有朗读意义，送给 TTS 会被上游判为无可读文本。
  return chunks.filter((chunk) => /[\p{L}\p{N}]/u.test(chunk))
}

/** 请求一段语音，返回可直接播放的 blob URL。 */
export async function synthesizeSpeech(
  text: string,
  options: {
    voice?: string;
    speed?: number;
    style?: string;
    modelId?: number;
    agentId?: number;
  } = {},
  signal?: AbortSignal,
): Promise<string> {
  const response = await clientFetch(
    `${resolveApiBaseURL()}/client/voice/synthesize`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text: text.slice(0, 600),
        ...(options.voice ? { voice: options.voice } : {}),
        ...(options.style ? { style: options.style } : {}),
        ...(typeof options.speed === "number" ? { speed: options.speed } : {}),
        ...(options.modelId ? { voice_model_id: options.modelId } : {}),
        ...(options.agentId ? { agent_id: options.agentId } : {}),
      }),
      signal,
    },
  )

  const contentType = response.headers.get("content-type") ?? ""
  if (!response.ok || !contentType.startsWith("audio/")) {
    const payload = (await response.json().catch(() => null)) as {
      info?: string
      message?: string
    } | null
    throw new Error(payload?.info || payload?.message || "语音合成失败")
  }
  return URL.createObjectURL(await response.blob())
}
