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

/**
 * 语音条缓存记录（与后端约定字段，voice_bar 扩展同名）：
 * audio_url / audio_path / duration_seconds / text / emotion /
 * voice_profile_version / cache_key / cache_hit。
 *
 * 合成请求带 cache_key + text + emotion + intensity +
 * voice_profile_version（已知时）+ audio_path（仅有路径时）；
 * 后端命中 cache_key / audio_path 时应返回同一文件并标
 * cache_hit=true，不再合成/计费（带旧版本重播也命中旧文件，
 * 不因音色档案已更新而重新合成）。
 * 响应可以是音频流，也可以是 JSON（字段在 data 或顶层）。
 * 统一契约（前后端双兼容，见 docs/voice-profile.md「语音缓存契约」）：
 * - JSON 字段：audio_url / audio_path / duration_seconds（与旧名
 *   duration 同值）/ text / emotion / intensity /
 *   voice_profile_version（字符串）/ cache_key / cache_hit。
 * - 响应头两套同义并存，前端都认：x-audio-url|x-tts-audio-url、
 *   x-audio-path|x-tts-audio-path、x-duration-seconds|x-tts-duration、
 *   x-voice-profile-version|x-tts-voice-profile-version、
 *   x-cache-key|x-tts-cache-key、x-cache-hit(1/0)|x-tts-cache(hit/miss)。
 * 新合成时前端尚不知道当前音色档案版本，cache_key 的版本段为 current，
 * 后端须先解析实际版本再规范化 cache_key 并回传，前端以回传值为准落记录；
 * 重播旧条时带旧条的 cache_key + voice_profile_version，音色变更不影响旧条。
 */
export interface VoiceBarRecord {
  audio_url?: string;
  audio_path?: string;
  duration_seconds?: number;
  text: string;
  emotion?: string;
  intensity?: number;
  voice_profile_version?: string;
  cache_key: string;
  cache_hit?: boolean;
}

export interface SynthesizeSpeechResult {
  /** 本次可直接播放的 URL（blob 或后端 audio_url） */
  url: string;
  record: VoiceBarRecord;
  voice?: string;
}

