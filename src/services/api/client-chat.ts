/**
 * 客户端对话 API（SSE 流式 + 会话管理）。
 *
 * 对应后端路由（需要 customerAuth token）：
 * - POST   /client/files/upload                           上传可读取文本的附件
 * - POST   /client/chat                                   流式对话（SSE）
 * - GET    /client/conversations                          对话列表
 * - GET    /client/conversations/{uuid}/messages           对话消息历史
 * - DELETE /client/conversations/{uuid}                    删除对话
 * - DELETE /client/conversations                           批量删除所有对话
 * - POST   /client/chat/regenerate                        重新生成 AI 回复
 * - PUT    /client/conversations/{uuid}/messages/{id}      编辑用户消息并重发
 */
import {
  get,
  put,
  post,
  del,
  upload,
  isRequestError,
  RequestError,
  ErrorKind,
  resolveApiBaseURL,
} from "@/utils/request";
import { clientFetch } from "./index";
import type { ApiResult } from "./index";
import type { ApiResp } from "./client-characters";
import type { ClientRuntimeContext } from "@/services/client-context";
import type { SupervisionEvent } from "@/services/supervision";

/** API 基地址：Web 走同源 /Api，Electron 自动使用正式域名。 */
const API_BASE_URL = resolveApiBaseURL();

/** 对话消息（后端返回字段为 snake_case） */
export interface ChatMessageTool {
  id: string;
  name: string;
  arguments: string;
  status: "running" | "done" | "error";
  result?: string;
}

export interface WebSearchSite {
  name: string;
  host: string;
  icon?: string;
}

export interface WebSearchResult {
  title: string;
  url: string;
  snippet?: string;
  site_name?: string;
}

export interface WebSearchSummary {
  count: number;
  sites: WebSearchSite[];
  results?: WebSearchResult[];
  status?: string;
}

export interface DialogueVideo {
  url: string;
  cover_url?: string;
  duration?: number;
  aspect_ratio?: string;
  resolution?: string;
  task_id?: number;
  points_consumed?: number;
}

export interface ChatMessage {
  id: number;
  role: "user" | "assistant" | "system";
  content: string;
  created_at: string;
  /** 毫秒时间戳（时间分隔 / 排序用，优先于 created_at 解析） */
  ts?: number;
  reasoning_content?: string;
  prompt_tokens?: number;
  completion_tokens?: number;
  total_tokens?: number;
  /** 本轮消耗积分（历史接口按消息回填） */
  points_consumed?: number;
  /** 历史消息中聚合的工具调用记录（Function Calling 中间消息合并到回复） */
  tools?: ChatMessageTool[];
  /** 图片消息地址（图片生成消息，历史接口从 JSON 内容提取） */
  image_url?: string;
  /** 消息类型标记（后端扩展消息类型） */
  msg_type?: string;
  /** 剧情消息解析后的结构化内容 */
  metadata?: {
    narration?: string;
    dialogue?: Array<{ speaker?: string; content?: string }>;
    choices?: Array<{ id?: string; text?: string }>;
    /** 本轮生成前实际注入的长期记忆条数 */
    agent_memory_used?: number;
    /** 服务端是否仍在等待客户端工具结果 */
    pending_tool_calls?: boolean;
    /** 本轮服务端联网检索来源摘要 */
    web_search?: WebSearchSummary;
    /** 另一位角色来串门留下的留言 */
    visit?: boolean;
    visit_from_label?: string;
    visit_from_agent_id?: number | null;
    visit_from_avatar?: string | null;
    /** 用户上传的图片相对路径 */
    images?: string[];
    /** 用户附带的本地文件（正文未上传） */
    local_files?: Array<{
      name?: string;
      path?: string;
      size?: number;
      extension?: string;
    }>;
    /** 本轮上传的可读取文件 */
    files?: Array<{
      id?: number;
      name?: string;
      extension?: string;
      size?: number;
      truncated?: boolean;
    }>;
    /** 本轮耗时（毫秒）：后端落库时写入，与 llm_logs 的 total_ms 同源 */
    elapsed_ms?: number;
    /** 本轮扣费完成时的余额快照，用于刷新历史后继续展示剩余积分 */
    remaining_points?: number;
    /** 已生成并持久化的视频 */
    video?: DialogueVideo;
  };
}

/** 对话会话列表项 */
export interface Conversation {
  id: number;
  uuid: string;
  agent_id: number;
  text_model: string;
  title: string;
  last_message_at: string;
  created_at: string;
  agent_name?: string | null;
  agent_icon?: string | null;
  last_message_content?: string;
  /** 微信式未读数：最后已读之后的对方消息数（进入会话即清零） */
  unread_count: number;
  /** 该会话是否开启虚拟生命（每个会话独立配置） */
  virtual_life_enabled?: boolean | number;
  /** 该会话是否开启心跳主动消息 */
  proactive_enabled?: boolean | number;
  /** 会话类型：1=普通对话 2=群聊 */
  conv_type?: number;
  /** 群聊/剧情成员：兼容后端返回成员 ID 或成员对象 */
  members?: Array<
    | number
    | string
    | {
        id?: number | string;
        agent_id?: number | string;
        name?: string;
        icon?: string;
      }
  >;
  /** 剧情群聊的剧情名称 */
  story_name?: string | null;
  /** 剧情会话的当前状态（场景、章节、模型估算进度等） */
  story_state?: null | Record<string, unknown>;
}

/** 后端分页返回结构 */
export interface ConversationPage {
  data: Conversation[];
  iTotalRecords: number;
  iTotalDisplayRecords: number;
  page: number;
  pageSize: number;
}

/**
 * 对话消息历史响应（请求层不解包 {status, info, data}，此处 data 与后端返回一致）。
 *
 * 注意：messages 在 data 内部；读取历史用 res.data.messages，不要误以为已解包。
 */
export interface ConversationMessagesResponse {
  status?: number;
  info?: string;
  data: {
    conversation_id: string;
    agent_id: number;
    agent?: { name: string; icon: string } | null;
    title: string;
    text_model: string;
    messages: ChatMessage[];
    /** 是否还有更早的消息（用于向上滚动分页） */
    has_more?: boolean;
    /** 下一页应传入的 before_id（当前页最旧消息 id） */
    next_before_id?: number | null;
    /** 正序模式（order=asc）下，下一页应传入的 after_id（当前页最新消息 id） */
    next_after_id?: number | null;
    /** 本页的排序方式 */
    order?: 'asc' | 'desc';
    total_messages?: number;
    limit?: number;
  };
}

