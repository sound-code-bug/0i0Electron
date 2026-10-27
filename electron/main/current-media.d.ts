import { type CurrentMediaResult } from '../../src/services/desktop-media';
/** 读取 Windows 当前媒体会话；其他平台返回明确的不可用结果。 */
export declare function readCurrentMedia(): Promise<CurrentMediaResult>;