function hashSpeechKey(value: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < value.length; i += 1) {
    const ch = value.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${(h2 >>> 0).toString(16).padStart(8, "0")}${(h1 >>> 0).toString(16).padStart(8, "0")}`;
}

export function buildVoiceCacheKey(input: {
  agentId?: number;
  text: string;
  emotion?: string;
  intensity?: number;
  voiceProfileVersion?: string;
  /**
   * 实际合成用的音色 / 模型 / 语速（设置页「应用到普通语音回复」开启时传入）。
   * 纳入缓存键后，换音色或语速会生成新音频，不会命中旧音色的缓存；
   * 不传时与历史键完全一致，旧语音条重播仍命中原文件。
   */
  voice?: string;
  voiceModelId?: number | null;
  speed?: number;
}): string {
  const version = String(input.voiceProfileVersion ?? "").trim() || "current";
  const voice = String(input.voice ?? "").trim();
  const voiceModelId =
    typeof input.voiceModelId === "number" && input.voiceModelId > 0
      ? input.voiceModelId
      : null;
  const speed =
    typeof input.speed === "number" && Number.isFinite(input.speed)
      ? Math.round(input.speed * 100) / 100
      : null;
  const digest = hashSpeechKey(JSON.stringify([
    input.agentId ?? 0,
    input.text,
    input.emotion ?? "",
    typeof input.intensity === "number" ? input.intensity : null,
    version,
    // 只有显式指定音色/语速时才改变摘要段，历史键保持不变。
    ...(voice || voiceModelId || (speed !== null && speed !== 1)
      ? [voice, voiceModelId, speed]
      : []),
  ]));
  return `tts:v1:${input.agentId ?? 0}:${encodeURIComponent(version)}:${digest}`;
}

export function resolveAudioUrl(url?: string): string | undefined {
  const value = String(url ?? "").trim();
  if (!value) return undefined;
  if (/^(https?:|blob:|data:)/i.test(value)) return value;
  const base = resolveApiBaseURL().replace(/\/+$/, "");
  if (value.startsWith("/")) {
    try {
      return `${new URL(base).origin}${value}`;
    } catch {
      return `${base}${value}`;
    }
  }
  return `${base}/${value}`;
}

/* 同一会话内跨组件共享的已合成音频：工具刚播完的语音条点击重播直接复用，
 * 不再请求合成。只存 blob/远程 URL，刷新后靠 voice_bar.audio_url 或
 * 本地持久化记录（见下）复用。 */
const rememberedAudio = new Map<string, { url: string; record: VoiceBarRecord }>();
const REMEMBERED_AUDIO_LIMIT = 20;

export function rememberVoiceAudio(cacheKey: string, url: string, record: VoiceBarRecord) {
  if (!cacheKey || !url) return;
  const existing = rememberedAudio.get(cacheKey);
  if (existing && existing.url !== url && existing.url.startsWith("blob:")) {
    URL.revokeObjectURL(existing.url);
  }
  rememberedAudio.delete(cacheKey);
  rememberedAudio.set(cacheKey, { url, record });
  while (rememberedAudio.size > REMEMBERED_AUDIO_LIMIT) {
    const oldestKey = rememberedAudio.keys().next().value;
    if (oldestKey === undefined) break;
    const oldest = rememberedAudio.get(oldestKey);
    rememberedAudio.delete(oldestKey);
    if (oldest?.url.startsWith("blob:")) URL.revokeObjectURL(oldest.url);
  }
}

export function getRememberedVoiceAudio(cacheKey?: string) {
  if (!cacheKey) return undefined;
  const hit = rememberedAudio.get(cacheKey);
  if (hit) {
    rememberedAudio.delete(cacheKey);
    rememberedAudio.set(cacheKey, hit);
  }
  return hit;
}

export function forgetVoiceAudio(cacheKey?: string) {
  if (!cacheKey) return;
  const hit = rememberedAudio.get(cacheKey);
  rememberedAudio.delete(cacheKey);
  if (hit?.url.startsWith("blob:")) URL.revokeObjectURL(hit.url);
}

/* 无 audio_url 的历史条首次重播合成后，若后端回传 audio_url/audio_path，
 * 把记录落到本地（按语音条别名 + cache_key 双索引），刷新后重播直接播
 * 缓存 URL、不调合成；后端未回传时只能靠会话内缓存，刷新后仍需合成一次。 */
const VOICE_BAR_STORAGE_KEY = "0i0:voice-bar-cache:v1";
const VOICE_BAR_STORAGE_LIMIT = 100;

type StoredVoiceBar = VoiceBarRecord & { updated_at: number };

function readStoredVoiceBars(): Record<string, StoredVoiceBar> {
  try {
    const raw = globalThis.localStorage?.getItem(VOICE_BAR_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : null;
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, StoredVoiceBar>)
      : {};
  } catch {
    return {};
  }
}

export function persistVoiceBarRecord(alias: string, record: VoiceBarRecord) {
  if (!record.audio_url && !record.audio_path) return;
  try {
    const all = readStoredVoiceBars();
    const stored: StoredVoiceBar = { ...record, updated_at: Date.now() };
    if (alias) all[alias] = stored;
    if (record.cache_key) all[record.cache_key] = stored;
    const keys = Object.keys(all);
    if (keys.length > VOICE_BAR_STORAGE_LIMIT) {
      keys
        .sort((a, b) => (all[a].updated_at ?? 0) - (all[b].updated_at ?? 0))
        .slice(0, keys.length - VOICE_BAR_STORAGE_LIMIT)
        .forEach((key) => delete all[key]);
    }
    globalThis.localStorage?.setItem(VOICE_BAR_STORAGE_KEY, JSON.stringify(all));
  } catch {
    /* 本地存储不可用时退化为会话内缓存 */
  }
}

export function readPersistedVoiceBarRecord(
  ...keys: Array<string | undefined>
): VoiceBarRecord | undefined {
  const all = readStoredVoiceBars();
  for (const key of keys) {
    if (key && all[key]?.audio_url) return all[key];
    if (key && all[key]?.audio_path) return all[key];
  }
  return undefined;
}

export function forgetPersistedVoiceBarRecord(...keys: Array<string | undefined>) {
  try {
    const all = readStoredVoiceBars();
    let changed = false;
    for (const key of keys) {
      if (key && all[key]) {
        delete all[key];
        changed = true;
      }
    }
    if (changed) {
      globalThis.localStorage?.setItem(VOICE_BAR_STORAGE_KEY, JSON.stringify(all));
    }
  } catch {
    /* ignore */
  }
}

export interface SynthesizeSpeechOptions {
  voice?: string;
  speed?: number;
  /** 音调档位 -12 到 12，0 为原调；省略时用专属音色档案保存的音调 */
  pitch?: number;
  style?: string;
  /** 情绪与强度：由大模型决定，这里只透传给后端语音接口演绎。 */
  emotion?: string;
  intensity?: number;
  modelId?: number;
  agentId?: number;
  /** 已知缓存键（重播旧条）时原样带上，后端命中返回同一文件 */
  cacheKey?: string;
  /** 旧条的音色档案版本；新合成未知时省略，由后端解析后回传 */
  voiceProfileVersion?: string;
  /** 只有路径没有 URL 时带上，请后端按路径返回同一文件 */
  audioPath?: string;
  /** 合成结果是否进入会话内共享缓存（语音条路径用；通话等自行 revoke 的不要开） */
  remember?: boolean;
}

function boolHeader(value: string | null): boolean | undefined {
  if (value === null) return undefined;
  const normalized = value.trim().toLowerCase();
  if (normalized === "1" || normalized === "true" || normalized === "hit") {
    return true;
  }
  if (normalized === "0" || normalized === "false" || normalized === "miss") {
    return false;
  }
  return undefined;
}

/**
 * 响应头双兼容：前端约定名（x-audio-url 等）与后端旧名
 * （x-tts-audio-url 等）同义，后端两套都发，这里任一读到即可。
 * 跨域时这些头必须在后端 CORS Access-Control-Expose-Headers 里，
 * 否则浏览器/Electron 渲染层读不到（headers.get 返回 null）。
 */
function headerFirst(
  headers: Headers,
  ...names: string[]
): string | undefined {
  for (const name of names) {
    const value = headers.get(name);
    if (value !== null && value !== "") return value;
  }
  return undefined;
}

function cacheHitFromHeaders(headers: Headers): boolean | undefined {
  return (
    boolHeader(headers.get("x-cache-hit")) ??
    boolHeader(headers.get("x-tts-cache-hit")) ??
    boolHeader(headers.get("x-tts-cache"))
  );
}

function numberOrUndefined(value: unknown): number | undefined {
  const num = Number(value);
  return Number.isFinite(num) && num > 0 ? num : undefined;
}

/** 请求一段语音并返回播放 URL + 缓存记录（voice_bar 字段）。 */
export async function synthesizeSpeechWithMeta(
  text: string,
  options: SynthesizeSpeechOptions = {},
  signal?: AbortSignal,
): Promise<SynthesizeSpeechResult> {
  const spokenText = text.slice(0, 600);
  const cacheKey =
    options.cacheKey ||
    buildVoiceCacheKey({
      agentId: options.agentId,
      text: spokenText,
      emotion: options.emotion,
      intensity: options.intensity,
      voiceProfileVersion: options.voiceProfileVersion,
      voice: options.voice,
      voiceModelId: options.modelId,
      speed: options.speed,
    });
  const response = await clientFetch(
    `${resolveApiBaseURL()}/client/voice/synthesize`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text: spokenText,
        cache_key: cacheKey,
        ...(options.voiceProfileVersion
          ? { voice_profile_version: options.voiceProfileVersion }
          : {}),
        ...(options.audioPath ? { audio_path: options.audioPath } : {}),
        ...(options.voice ? { voice: options.voice } : {}),
        ...(options.emotion ? { emotion: options.emotion } : {}),
        ...(typeof options.intensity === "number"
          ? { intensity: options.intensity }
          : {}),
        ...(options.style ? { style: options.style } : {}),
        ...(typeof options.speed === "number" ? { speed: options.speed } : {}),
        ...(typeof options.pitch === "number" ? { pitch: options.pitch } : {}),
        ...(options.modelId ? { voice_model_id: options.modelId } : {}),
        ...(options.agentId ? { agent_id: options.agentId } : {}),
      }),
      signal,
    },
  )

  const contentType = response.headers.get("content-type") ?? ""
  const headerRecord = (): VoiceBarRecord => ({
    audio_url: headerFirst(response.headers, "x-audio-url", "x-tts-audio-url"),
    audio_path: headerFirst(response.headers, "x-audio-path", "x-tts-audio-path"),
    duration_seconds: numberOrUndefined(
      headerFirst(response.headers, "x-duration-seconds", "x-tts-duration"),
    ),
    text: spokenText,
    emotion: options.emotion,
    intensity: options.intensity,
    voice_profile_version:
      headerFirst(
        response.headers,
        "x-voice-profile-version",
        "x-tts-voice-profile-version",
      ) ||
      options.voiceProfileVersion ||
      undefined,
    cache_key:
      headerFirst(response.headers, "x-cache-key", "x-tts-cache-key") || cacheKey,
    cache_hit: cacheHitFromHeaders(response.headers),
  });

  if (response.ok && contentType.startsWith("audio/")) {
    const url = URL.createObjectURL(await response.blob())
    const record = headerRecord();
    if (options.remember) {
      // 有远程 URL 时缓存远程地址（blob 播完可回收）；没有才缓存 blob 本身。
      rememberVoiceAudio(record.cache_key, resolveAudioUrl(record.audio_url) ?? url, record);
      if (record.cache_key !== cacheKey) {
        rememberVoiceAudio(cacheKey, resolveAudioUrl(record.audio_url) ?? url, record);
      }
    }
    return { url, record, voice: response.headers.get("x-tts-voice") || undefined };
  }

  const payload = (await response.json().catch(() => null)) as {
    info?: string
    message?: string
    data?: Record<string, unknown>
    [key: string]: unknown
  } | null
  const data = (payload?.data && typeof payload.data === "object"
    ? payload.data
    : payload) as Record<string, unknown> | null
  const audioUrl = resolveAudioUrl(
    String(
      data?.audio_url ??
        headerFirst(response.headers, "x-audio-url", "x-tts-audio-url") ??
        "",
    ),
  );
  if (!response.ok || !audioUrl) {
    throw new Error(payload?.info || payload?.message || "语音合成失败")
  }
  const record: VoiceBarRecord = {
    audio_url:
      String(
        data?.audio_url ??
          headerFirst(response.headers, "x-audio-url", "x-tts-audio-url") ??
          "",
      ) || undefined,
    audio_path:
      String(
        data?.audio_path ??
          headerFirst(response.headers, "x-audio-path", "x-tts-audio-path") ??
          "",
      ) || undefined,
    // duration_seconds 与后端旧名 duration 同义，两者都认。
    duration_seconds:
      numberOrUndefined(data?.duration_seconds) ??
      numberOrUndefined(data?.duration) ??
      numberOrUndefined(
        headerFirst(response.headers, "x-duration-seconds", "x-tts-duration"),
      ),
    text: String(data?.text ?? spokenText),
    emotion: String(data?.emotion ?? options.emotion ?? "") || undefined,
    intensity:
      typeof data?.intensity === "number" ? data.intensity : options.intensity,
    voice_profile_version:
      String(
        data?.voice_profile_version ??
          headerFirst(
            response.headers,
            "x-voice-profile-version",
            "x-tts-voice-profile-version",
          ) ??
          options.voiceProfileVersion ??
          "",
      ) || undefined,
    cache_key: String(
      data?.cache_key ??
        headerFirst(response.headers, "x-cache-key", "x-tts-cache-key") ??
        cacheKey,
    ),
    cache_hit:
      typeof data?.cache_hit === "boolean"
        ? data.cache_hit
        : cacheHitFromHeaders(response.headers),
  };
  if (options.remember) {
    rememberVoiceAudio(record.cache_key, audioUrl, record);
    if (record.cache_key !== cacheKey) rememberVoiceAudio(cacheKey, audioUrl, record);
  }
  return {
    url: audioUrl,
    record,
    voice: response.headers.get("x-tts-voice") || undefined,
  };
}

/** 请求一段语音，返回可直接播放的 URL（旧调用方兼容，不进共享缓存）。 */
export async function synthesizeSpeech(
  text: string,
  options: SynthesizeSpeechOptions = {},
  signal?: AbortSignal,
): Promise<string> {
  const result = await synthesizeSpeechWithMeta(
    text,
    { ...options, remember: options.remember ?? false },
    signal,
  );
  return result.url;
}