/** 流式对话请求 */
export interface ChatRequest {
  /** 对话 uuid（新对话不传） */
  conversationUuid?: string;
  message: string;
  /** 编辑已有用户消息：传目标消息 id，请求会走 PUT 并删除其后的回复 */
  editMessageId?: number;
  /** 关联技能/专家 id（可选） */
  skillId?: number;
  /** 多个技能 id（可选） */
  skillIds?: number[];
  /** 技能实时查询参数（可选）：技能接口的查询值，例如卡号/单号/关键词；
   *  不传时后端从消息中自动提取 */
  queryValue?: string;
  /** 指定 Agent ID（不传取默认 Agent） */
  agentId?: number;
  /**
   * 本轮用哪个模型（可省略，省略即用角色默认模型）。
   *
   * 只有自建模型才需要带：服务端按 model_id 读地址与参数，Key 从这里临时传，
   * 用完即弃、不落库。平台模型不传这个字段。
   */
  userModel?: {
    agent_id: number;
    model_id: number;
    api_keys: string[];
  };
  /** 群聊：每个成员各自选的自建模型，服务端只取本轮发言人那一份 */
  userModels?: Array<{
    agent_id: number;
    model_id: number;
    api_keys: string[];
  }>;
  /** 工具定义列表（Function Calling，可选） */
  tools?: unknown[];
  /** 工具 id 列表：聊天只传 id，服务端按注册表还原 schema */
  toolIds?: number[];
  /** 强制模型进入工具循环；桌面任务未完成时持续要求下一次工具调用 */
  toolChoice?:
    | "auto"
    | "none"
    | "required"
    | { type: "function"; function: { name: string } };
  /** 使用后端数据库中的工具集，由后端 LLM 筛选本轮真正需要的工具 */
  useAgentTools?: boolean;
  /** 本地工具执行结果（续传，可选） */
  toolResults?: ToolResultPayload[];
  /** 触发工具调用的助手思考内容（think 模式下必须随 tool_results 回传） */
  assistantReasoningContent?: string;
  /** 是否流式返回（可选，默认 true） */
  stream?: boolean;
  /** 是否分段回复（可选，默认 true） */
  splitReply?: boolean;
  /** 技能自动匹配（默认开启；关闭后只使用手动选中的 skillIds） */
  skillAutoMatch?: boolean;
  /** 兼容旧客户端：已预加载的完整本地 SKILL.md 上下文 */
  localSkillContext?: string;
  /** 兼容旧客户端：已经渲染成文本的本地技能目录 */
  localSkillCatalog?: string;
  /**
   * 本地 Skill/插件候选。客户端只上报名称与描述，后端模型自行判断
   * 是否需要加载某个 Skill，以及使用哪个插件能力组。
   */
  localSkills?: Array<{
    id: string;
    name: string;
    description: string;
    kind: "skill" | "plugin";
  }>;
  /** 首页选择的角色、剧情或技能，仅作为当前轮附加资源 */
  contextBindings?: HomeContextBinding[];
  /** 用户上传的图片：http(s) URL 或 data:image base64（可选，最多 4 张） */
  images?: string[];
  /**
   * 私有画面（桌面截图 / 摄像头 / 浏览器可见区域）。
   *
   * 只作为本轮模型输入，服务端禁止落盘、禁止写入消息 metadata 或 tools。
   * 默认策略是根本不上传，由 private-image-policy 在组装请求时挡住。
   */
  privateImages?: string[];
  /** 图片只作为本轮模型输入，不写入会话附件或历史元数据。 */
  ephemeralImages?: boolean;
  /** 已通过 /client/files/upload 上传的文件 ID（可选，最多 4 个） */
  fileIds?: number[];
  /** 本地文件引用：只传路径/元数据，正文不上传服务端 */
  localFiles?: Array<{
    name: string;
    path: string;
    size: number;
    extension: string;
  }>;
  /** 思考模式：auto / enabled / disabled（默认 auto） */
  thinkingMode?: "auto" | "enabled" | "disabled";
  /**
   * 覆盖模型级 top-p（核采样阈值）。
   *
   * 不传时后端使用模型自己的配置，模型也没配就完全不下发；
   * 传了也只在后台该模型开启「展示 Top-p 参数」时生效。
   */
  topP?: number;
  /** 会话 uuid（新对话不传，与 conversationUuid 互为别名，后者优先） */
  uuid?: string;
  /** 允许在已有对话中切换 Agent（微信路由使用，避免已有会话绑定旧角色导致微信角色选择失效） */
  allowAgentSwitch?: boolean;
  /** 当前客户端身份与真实能力，用于避免模型反问“你用的什么客户端”。 */
  clientContext?: ClientRuntimeContext;
  /** 当前 Agent 的本地 SOUL.md 内容，由客户端在发送时读取 */
  clientSoul?: string;
  /** 本地记忆索引全文与最近三条正文，由 Electron 主进程按需构建 */
  clientMemoryContext?: string;
  /** 本地记忆上下文的内容指纹：hash 命中服务端缓存时可不传全文 */
  clientMemoryHash?: string;
  /** 身份状态（记忆/心情/traits），由客户端调用 identity 技能生成 */
  identityContext?: string;
  /** 对话页的虚拟生命开关；为 false 时后端不注入情绪/关系/自主生活 */
  virtualLifeEnabled?: boolean;
  /**
   * 任务轮「只说不做」的推动信号。
   *
   * 任务模式里模型有时只写一句过程旁白（「我先翻一下目录」）却不发起
   * tool_call，客户端如果按「没工具调用 = 说完了」收尾，任务就断在半路。
   * 置为 true 时服务端不重复落库用户消息、不做闲聊收缩，只在末尾追加
   * 一段「直接动手，别只描述」的指令，让模型把这一轮继续做完。
   */
  taskNudge?: boolean;
  /**
   * 本次请求是同一用户回合里的工具续轮。
   *
   * 置为 true 时 message 可以为空：服务端据此跳过决策模型、输入风控和
   * 记忆召回这些「新用户回合」才需要的步骤，直接用历史 + tool_results
   * 继续推理。不带这个标记时，空 message 仍会被拒绝。
   */
  toolContinuation?: boolean;
  /**
   * 本次推动轮的结构化触发原因。
   *
   * 只在 taskNudge 为 true 时带。服务端据此把「为什么推」落进
   * agent_task_events，用于统计和排查；不参与任何决策。
   */
  supervisionEvent?: SupervisionEvent;
}

/** 本地工具调用结果（回传给后端继续工具循环） */
export interface ToolResultPayload {
  tool_call_id: string;
  name: string;
  arguments: string;
  content: string;
  /**
   * 仅在前端工具轮内部传递的图片数据；不会写入 tool_results。
   * 摄像头抓帧后会在下一次模型请求的 images 字段中发送。
   */
  clientImages?: string[];
}

/** SSE 事件载荷 */
export interface SSEPayload {
  [key: string]: unknown;
}

/** SSE 事件回调 */
export type SSEHandler = (event: string, payload: SSEPayload) => void;

export interface ParseSSEStreamOptions {
  /**
   * 连接空闲超时。服务端发送数据会重置计时；设为 0 可关闭。
   * 部分代理会保持 SSE 连接不关闭，空闲超时用于避免调用方永久停在生成态。
   */
  idleTimeoutMs?: number;
}

/** 编辑消息请求 */
export interface EditMessageRequest {
  content: string;
}

/** 文生图 / 图改图请求 */
export interface ImageReference {
  /**
   * 参考维度。前六种是人物/服装/体型类，后六种是画面元素类；
   * 后端 ImageGenerationService 为每种类型定义了独立的约束说明。
   */
  type:
    | "source"
    | "face"
    | "character"
    | "action"
    | "garment"
    | "body"
    | "expression"
    | "hair"
    | "scene"
    | "lighting"
    | "props"
    | "furniture";
  image: string;
  weight?: number;
  /** 这张参考图对应谁（人物名/物件名），多人物参考时用于身份映射 */
  label?: string;
}

