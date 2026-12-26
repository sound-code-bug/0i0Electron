import type { DialogueMessage } from "../data";
import { urlToDataUrl } from "@/utils/image-reference";
import {
  isPrivateChatImage,
  loadChatImageDataUrl,
} from "@/services/chat-images";

/**
 * 对话参考图缓存与历史参考图收集。
 * 从 useDialogueChat 抽取，行为不变；模块级 Map 仍为单例。
 */

/**
 * 每个会话最近一次用户发送的图片（data URL）。
 * 后续「照着这件衣服再生成」时，输入框里已经没有附件了，需要从这里取参考图。
 */
const lastUserImagesByConversation = new Map<string, string[]>();
/**
 * 同一批附图 + 各自用途。素材库选的图自带维度（garment/action/scene…），
 * 直接粘贴的图记成 `other`，由出图工具按画面特征再判一次。
 */
const lastUserImageRefsByConversation = new Map<
  string,
  Array<{ type: string; image: string }>
>();

/** 参考图缓存上限：只保留最近 20 个会话，避免长聊无限占用内存 */
const MAX_CONVERSATION_IMAGE_CACHE = 20;

export function rememberConversationImages(
  conversationId: string,
  images: string[],
  refs: Array<{ type: string; image: string }> = [],
): void {
  if (!conversationId) return;
  const keptImages = images.slice(0, 4);
  const keptRefs = (
    refs.length > 0
      ? refs
      : keptImages.map((image) => ({ type: "other", image }))
  ).slice(0, 4);
  // LRU：先删后插，把刚用到的会话移到末尾
  lastUserImagesByConversation.delete(conversationId);
  lastUserImagesByConversation.set(conversationId, keptImages);
  lastUserImageRefsByConversation.delete(conversationId);
  lastUserImageRefsByConversation.set(conversationId, keptRefs);
  while (lastUserImagesByConversation.size > MAX_CONVERSATION_IMAGE_CACHE) {
    const oldest = lastUserImagesByConversation.keys().next().value;
    if (oldest === undefined) break;
    lastUserImagesByConversation.delete(oldest);
    lastUserImageRefsByConversation.delete(oldest);
  }
}

export function getLastUserImages(conversationId: string): string[] {
  const images = lastUserImagesByConversation.get(conversationId);
  if (!images) return [];
  lastUserImagesByConversation.delete(conversationId);
  lastUserImagesByConversation.set(conversationId, images);
  return images;
}

export function getLastUserImageRefs(
  conversationId: string,
): Array<{ type: string; image: string }> {
  const refs = lastUserImageRefsByConversation.get(conversationId);
  if (!refs) return [];
  lastUserImageRefsByConversation.delete(conversationId);
  lastUserImageRefsByConversation.set(conversationId, refs);
  return refs;
}

/** 清理参考图缓存：传会话 id 只清该会话，不传清空全部（会话删除 / 登出时调用） */
export function clearLastUserImages(conversationId?: string): void {
  if (!conversationId) {
    lastUserImagesByConversation.clear();
    lastUserImageRefsByConversation.clear();
    return;
  }
  lastUserImagesByConversation.delete(conversationId);
  lastUserImageRefsByConversation.delete(conversationId);
}

/**
 * 从对话历史里收集最近出现过的素材库参考图（姿势/服装/场景等）。
 *
 * 用户说「穿那个衣服、摆这个姿势」时，那些图是之前 AI 通过素材库发出来的，
 * 不在本轮 userImages 里。这里按素材路径里的维度归类，供出图时作为
 * action / garment 参考图一起发给图片模型。
 */
export function collectHistoryReferenceImages(
  messages: DialogueMessage[],
): Array<{ type: string; url: string }> {
  const found: Array<{ type: string; url: string }> = []
  const seen = new Set<string>()
  /* 最近一张 AI 生成图单独记一份：用户说「把刚才那张改成…」时它就是修图底图 */
  let latestGenerated = ''
  for (let i = messages.length - 1; i >= 0 && found.length < 4; i -= 1) {
    const message = messages[i]
    const lines =
      message.role === "ai"
        ? message.lines
        : message.role === "narration"
          ? [message.text]
          : [];
    for (const line of lines) {
      for (const match of line.matchAll(/!\[[^\]]*\]\(([^)\s]+)[^)]*\)/g)) {
        const url = match[1];
        // 素材库路径自带维度：attach/reference/<type>/xxx.webp
        const type = (/\/reference\/([a-z]+)\//i.exec(url)?.[1] ?? "").toLowerCase();
        if (!type) {
          // AI 自己出过的图（attach/... 或外链）：修图时用作底图
          if (message.role === "ai" && latestGenerated === "") latestGenerated = url;
          continue;
        }
        if (seen.has(type)) continue;
        seen.add(type);
        found.push({ type, url });
        if (found.length >= 4) break;
      }
      if (found.length >= 4) break;
    }
  }
  if (latestGenerated !== "" && !seen.has("generated")) {
    found.push({ type: "generated", url: latestGenerated });
  }
  return found;
}

/**
 * 从会话历史里取回用户最近一次发的图，转成 dataURL。
 *
 * 出图工具（generate_selfie / generate_image）在 use_user_image 或需要
 * 服装参考时必须拿到像素，而这份缓存是模块级 Map，刷新页面就清空。
 * 用户说「穿昨天那件再拍一张」时本轮没有新图，缓存又空了，工具只能
 * 回一句「请重新发送参考图」——所以这里退到历史消息里找。
 *
 * 只取最近一条带图的用户消息，最多 4 张；单张加载失败不影响其余。
 */
export async function recoverRecentUserImages(
  messages: DialogueMessage[] | undefined,
): Promise<string[]> {
  if (!messages?.length) return [];
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const item = messages[index];
    if (item.role !== "user") continue;
    const urls: string[] = [];
    for (const attachment of item.attachments ?? []) {
      if (!attachment.isImage || !attachment.url) continue;
      urls.push(attachment.url);
      if (urls.length >= 4) break;
    }
    if (urls.length === 0) continue;
    // 并发读取，保持 urls 顺序；单张失败返回 null 后过滤，不影响其余。
    const dataUrls = (
      await Promise.all(
        urls.map(async (url) => {
          try {
            // 私有聊天图片（attach/private-chat）要带登录态取；
            // 公开附件仍然走原来的直链转换。
            const dataUrl = isPrivateChatImage(url)
              ? await loadChatImageDataUrl(url)
              : await urlToDataUrl(url);
            return dataUrl.startsWith("data:image/") ? dataUrl : null;
          } catch {
            // 单张加载失败（文件被清理、代理不可达）不影响其余
            return null;
          }
        }),
      )
    ).filter((value): value is string => value !== null);
    return dataUrls;
  }
  return [];
}
