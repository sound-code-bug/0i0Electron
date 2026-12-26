import { DESKTOP_CONTROL_TOOL_NAMES } from "@/services/desktop-control-tools";
import type { DialogueMessage } from "../data";
import { dialogueMessageText } from "./dialogue-data";
import { mergeLoadedDialogueMessages } from "./history";

/**
 * 桌面任务状态持久化与服务端历史合并。生命周期只由真实工具事件驱动，
 * 不按用户原文关键词创建/停止任务。
 */

const DESKTOP_TASK_TTL_MS = 60 * 60 * 1000;
const DESKTOP_TASK_STORAGE_KEY = "0i0.desktop-task-state.v1";

export interface DesktopTaskState {
  goal: string;
  startedAt: number;
  updatedAt: number;
  successfulActions: number;
}

export function isComputerControlTool(name: string): boolean {
  // computer_use 开启真实桌面会话；其余动作由 desktop-control-tools 维护。
  return name === "computer_use" || DESKTOP_CONTROL_TOOL_NAMES.has(name);
}

export function dialogueMessageSignature(message: DialogueMessage): string {
  return `${message.role}\u0000${dialogueMessageText(message).trim()}`;
}

/**
 * 服务端历史与本地消息的增量合并。
 *
 * 回复完成后拿到的服务端历史只作为「已落库」的权威版本，不能整体替换 messages：
 * - 服务端已有同文/同 id 的消息时以服务端为准（去重）；
 * - 保留本地尚未落库的乐观消息（负 id 的刚发送用户气泡）与 streaming 末尾消息；
 * - 保留本地已加载的更早历史（分页加载过、不在本次 60 条窗口内的消息）。
 */
export function mergeServerHistory(
  localMessages: DialogueMessage[],
  serverMessages: DialogueMessage[],
  suppressedSignatures?: Set<string>,
): DialogueMessage[] {
  // 失败轮次的旧回复不进时间线：用户已经重发，它夹在两条用户消息中间。
  const visibleServerMessages = suppressedSignatures?.size
    ? serverMessages.filter(
        (m) =>
          m.role !== "ai" ||
          !suppressedSignatures.has(dialogueMessageSignature(m)),
      )
    : serverMessages;
  // 乐观消息 / streaming 末尾消息的去重与保留复用历史加载的同一套规则
  const merged = mergeLoadedDialogueMessages(visibleServerMessages, localMessages);

  const serverIds = new Set(
    visibleServerMessages.map((message) => message.id),
  );
  const serverSignatures = new Set(
    visibleServerMessages.map(dialogueMessageSignature),
  );
  const serverTimestamps = visibleServerMessages
    .map((message) => message.timestamp)
    .filter((value): value is number => typeof value === "number" && value > 0);
  if (serverTimestamps.length === 0) return merged;
  const earliestServerTimestamp = Math.min(...serverTimestamps);

  // 比服务端窗口更早的本地历史：mergeLoadedDialogueMessages 会丢弃，需要单独前置
  const olderLocal = localMessages.filter((message) => {
    if (message.id <= 0 || serverIds.has(message.id)) return false;
    if ("streaming" in message && message.streaming === true) return false;
    if (serverSignatures.has(dialogueMessageSignature(message))) return false;
    return (
      typeof message.timestamp === "number" &&
      message.timestamp > 0 &&
      message.timestamp < earliestServerTimestamp
    );
  });
  if (olderLocal.length === 0) return merged;

  return [...olderLocal, ...merged];
}

export function loadDesktopTasks(): Map<string, DesktopTaskState> {
  const tasks = new Map<string, DesktopTaskState>();
  if (typeof window === "undefined") return tasks;
  try {
    const raw = window.localStorage.getItem(DESKTOP_TASK_STORAGE_KEY);
    if (!raw) return tasks;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const now = Date.now();
    for (const [conversationId, value] of Object.entries(parsed)) {
      if (!conversationId || !value || typeof value !== "object") continue;
      const row = value as Record<string, unknown>;
      const updatedAt = Number(row.updatedAt);
      const startedAt = Number(row.startedAt);
      if (
        !Number.isFinite(updatedAt) ||
        !Number.isFinite(startedAt) ||
        now - updatedAt > DESKTOP_TASK_TTL_MS
      ) {
        continue;
      }
      tasks.set(conversationId, {
        goal: String(row.goal ?? ""),
        startedAt,
        updatedAt,
        successfulActions: Math.max(
          0,
          Math.trunc(Number(row.successfulActions) || 0),
        ),
      });
    }
  } catch {
    // Corrupt local state must not block chat.
  }
  return tasks;
}

export function persistDesktopTasks(tasks: Map<string, DesktopTaskState>): void {
  if (typeof window === "undefined") return;
  try {
    const now = Date.now();
    const payload: Record<string, DesktopTaskState> = {};
    for (const [conversationId, task] of tasks) {
      if (now - task.updatedAt <= DESKTOP_TASK_TTL_MS) {
        payload[conversationId] = task;
      }
    }
    if (Object.keys(payload).length > 0) {
      window.localStorage.setItem(
        DESKTOP_TASK_STORAGE_KEY,
        JSON.stringify(payload),
      );
    } else {
      window.localStorage.removeItem(DESKTOP_TASK_STORAGE_KEY);
    }
  } catch {
    // Storage quota/privacy errors must not interrupt desktop execution.
  }
}