export interface ImageGenerateRequest {
  /** 画面描述（必填） */
  prompt: string;
  /** 尺寸，如 1024x768（可选，默认 4:3） */
  size?: string;
  /** 指定图片生成模型（可选，匹配 iot_ai_model 的 model/name；缺省用后台默认文生图模型） */
  model?: string;
  /** 当前对话 Agent ID（可选，缺省时按 model 或默认模型；对话内生成应传此值以使用 Agent 配置的图片模型） */
  agentId?: number;
  /** 当前会话 uuid（可选，后端可据此绑定 Agent 解析图片模型） */
  uuid?: string;
  /** 图片来源页面；只影响生成历史归类，不影响模型能力。 */
  source?: "conversation" | "image_generation";
  /** 结构化参考图；后端会按类型生成明确约束 */
  references?: ImageReference[];
  /** 兼容旧调用的通用参考图：URL 或 data:image base64（可选，最多 4 张） */
  images?: string[];
  /** 生成数量，范围 1-4；是否支持多图由具体图片模型决定 */
  n?: number;
  /** 画面风格，由后端转换为模型提示词 */
  style?:
    | "3d"
    | "anime"
    | "none"
    | "oil"
    | "pixel"
    | "realistic"
    | "watercolor";
  /** Stability 专属：负面提示词（不想要的元素，如 anime/illustration/3d render）；缺省由后端按风格自动补充 */
  negative_prompt?: string;
  /** Stability 专属：随机种子（0-4294967294），同 seed+prompt 可复现 */
  seed?: number;
  /** Stability 专属：子模型 sd3.5-large / sd3.5-large-turbo / sd3.5-medium */
  stability_model?: string;
  /** Stability 专属：生成模式 text-to-image / image-to-image */
  mode?: string;
  /** Stability 专属：图生图变换强度 0-1（默认 0.7） */
  strength?: number;
  /** Stability 专属：CFG 引导强度 */
  cfg_scale?: number;
}

/** 文生图 / 图改图响应 */
export interface ImageGenerateResponse {
  status: number;
  info: string;
  data: {
    log_id?: number;
    image_url: string;
    image_urls?: string[];
    revised_prompt?: string | null;
    text_model?: string;
    /** 实际结算的档位（1k / 2k / 4k） */
    size_tier?: "1k" | "2k" | "4k";
    /** 实际单价（积分/张） */
    points_unit?: number;
    /** 本次实际扣除积分 */
    points_consumed?: number;
    /** 扣费后的总积分 */
    remaining_points?: number | null;
  };
}

/** 图片画质档位 */
export type ImageQuality = "1k" | "2k" | "4k";

export interface ImageQualityTier {
  key: ImageQuality;
  label: string;
  /** 每张消耗积分 */
  unit: number;
  /** 当前模型是否支持该档位 */
  available: boolean;
}

export interface ClientImageModelOptions {
  model: {
    id: number;
    name: string;
    identifier: string;
    provider?: string;
  };
  min_tier: ImageQuality;
  tiers: ImageQualityTier[];
}

export interface ClientImageOptions extends ClientImageModelOptions {
  /** 所有启用中的图片模型；每项带自己的档位和积分价格 */
  models?: ClientImageModelOptions[];
  available_points: number;
}

/** 图片生成选项：默认模型、1K/2K/4K 单价与可用积分 */
export function getClientImageOptions(): Promise<ApiResp<ClientImageOptions>> {
  return get("/client/image/options", {}, { skipErrorToast: true, repeatable: true });
}

export interface UploadedChatFile {
  id: number;
  name: string;
  mime_type: string;
  extension: string;
  size: number;
  content_available: boolean;
  content_chars: number;
  truncated: boolean;
}

export interface ChatFilePreview extends UploadedChatFile {
  content: string;
  created_at?: string | null;
}

interface UploadChatFileResponse {
  status: number;
  info: string;
  data: UploadedChatFile;
}

export async function uploadChatFile(
  file: File,
  onProgress?: (percent: number) => void,
): Promise<UploadedChatFile> {
  const result = await upload<UploadChatFileResponse>(
    // axios 全局 baseURL 已包含 /Api，这里必须使用相对路径，避免 /Api/Api。
    "/client/files/upload",
    file,
    {
      onProgress,
      config: {
        timeout: 60000,
        repeatable: true,
      },
    },
  );
  if (result.status !== 200 || !result.data?.id) {
    throw new Error(result.info || "附件上传失败");
  }

  return result.data;
}

export async function getChatFilePreview(
  fileId: number,
): Promise<ChatFilePreview> {
  const result = await get<{
    status: number;
    info: string;
    data: ChatFilePreview;
  }>(`/client/files/${fileId}/preview`, undefined, {
    repeatable: true,
  });
  if (result.status !== 200 || !result.data) {
    throw new Error(result.info || "附件预览加载失败");
  }

  return result.data;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function buildImageGenerationForm(params: ImageGenerateRequest): FormData {
  const form = new FormData();
  const appendText = (key: string, value: unknown) => {
    if (value === undefined || value === null || value === "") return;
    form.append(key, String(value));
  };

  appendText("prompt", params.prompt);
  appendText("negative_prompt", params.negative_prompt);
  appendText("model", params.model);
  appendText("agent_id", params.agentId);
  appendText("size", params.size);
  appendText("n", params.n);
  appendText("style", params.style);
  appendText("source", params.source);

  params.references?.forEach((reference, index) => {
    form.append(`references[${index}][type]`, reference.type);
    form.append(`references[${index}][image]`, reference.image);
    appendText(`references[${index}][weight]`, reference.weight);
  });

  params.images?.forEach((image, index) => {
    form.append(`images[${index}]`, image);
  });

  return form;
}

function buildImageGenerationPayload(
  params: ImageGenerateRequest,
): Record<string, unknown> {
  return {
    prompt: params.prompt,
    negative_prompt: params.negative_prompt,
    model: params.model,
    agent_id: params.agentId,
    size: params.size,
    n: params.n,
    style: params.style,
    source: params.source,
    references: params.references,
    images: params.images,
  };
}

function encodeImagePayloadHeader(params: ImageGenerateRequest): string {
  // 参考图会显著增大请求，Header 只用于纯文本生成的无损兜底。
  if (params.images?.length || params.references?.length) return "";

  const payload = buildImageGenerationPayload(params);
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  const encoded = btoa(binary);

  return encoded.length <= 12000 ? encoded : "";
}

async function postImageGeneration(
  params: ImageGenerateRequest,
  traceId: string,
  useJsonBody = false,
): Promise<ImageGenerateResponse> {
  const controller = new AbortController();
  const timeout = globalThis.setTimeout(() => controller.abort(), 120000);
  const body = useJsonBody
    ? JSON.stringify(buildImageGenerationPayload(params))
    : buildImageGenerationForm(params);
  const headers: Record<string, string> = {
    Accept: "application/json",
    "X-Image-Trace-Id": traceId,
  };
  if (useJsonBody) headers["Content-Type"] = "application/json";
  const payloadHeader = encodeImagePayloadHeader(params);
  if (payloadHeader) headers["X-Image-Payload"] = payloadHeader;

  try {
    const response = await clientFetch(
      `${API_BASE_URL}/client/image/generate`,
      {
        method: "POST",
        redirect: "error",
        headers,
        body,
        signal: controller.signal,
      },
    );

    const text = await response.text();
    let payload: unknown = null;
    try {
      payload = text ? JSON.parse(text) : null;
    } catch {
      payload = { message: text };
    }

    if (!response.ok) {
      const root = asRecord(payload);
      const message = String(
        root?.info ??
          root?.message ??
          `图片生成失败（HTTP ${response.status}）`,
      );
      throw new RequestError({
        kind: response.status >= 500 ? ErrorKind.Server : ErrorKind.Unknown,
        message,
        status: response.status,
        code: response.status,
        data: payload,
        raw: { response: { status: response.status, data: payload } },
      });
    }

    return normalizeImageGenerateResponse(payload);
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new RequestError({
        kind: ErrorKind.Timeout,
        message: "图片生成超时，请稍后重试",
        code: "ECONNABORTED",
        raw: error,
      });
    }

    if (error instanceof TypeError && /redirect/i.test(error.message)) {
      throw new RequestError({
        kind: ErrorKind.Network,
        message:
          "图片生成接口发生重定向，请检查 VITE_API_BASE_URL 是否为最终接口地址",
        code: "IMAGE_GENERATE_REDIRECT",
        raw: error,
      });
    }

    throw error;
  } finally {
    globalThis.clearTimeout(timeout);
  }
}

