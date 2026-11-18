/**
 * 按 conversationId 隔离的流式请求注册表。
 *
 * 同一个对话只允许一个活跃请求；不同对话各自持有 AbortController，
 * 取消或完成其中一个不会影响其余对话。
 */
export class ConversationRequestRegistry {
  private readonly controllers = new Map<string, AbortController>();

  has(conversationKey: string): boolean {
    return this.controllers.has(conversationKey);
  }

  get(conversationKey: string): AbortController | undefined {
    return this.controllers.get(conversationKey);
  }

  /**
   * 只在当前会话没有活跃请求时返回新控制器；重复发送同一会话返回 null。
   */
  acquire(conversationKey: string): AbortController | null {
    if (!conversationKey || this.controllers.has(conversationKey)) {
      return null;
    }
    const controller = new AbortController();
    this.controllers.set(conversationKey, controller);
    return controller;
  }

  /**
   * 新会话创建期间先挂在临时 key，拿到 uuid 后迁移到真实 conversationId。
   */
  move(fromKey: string, toKey: string, controller: AbortController): void {
    if (fromKey === toKey) return;
    if (this.controllers.get(fromKey) === controller) {
      this.controllers.delete(fromKey);
    }
    this.controllers.set(toKey, controller);
  }

  release(conversationKey: string, controller?: AbortController): boolean {
    if (!conversationKey) return false;
    if (
      controller !== undefined &&
      this.controllers.get(conversationKey) !== controller
    ) {
      return false;
    }
    return this.controllers.delete(conversationKey);
  }

  abort(conversationKey: string): AbortController | undefined {
    const controller = this.controllers.get(conversationKey);
    if (!controller) return undefined;
    this.controllers.delete(conversationKey);
    controller.abort();
    return controller;
  }

  activeKeys(): string[] {
    return [...this.controllers.keys()];
  }

  clear(): void {
    for (const controller of this.controllers.values()) {
      controller.abort();
    }
    this.controllers.clear();
  }
}
