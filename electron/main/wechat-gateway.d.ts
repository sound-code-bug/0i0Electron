import type { WechatBindSession, WechatConversationMap } from '../../src/types/wechat-gateway';
/**
 * 注册微信网关 IPC。只允许调用一次；主进程重启后会自动恢复本地绑定并开始收消息。
 */
export declare function registerWechatGatewayHandlers(): void;
export declare function getConversationMap(): WechatConversationMap;
export declare function setConversationMapping(wechatUserId: string, uuid: string): void;
export declare function getSession(): WechatBindSession;