function parseImageLogTime(value?: string | null): number {
  if (!value) return Number.NaN;
  return Date.parse(value.replace(" ", "T"));
}

async function recoverImageFromLogs(
  prompt: string,
  since: number,
  timeoutMs = 10000,
): Promise<ImageGenerateResponse | null> {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() <= deadline) {
    try {
      const response = await getClientImageLogs(50);
      const matched = (response.data?.list ?? []).find((item) => {
        if (item.prompt !== prompt || !item.image_url) return false;
        const createdAt = parseImageLogTime(item.created_at);
        return !Number.isFinite(createdAt) || createdAt >= since - 5000;
      });

      if (matched?.image_url) {
        return {
          status: 200,
          info: "生成成功",
          data: {
            log_id: matched.id,
            image_url: matched.image_url,
            image_urls: [matched.image_url],
            revised_prompt: null,
            text_model: matched.model ?? undefined,
          },
        };
      }
    } catch {
      // 图片实际生成期间日志接口偶发失败时继续等待下一次轮询。
    }

    await new Promise((resolve) => globalThis.setTimeout(resolve, 500));
  }

  return null;
}

function normalizeImageGenerateResponse(
  payload: unknown,
): ImageGenerateResponse {
  const root = asRecord(payload);
  if (!root) throw new Error("图片生成响应格式不正确");

  // 同时兼容 { status, info, data } 和请求拦截器解包后的 data。
  const body = asRecord(root.data) ?? root;
  const urls: string[] = [];
  const rawUrls = body.image_urls;

  if (Array.isArray(rawUrls)) {
    rawUrls.forEach((url) => {
      if (typeof url === "string" && url.trim()) urls.push(url.trim());
    });
  } else if (typeof rawUrls === "string" && rawUrls.trim()) {
    urls.push(rawUrls.trim());
  }

  if (urls.length === 0) {
    for (const key of ["image_url", "url", "image"]) {
      const value = body[key];
      if (typeof value === "string" && value.trim()) {
        urls.push(value.trim());
        break;
      }
    }
  }

  if (urls.length === 0) {
    const message = String(
      root.info ?? root.message ?? body.info ?? body.message ?? "",
    );
    throw new Error(message || "模型未返回图片");
  }

  const pointsConsumed = Number(body.points_consumed);
  const pointsUnit = Number(body.points_unit);
  const remainingPoints = Number(body.remaining_points);

  return {
    status: Number(root.status ?? root.code ?? 200),
    info: String(root.info ?? root.message ?? ""),
    data: {
      log_id:
        typeof body.log_id === "number" || typeof body.log_id === "string"
          ? Number(body.log_id)
          : undefined,
      image_url: urls[0],
      image_urls: urls,
      revised_prompt:
        typeof body.revised_prompt === "string" ? body.revised_prompt : null,
      text_model:
        typeof body.text_model === "string" ? body.text_model : undefined,
      size_tier:
        body.size_tier === "1k" || body.size_tier === "2k" || body.size_tier === "4k"
          ? body.size_tier
          : undefined,
      points_unit: Number.isFinite(pointsUnit) ? pointsUnit : undefined,
      points_consumed: Number.isFinite(pointsConsumed) ? pointsConsumed : undefined,
      remaining_points:
        body.remaining_points !== null && Number.isFinite(remainingPoints)
          ? remainingPoints
          : null,
    },
  };
}

export interface HomeContextBinding {
  type: "agent" | "story" | "skill";
  id: number;
  name: string;
  description?: string;
}

/** 图片生成记录（关键词回看） */
export interface ImageGenLogItem {
  id: number;
  prompt: string;
  negative_prompt?: string | null;
  model?: string | null;
  size?: string | null;
  image_url?: string | null;
  created_at?: string | null;
}

/** 图片生成记录响应 */
export interface ImageGenLogsResponse {
  status: number;
  info: string;
  data: {
    total: number;
    list: ImageGenLogItem[];
  };
}

/** 对话列表 API 响应 */
export type ConversationListResponse = ApiResult<ConversationPage>;

export interface StartedConversation {
  agent_icon?: null | string;
  agent_id: number;
  agent_name?: null | string;
  chat_mode: "roleplay" | "story" | string;
  conv_type?: number;
  id: number;
  members?: Array<number | string | Record<string, unknown>>;
  story_name?: null | string;
  story_state?: null | Record<string, unknown>;
  title: string;
  user_identity?: null | {
    name: string;
    avatar?: string;
    description?: string;
  };
  uuid: string;
}

export interface DialoguePersonaState {
  version: number;
  stage: string;
  familiarity: number;
  trust: number;
  mood: string;
  /** 当前对话发生的具体场景或共同活动 */
  scene?: string;
  traits: string[];
  communication_style: string[];
  recent_reflection: string;
  conversation_summary: string;
  turns_reflected: number;
  updated_at?: string | null;
}

export function startConversation(
  agentId: number,
): Promise<ApiResp<StartedConversation>> {
  return post("/client/conversations/start", { agent_id: agentId });
}

/** 她在做什么：最近的生活事件（侧边栏用） */
export function getLifeActivity(params: {
  agent_id: number;
  uuid?: string;
}): Promise<
  ApiResp<{
    enabled: boolean;
    items: Array<{ at: string; label: string; note: string }>;
    persona?: {
      stage?: string;
      mood?: string;
      availability?: string;
      affection?: number;
    } | null;
    scene?: {
      at?: string;
      label?: string;
      note?: string;
      text?: string;
    } | null;
  }>
> {
  const query = new URLSearchParams({ agent_id: String(params.agent_id) });
  if (params.uuid) query.set("uuid", params.uuid);
  return get(`/client/life/activity?${query.toString()}`);
}

