import { useEffect, useState } from "react";
import { attachUrl } from "@/utils/attach";
import { clientFetch } from "@/services/api";
import { resolveApiBaseURL } from "@/utils/request/base-url";

/**
 * 用户自己发的聊天图片。
 *
 * 服务端为了不让「猜到地址就能下载」，把这些图放在 storage/app/private 下，
 * 只能带登录态从 /client/chat-images 读。消息的 metadata.images 里存的是
 * attach/private-chat/<uid>/... 这样的私有路径，这里统一把它换成 blob URL。
 *
 * 结果按路径缓存：同一条消息重新渲染、切回会话都不会重复请求。
 */
const PRIVATE_CHAT_IMAGE = /(?:^|\/)attach\/private-chat\/\d+\//i;

/** 缓存上限：长会话翻历史时不要无限堆 blob。 */
const MAX_CACHED_IMAGES = 120;

/**
 * 取私有图片在服务端 metadata 里的原始路径。
 *
 * 调用方拿到的可能是 `attach/private-chat/...`、`/attach/private-chat/...`，
 * 也可能是已经拼过附件域名的完整地址，这里统一还原成服务端认的那一段。
 */
function privateChatImageKey(raw: string | null | undefined): string {
  const value = String(raw ?? "").trim();
  if (!value) return "";
  const match = PRIVATE_CHAT_IMAGE.exec(value);
  if (!match) return "";
  return value.slice(match.index).replace(/^\/+/, "");
}

export function isPrivateChatImage(raw: string | null | undefined): boolean {
  return privateChatImageKey(raw) !== "";
}

const blobCache = new Map<string, Promise<Blob>>();
const urlCache = new Map<string, Promise<string>>();

function remember<T>(
  cache: Map<string, Promise<T>>,
  key: string,
  task: Promise<T>,
): Promise<T> {
  cache.set(key, task);
  task.catch(() => cache.delete(key));
  return task;
}

function fetchPrivateBlob(path: string): Promise<Blob> {
  const key = privateChatImageKey(path) || path.trim();
  const cached = blobCache.get(key);
  if (cached) return cached;
  return remember(
    blobCache,
    key,
    (async () => {
      const response = await clientFetch(
        `${resolveApiBaseURL()}/client/chat-images?path=${encodeURIComponent(key)}`,
      );
      if (!response.ok) throw new Error(`图片加载失败：${response.status}`);
      return response.blob();
    })(),
  );
}

function fetchPrivateBlobUrl(path: string): Promise<string> {
  const key = privateChatImageKey(path) || path.trim();
  const cached = urlCache.get(key);
  if (cached) return cached;
  return remember(
    urlCache,
    key,
    (async () => {
      const url = URL.createObjectURL(await fetchPrivateBlob(key));
      // 缓存满了先回收最早的一张；正在显示的那几张会重新请求，不会白屏。
      while (urlCache.size > MAX_CACHED_IMAGES) {
        const oldest = urlCache.keys().next().value;
        if (oldest === undefined) break;
        const task = urlCache.get(oldest);
        urlCache.delete(oldest);
        task
          ?.then((value) => {
            if (value.startsWith("blob:")) URL.revokeObjectURL(value);
          })
          .catch(() => undefined);
      }
      return url;
    })(),
  );
}

/** 同步能拿到的那部分：非私有地址直接给可用的 URL，私有地址要等异步。 */
export function resolveChatImageUrl(raw?: string | null): string {
  if (!raw) return "";
  if (!isPrivateChatImage(raw)) return attachUrl(raw);
  return "";
}

/**
 * 附件图渲染用。私有图先返回空串，取到 blob 后再更新，
 * 组件里按空串跳过渲染即可。
 */
export function useChatImageUrl(raw?: string | null): string {
  const [url, setUrl] = useState(() => resolveChatImageUrl(raw));

  useEffect(() => {
    const path = String(raw ?? "").trim();
    if (!path) {
      setUrl("");
      return;
    }
    if (!isPrivateChatImage(path)) {
      setUrl(attachUrl(path));
      return;
    }

    let alive = true;
    setUrl("");
    fetchPrivateBlobUrl(path)
      .then((value) => {
        if (alive) setUrl(value);
      })
      .catch(() => {
        // 文件被清掉或网络失败：保持空，气泡里只显示「图片」占位。
        if (alive) setUrl("");
      });
    return () => {
      alive = false;
    };
  }, [raw]);

  return url;
}

/**
 * 需要像素时用（出图参考图、历史图回传工具）。
 * 私有图走鉴权请求，其余仍按公开附件地址取。
 */
export async function loadChatImageDataUrl(raw: string): Promise<string> {
  const path = String(raw ?? "").trim();
  if (!path) throw new Error("图片地址为空");

  let blob: Blob;
  if (isPrivateChatImage(path)) {
    blob = await fetchPrivateBlob(path);
  } else {
    const response = await fetch(attachUrl(path));
    if (!response.ok) throw new Error(`加载失败：${response.status}`);
    blob = await response.blob();
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error("读取失败"));
    reader.readAsDataURL(blob);
  });
}