/** 服务端抓网页：任何客户端都能用，不打开浏览器 */
export function webFetchPage(url: string): Promise<
  ApiResp<{
    url: string;
    title: string;
    text: string;
    truncated: boolean;
    image_url?: string;
  }>
> {
  return post("/client/web/fetch", { url });
}

/** 服务端搜索：解析结果页，返回标题 / 链接 / 摘要 */
export function webSearchPage(
  query: string,
  options: { agentId?: number } = {},
): Promise<
  ApiResp<{
    query: string;
    results: Array<{ title: string; url: string; snippet: string }>;
  }>
> {
  return post("/client/web/search", {
    query,
    ...(options.agentId && options.agentId > 0
      ? { agent_id: options.agentId }
      : {}),
  });
}

/**
 * 实时天气。只传城市名，经纬度由服务端 geocode。
 * 城市缺失时服务端返回 need_city，由上层决定是问用户还是从上下文取。
 */
export function fetchWeather(
  city: string,
  options: { latitude?: number; longitude?: number; timezone?: string } = {},
): Promise<
  ApiResp<{
    ok?: boolean;
    need_city?: boolean;
    city?: string;
    error?: string;
    timezone?: string;
    place?: {
      name: string;
      admin: string;
      country: string;
      latitude: number;
      longitude: number;
    };
    observed_at?: string;
    current?: {
      temperature: number | null;
      apparent_temperature: number | null;
      humidity: number | null;
      wind_speed: number | null;
      weather: string;
      weather_code: number;
    };
    daily?: Array<{
      date: string;
      weather: string;
      weather_code: number;
      temp_max: number | null;
      temp_min: number | null;
      precipitation_probability: number | null;
    }>;
    source?: string;
  }>
> {
  return post('/client/web/weather', {
    ...(city.trim() ? { city: city.trim() } : {}),
    ...(typeof options.latitude === 'number'
      ? { latitude: options.latitude }
      : {}),
    ...(typeof options.longitude === 'number'
      ? { longitude: options.longitude }
      : {}),
    ...(options.timezone ? { timezone: options.timezone } : {}),
  });
}

export function getConversationState(uuid: string): Promise<
  ApiResp<{
    chat_mode: string;
    story_state: Record<string, unknown>;
    user_identity?: null | {
      avatar?: string;
      description?: string;
      name: string;
    };
    persona_state?: DialoguePersonaState | null;
    persona_version?: number;
    outfit_state?: null | ConversationOutfitState;
  }>
> {
  return get(`/client/conversations/${uuid}/state`, undefined, {
    repeatable: true,
  });
}

export function updateConversationIdentity(
  uuid: string,
  identity: { avatar?: string; description?: string; name: string },
): Promise<ApiResp<unknown>> {
  return put(`/client/conversations/${uuid}/identity`, identity);
}

/** 当前穿着：换装/自拍后回写，之后每轮对话与生图以此为准 */
export interface ConversationOutfitState {
  description: string
  image_url?: string
  reference?: string
  saved_at?: string
  source?: string
}

export function updateConversationOutfit(
  uuid: string,
  outfit: { description: string; image_url?: string; reference?: string; source?: string },
): Promise<ApiResp<ConversationOutfitState | null>> {
  return put(`/client/conversations/${uuid}/outfit`, outfit)
}
export function resetConversationIdentity(
  uuid: string,
): Promise<ApiResp<null>> {
  return del(`/client/conversations/${uuid}/identity`);
}

/** 保存单个会话的虚拟生命开关 */
export function updateConversationVirtualLife(
  uuid: string,
  enabled: boolean,
): Promise<ApiResp<{ virtual_life_enabled: number }>> {
  return put(`/client/conversations/${uuid}/virtual-life`, { enabled });
}

/** 对话列表（keyword 按标题 / 消息内容模糊搜索） */
export function getConversations(
  page = 1,
  perPage = 20,
  keyword = "",
): Promise<ConversationListResponse> {
  return get(
    "/client/conversations",
    {
      page,
      pageSize: perPage,
      ...(keyword.trim() ? { keyword: keyword.trim() } : {}),
    },
    { repeatable: true },
  );
}

/** 对话消息历史 */
export function getConversationMessages(
  uuid: string,
  params?: {
    limit?: number;
    before_id?: number;
    /**
     * asc：从会话最早一条往后正序读。查「这段对话的第一句话」时必须用它，
     * 默认倒序那一页里根本看不到开头。翻页用返回的 next_after_id 传 after_id。
     */
    order?: 'asc' | 'desc';
    after_id?: number;
  },
): Promise<ConversationMessagesResponse> {
  return get(
    `/client/conversations/${uuid}/messages`,
    {
      limit: params?.limit ?? 20,
      ...(params?.before_id ? { before_id: params.before_id } : {}),
      ...(params?.after_id ? { after_id: params.after_id } : {}),
      ...(params?.order === 'asc' ? { order: 'asc' } : {}),
      // History is mutable (tool results, edits, interruption recovery). Prevent
      // browser/proxy caches from reusing an older ordering after refresh.
      _ts: Date.now(),
    },
    { repeatable: true, skipErrorToast: true },
  );
}

/** 记录一次语音通话结束，返回持久化后的时间线消息。 */
interface VoiceCallEndResult {
  status: number
  info: string
  data: ChatMessage
}

export function recordVoiceCallEnd(
  conversationUuid: string,
  durationSeconds: number,
): Promise<VoiceCallEndResult> {
  return post<VoiceCallEndResult>(
    `/client/conversations/${conversationUuid}/voice-call`,
    { duration_seconds: Math.max(0, Math.floor(durationSeconds)) },
    { repeatable: true },
  )
}

/** 文生图 / 图改图：调用后台默认文生图模型生成图片 */
export async function generateClientImage(
  rawParams: ImageGenerateRequest,
): Promise<ImageGenerateResponse> {
  const traceId =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `image-${Date.now()}-${Math.random().toString(16).slice(2)}`;

  const params = rawParams;

  console.warn("[image-generation] request", {
    traceId,
    hasPrompt:
      typeof params.prompt === "string" && params.prompt.trim().length > 0,
    images: params.images?.length ?? 0,
    references: params.references?.length ?? 0,
  });

  const startedAt = Date.now();

  try {
    return await postImageGeneration(params, traceId);
  } catch (error) {
    if (!isMissingPromptError(error)) {
      console.error(`[image-generation] trace=${traceId}`, error);
      throw error;
    }

    // 长耗时请求可能已完成落库，但响应链路丢失了图片结果。
    const recovered = await recoverImageFromLogs(params.prompt, startedAt);
    if (recovered) {
      console.warn(`[image-generation] trace=${traceId} recovered from logs`);
      return recovered;
    }

    // 无参考图时使用短 JSON body 再试一次，避免 multipart body 被网关丢弃。
    if (params.images?.length || params.references?.length) {
      console.error(`[image-generation] trace=${traceId}`, error);
      throw error;
    }

    const retryStartedAt = Date.now();
    try {
      return await postImageGeneration(params, `${traceId}-retry`, true);
    } catch (retryError) {
      const retried = await recoverImageFromLogs(
        params.prompt,
        Math.min(startedAt, retryStartedAt),
      );
      if (retried) {
        console.warn(
          `[image-generation] trace=${traceId}-retry recovered from logs`,
        );
        return retried;
      }
      console.error(`[image-generation] trace=${traceId}-retry`, retryError);
      throw retryError;
    }
  }
}

function isMissingPromptError(error: unknown): boolean {
  if (!isRequestError(error) || error.status !== 422) return false;

  const raw = error.raw as
    | {
        response?: { data?: { errors?: { prompt?: unknown } } };
      }
    | undefined;

  return Array.isArray(raw?.response?.data?.errors?.prompt);
}

/** 图片生成记录：查看最近生成时实际使用的关键词 */
export function getClientImageLogs(limit = 50): Promise<ImageGenLogsResponse> {
  return get(
    "/client/image/generate/logs",
    { limit },
    { repeatable: true, skipErrorToast: true },
  );
}

/** 删除单条图片生成记录 */
export function deleteClientImageLog(id: number): Promise<ApiResp<boolean>> {
  return del(`/client/image/generate/logs/${id}`);
}

/** 删除单个对话 */
export function deleteConversation(uuid: string): Promise<ApiResult<null>> {
  return del(`/client/conversations/${uuid}`);
}

/** 清空单个对话的聊天记录（保留会话、角色与剧情设定） */
export function clearConversationMessages(
  uuid: string,
): Promise<ApiResult<null>> {
  return del(`/client/conversations/${uuid}/messages`);
}

/** 批量删除所有对话 */
export function deleteAllConversations(): Promise<ApiResult<null>> {
  return del("/client/conversations");
}

/** 角色信息响应 */
export interface AgentInfoResponse {
  status: number;
  info: string;
  data: {
    /** 会话 uuid（后续 chat 请求必须传入） */
    uuid: string;
    /** 会话标题 */
    title: string;
    /** 绑定的智能体 ID */
    agent_id: number;
    /** 智能体名称 */
    agent_name: string;
    /** 智能体头像 */
    agent_icon: string;
    /** 使用的模型 */
    text_model: string;
    /** 最后一条消息时间 */
    last_message_at: string;
    /** 创建时间 */
    created_at: string;
  };
}

/**
 * 获取角色头像与名称。
 *
 * 后端优先按 uuid 取会话绑定角色，会话尚未创建时回退到 agent_id。
 * 内置 in-flight 缓存：相同 (uuid, agentId) 的并发请求共享同一个 Promise，避免 StrictMode 等场景重复调用。
 */
const agentInfoCache = new Map<string, Promise<AgentInfoResponse>>();

/** 当前角色模型的能力开关（后台「能力与提示词」里配置） */
export interface AgentCapabilities {
  agent_id?: number;
  model_id?: string;
  model_name?: string;
  /** 支持工具调用：关闭后不再下发任何工具 */
  function_call: boolean;
  /** 支持图片识别：关闭后输入框不允许上传图片 */
  vision: boolean;
  /** 支持输出思考：关闭后不显示思考开关，也不请求思考 */
  reasoning: boolean;
  /** 联网查询：关闭后完全不可联网检索 */
  web_search: boolean;
}

/** 能力结果的进程内缓存：切换会话 / 重渲染不必每次重拉。60 秒过期，后台改完开关能较快生效。 */
const CAPABILITIES_TTL_MS = 60_000;
const capabilitiesCache = new Map<
  string,
  { at: number; value: AgentCapabilities }
>();

/**
 * 拉取当前角色模型的四项能力开关。
 *
 * 传 uuid 时以会话绑定的角色为准；会话还没建好时用 agentId 兜底。
 * 同一 key 的并发请求共享一个 Promise。
 */
const capabilitiesInflight = new Map<string, Promise<AgentCapabilities | null>>();

export function getAgentCapabilities(
  uuid?: string,
  agentId?: number,
  userModelId?: number,
): Promise<AgentCapabilities | null> {
  const cacheKey = `${uuid ?? ""}:${agentId ?? ""}:${userModelId ?? ""}`;
  if (!uuid && !agentId) return Promise.resolve(null);

  const cached = capabilitiesCache.get(cacheKey);
  if (cached && Date.now() - cached.at < CAPABILITIES_TTL_MS) {
    return Promise.resolve(cached.value);
  }

  const inflight = capabilitiesInflight.get(cacheKey);
  if (inflight) return inflight;

  const params: Record<string, unknown> = {};
  if (uuid) params.uuid = uuid;
  if (agentId) params.agent_id = agentId;
  // 选了自建模型就直接报它的 id：能力挂在模型记录上，不需要 Key
  if (userModelId) params.model_id = userModelId;

  const promise = (get("/client/chat/capabilities", params, {
    repeatable: true,
  }) as Promise<{ data?: AgentCapabilities }>)
    .then((response) => {
      const data = response?.data;
      if (!data) return null;
      const capabilities: AgentCapabilities = {
        agent_id: data.agent_id,
        model_id: data.model_id,
        model_name: data.model_name,
        function_call: Boolean(data.function_call),
        vision: Boolean(data.vision),
        reasoning: Boolean(data.reasoning),
        web_search: Boolean(data.web_search),
      };
      capabilitiesCache.set(cacheKey, { at: Date.now(), value: capabilities });
      return capabilities;
    })
    .catch(() => null)
    .finally(() => {
      capabilitiesInflight.delete(cacheKey);
    });

  capabilitiesInflight.set(cacheKey, promise);
  return promise;
}

/** 后台改了模型开关后让客户端重新拉取（设置页保存时调用） */
export function clearAgentCapabilitiesCache(): void {
  capabilitiesCache.clear();
}

export function getAgentInfo(
  uuid: string,
  agentId?: number,
): Promise<AgentInfoResponse> {
  const cacheKey = `${uuid}:${agentId ?? ""}`;
  const inflight = agentInfoCache.get(cacheKey);
  if (inflight) return inflight;

  const promise = get(
    "/client/chat/agent-info",
    agentId ? { uuid, agent_id: agentId } : { uuid },
    { repeatable: true },
  ) as Promise<AgentInfoResponse>;

  promise.finally(() => {
    agentInfoCache.delete(cacheKey);
  });

  agentInfoCache.set(cacheKey, promise);
  return promise;
}

/** 重新生成 / 编辑消息的请求参数（与 chat 请求参数对齐） */
export interface RegenerateOptions {
  stream?: boolean;
  splitReply?: boolean;
  /** 会话里选了自建模型时带上，和 /chat 用同一份 Key */
  userModel?: {
    agent_id: number;
    model_id: number;
    api_keys: string[];
  };
  /** 群聊按成员带的那一份 */
  userModels?: Array<{
    agent_id: number;
    model_id: number;
    api_keys: string[];
  }>;
}

/** 从失败响应中提取后端 info 作为错误消息（积分不足等业务提示） */
async function extractErrorMessage(
  response: Response,
  fallback: string,
): Promise<string> {
  // 401 未登录统一固定友好文案，避免透出后端原始 message / 状态码
  if (response.status === 401) {
    return "您的账号未登录 暂不支持此功能，登录后重试";
  }
  try {
    const body = await response.json();
    if (body && typeof body.info === "string" && body.info) {
      return body.info;
    }
    /*
     * Laravel 表单校验失败返回 422：{ message: "The given data was invalid.", errors: { message: [...] } }。
     * 只读 message 会把真正的「哪一项超限」吞掉，用户只看到 422 码；这里优先取 errors 里的第一条。
     */
    const errors = body && typeof body === "object" ? (body as { errors?: unknown }).errors : null;
    if (errors && typeof errors === "object") {
      const first = Object.values(errors as Record<string, unknown>)
        .flat()
        .find(
          (value): value is string =>
            typeof value === "string" && value.trim() !== "",
        );
      if (first) return first;
    }
    if (body && typeof body.message === "string" && body.message) {
      return body.message;
    }
  } catch {
    // 非 JSON 响应，使用兜底文案
  }
  return fallback;
}

/** 重新生成 AI 回复（流式 SSE，保留旧版本） */
export async function streamRegenerate(
  conversationUuid: string,
  messageId: number,
  opts: RegenerateOptions = {},
  signal?: AbortSignal,
): Promise<{ stream: ReadableStream<Uint8Array>; response: Response }> {
  // 重新生成按调用方的 conversationId/AbortSignal 隔离；模块级单例会
  // 在另一个对话重新生成时错误取消当前对话。
  const effectiveSignal = signal;
  const response = await clientFetch(`${API_BASE_URL}/client/chat/regenerate`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      uuid: conversationUuid,
      message_id: messageId,
      // 会话里选的是自建模型时，重新生成也必须用它，否则会悄悄换成平台模型并扣积分
      ...(opts.userModel ? { user_model: opts.userModel } : {}),
      ...(opts.userModels && opts.userModels.length
        ? { user_models: opts.userModels }
        : {}),
      stream: opts.stream === false ? 0 : 1,
      split_reply: opts.splitReply === false ? 0 : 1,
    }),
    signal: effectiveSignal,
  });
  if (!response.ok) {
    throw new Error(
      await extractErrorMessage(response, `重新生成失败（${response.status}）`),
    );
  }
  const stream = response.body;
  if (!stream) {
    throw new Error("浏览器不支持 ReadableStream");
  }
  return { stream, response };
}

/** 编辑用户消息并重新生成（SSE 流式，后端 PUT /conversations/{uuid}/messages/{id}） */
export async function streamEditMessage(
  conversationUuid: string,
  messageId: number,
  params: { content: string } & RegenerateOptions,
  signal?: AbortSignal,
): Promise<{ stream: ReadableStream<Uint8Array>; response: Response }> {
  // 编辑并重生成同样由调用方按会话管理取消。
  const effectiveSignal = signal;
  const response = await clientFetch(
    `${API_BASE_URL}/client/conversations/${conversationUuid}/messages/${messageId}`,
    {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        content: params.content,
        stream: params.stream === false ? 0 : 1,
        split_reply: params.splitReply === false ? 0 : 1,
      }),
      signal: effectiveSignal,
    },
  );
  if (!response.ok) {
    throw new Error(
      await extractErrorMessage(response, `编辑消息失败（${response.status}）`),
    );
  }
  const stream = response.body;
  if (!stream) {
    throw new Error("浏览器不支持 ReadableStream");
  }
  return { stream, response };
}

/** SSE 流式对话：连接 /client/chat，返回 ReadableStream 供逐行消费 */
export async function streamChat(
  params: ChatRequest,
  signal?: AbortSignal,
): Promise<{ stream: ReadableStream<Uint8Array>; response: Response }> {
  // 不同 conversationId 的请求必须可以同时存在。这里不能使用模块级单例
  // AbortController，否则在一个对话发送消息会直接取消另一个对话的 SSE。
  // 同一会话的防重入和取消由 useDialogueChat 按 conversationId 管理。
  const effectiveSignal = signal;
  const isEdit =
    typeof params.editMessageId === "number" && params.editMessageId > 0;
  if (isEdit && !params.conversationUuid) {
    throw new Error("缺少会话，无法编辑消息");
  }
  const endpoint = isEdit
    ? `${API_BASE_URL}/client/conversations/${params.conversationUuid}/messages/${params.editMessageId}`
    : `${API_BASE_URL}/client/chat`;
  const response = await clientFetch(endpoint, {
    method: isEdit ? "PUT" : "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      ...(isEdit
        ? { content: params.message }
        : { message: params.message }),
      ...(params.conversationUuid ? { uuid: params.conversationUuid } : {}),
      ...(params.skillId ? { skill_id: params.skillId } : {}),
      ...(params.skillIds && params.skillIds.length
        ? { skill_ids: params.skillIds }
        : {}),
      ...(params.localSkillContext
        ? { local_skill_context: params.localSkillContext }
        : {}),
      ...(params.localSkillCatalog
        ? { local_skill_catalog: params.localSkillCatalog }
        : {}),
      ...(params.localSkills && params.localSkills.length
        ? { local_skills: params.localSkills }
        : {}),
      ...(params.queryValue ? { query_value: params.queryValue } : {}),
      ...(params.agentId ? { agent_id: params.agentId } : {}),
      // 自建模型：服务端按 model_id 找地址与参数，Key 只在这一个请求里
      ...(params.userModel ? { user_model: params.userModel } : {}),
      ...(params.userModels && params.userModels.length
        ? { user_models: params.userModels }
        : {}),
      ...(params.tools && params.tools.length ? { tools: params.tools } : {}),
      ...(params.toolIds && params.toolIds.length
        ? { tool_ids: params.toolIds }
        : {}),
      ...(params.toolChoice ? { tool_choice: params.toolChoice } : {}),
      ...(params.useAgentTools ? { use_db_tools: 1 } : {}),
      ...(params.toolResults && params.toolResults.length
        ? {
            tool_results: params.toolResults.map(
              ({ clientImages: _clientImages, ...tool }) => tool,
            ),
          }
        : {}),
      ...(params.assistantReasoningContent
        ? { assistant_reasoning_content: params.assistantReasoningContent }
        : {}),
      stream: params.stream === false ? 0 : 1,
      split_reply: params.splitReply === false ? 0 : 1,
      // 技能自动匹配：仅在显式关闭时传 0，默认交由后端按开启处理
      ...(params.skillAutoMatch === false ? { skill_auto_match: 0 } : {}),
      ...(params.contextBindings && params.contextBindings.length
        ? { context_bindings: params.contextBindings }
        : {}),
      ...(params.images && params.images.length ? { images: params.images } : {}),
      ...(params.privateImages && params.privateImages.length
        ? { private_images: params.privateImages }
        : {}),
      ...(params.ephemeralImages ? { ephemeral_images: 1 } : {}),
      ...(params.fileIds && params.fileIds.length
        ? { file_ids: params.fileIds }
        : {}),
      ...(params.localFiles && params.localFiles.length
        ? { local_files: params.localFiles }
        : {}),
      ...(params.thinkingMode ? { thinking_mode: params.thinkingMode } : {}),
      ...(typeof params.topP === "number" ? { top_p: params.topP } : {}),
      ...(params.allowAgentSwitch ? { allow_agent_switch: 1 } : {}),
      ...(params.clientContext ? { client_context: params.clientContext } : {}),
      ...(params.clientSoul ? { client_soul: params.clientSoul } : {}),
      ...(params.clientMemoryHash ? { client_memory_hash: params.clientMemoryHash } : {}),
      ...(params.clientMemoryContext
        ? { client_memory_context: params.clientMemoryContext }
        : {}),
      ...(params.identityContext
        ? { identity_context: params.identityContext }
        : {}),
      ...(typeof params.virtualLifeEnabled === "boolean"
        ? { virtual_life_enabled: params.virtualLifeEnabled }
        : {}),
      ...(params.taskNudge ? { task_nudge: 1 } : {}),
      ...(params.toolContinuation ? { tool_continuation: 1 } : {}),
      ...(params.supervisionEvent
        ? { supervision_event: params.supervisionEvent }
        : {}),
    }),
    signal: effectiveSignal,
  });
  if (!response.ok) {
    throw new Error(
      await extractErrorMessage(
        response,
        `流式对话请求失败（${response.status})`,
      ),
    );
  }
  // 业务错误（消息不存在、内容为空等）会以 HTTP 200 + JSON 返回；
  // 若不拦住，SSE 解析器会把 JSON 当成空流，界面表现为「什么都没发生」。
  if (params.stream !== false) {
    const contentType = response.headers.get("content-type") ?? "";
    if (!contentType.includes("text/event-stream")) {
      let info = "";
      try {
        const body = (await response.clone().json()) as {
          info?: unknown;
          message?: unknown;
          errors?: Record<string, unknown>;
        } | null;
        if (body && typeof body.info === "string" && body.info) {
          info = body.info;
        } else if (body?.errors && typeof body.errors === "object") {
          const first = Object.values(body.errors)[0];
          const text = Array.isArray(first) ? String(first[0] ?? "") : String(first ?? "");
          info = text;
        } else if (
          body &&
          typeof body.message === "string" &&
          body.message !== "The given data was invalid."
        ) {
          info = body.message;
        }
      } catch {
        // 非 JSON 响应，使用兜底文案
      }
      throw new Error(info || "对话服务返回了非流式响应，请重试");
    }
  }
  const stream = response.body;
  if (!stream) {
    throw new Error("浏览器不支持 ReadableStream");
  }
  return { stream, response };
}

/**
 * 解析 SSE 流（后端 event/data 双行格式），按事件回调。
 * 返回 Promise：流结束时 resolve；取消 signal 或解析异常时 reject。
 */
export async function parseSSEStream(
  stream: ReadableStream<Uint8Array>,
  onEvent: SSEHandler,
  onDone: () => void,
  signal?: AbortSignal,
  options: ParseSSEStreamOptions = {},
): Promise<void> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let currentEvent = "";
  let dataLines: string[] = [];
  /**
   * 已收到 done 帧：后端可能发送 done 后不立即关闭 SSE 连接。
   * done 不一定携带 data，因此必须在 SSE 帧边界判断，不能等 JSON payload。
   */
  let sawDone = false;
  let readPending = false;

  /*
   * 默认空闲超时从 60s 放宽到 180s。
   *
   * 这个值是「多久没收到任何字节才判死」，不是「整轮允许跑多久」——
   * 只要服务端还在发正文、推理或工具事件就会一直重置它。
   *
   * 60s 对这个应用太紧：模型在首 token 之前可能安静几十秒（推理模型、
   * 大 prompt、网关排队），本地工具执行也可能很久没有任何事件。
   * 结果是好好的生成被判成「对话响应超时」，界面标上失败，
   * 服务端却照样把回复写完落库——两边状态就对不上了。
   * 这里只把它当最后一道保险，真正判断「是否已受理」靠 start/done 事件。
   */
  const idleTimeoutMs =
    options.idleTimeoutMs === undefined ? 180000 : options.idleTimeoutMs;

  let idleTimer: ReturnType<typeof setTimeout> | undefined;
  let rejectIdle: ((reason: Error) => void) | undefined;
  const idlePromise =
    idleTimeoutMs > 0
      ? new Promise<never>((_resolve, reject) => {
          rejectIdle = reject;
        })
      : undefined;

  const resetIdleTimer = () => {
    if (!idleTimeoutMs) return;
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      rejectIdle?.(new Error("对话响应超时，请重试"));
      void reader.cancel().catch(() => {});
    }, idleTimeoutMs);
  };

  let rejectAbort: ((reason: DOMException) => void) | undefined;
  const abortPromise = signal
    ? new Promise<never>((_resolve, reject) => {
        rejectAbort = reject;
      })
    : undefined;

  const abortHandler = () => {
    rejectAbort?.(new DOMException("请求已取消", "AbortError"));
    void reader.cancel().catch(() => {});
  };
  signal?.addEventListener("abort", abortHandler, { once: true });

  /** 按 SSE 空行边界分发一帧，兼容无 data 的 done 事件。 */
  const dispatchFrame = () => {
    const event = currentEvent || "message";
    const data = dataLines.join("\n").trim();
    currentEvent = "";
    dataLines = [];

    // 即使 done 没有 data（或 data 不是合法 JSON），也必须结束本轮。
    if (event === "done") sawDone = true;
    if (!data) return;

    let parsed: SSEPayload;
    try {
      parsed = JSON.parse(data) as SSEPayload;
    } catch {
      // 注释或其他非 JSON 数据跳过，但不会影响已经识别的 done 帧。
      return;
    }
    onEvent(event, parsed);
  };

  const processLines = (flushTail = false) => {
    const lines = buffer.split("\n");
    buffer = flushTail ? "" : lines.pop() ?? "";

    for (const raw of lines) {
      const line = raw.replace(/\r$/, "");
      if (!line) {
        dispatchFrame();
        if (sawDone) return;
        continue;
      }
      if (line.startsWith(":")) continue;

      const colon = line.indexOf(":");
      const field = colon < 0 ? line : line.slice(0, colon);
      let value = colon < 0 ? "" : line.slice(colon + 1);
      if (value.startsWith(" ")) value = value.slice(1);

      if (field === "event") {
        currentEvent = value.trim();
      } else if (field === "data") {
        dataLines.push(value);
      }
    }
  };

  resetIdleTimer();

  try {
    if (signal?.aborted) {
      abortHandler();
    }

    while (true) {
      readPending = true;
      const readPromise = reader.read();
      const waits: Array<Promise<ReadableStreamReadResult<Uint8Array>>> = [
        readPromise,
      ];
      if (abortPromise) waits.push(abortPromise);
      if (idlePromise) waits.push(idlePromise);

      const { done, value } = await Promise.race(waits);
      readPending = false;
      if (done) {
        buffer += decoder.decode();
        processLines(true);
        dispatchFrame();
        break;
      }

      buffer += decoder.decode(value, { stream: true });
      resetIdleTimer();
      processLines();
      // 本轮已到 done：主动结束，不再等待连接关闭
      if (sawDone) break;
    }
    onDone();
  } finally {
    if (idleTimer) clearTimeout(idleTimer);
    signal?.removeEventListener("abort", abortHandler);
    if (!readPending) reader.releaseLock();
  }
}
