export type VideoReferenceSource =
  | 'cached_user_image'
  | 'character_image'
  | 'current_user_image'
  | 'first_frame'
  | 'none';

interface VideoReferenceInput {
  agentAvatar?: string
  cachedUserImage?: string
  currentUserImage?: string
  firstFrame?: string
  useCharacterImage?: boolean
}

/**
 * 选择视频首帧来源。
 *
 * 优先级必须是「显式首帧 → 本轮新附图 → 角色头像 → 历史缓存附图」。
 * 历史缓存可能来自桌面截图、侧边浏览器或很早以前的上传，不能在用户
 * 只说“生成角色自拍视频”时抢走首帧。
 */
export function selectVideoReferenceSource(
  input: VideoReferenceInput,
): VideoReferenceSource {
  if (String(input.firstFrame ?? '').trim()) return 'first_frame'
  if (String(input.currentUserImage ?? '').trim()) return 'current_user_image'
  if (input.useCharacterImage && String(input.agentAvatar ?? '').trim()) {
    return 'character_image'
  }
  if (String(input.cachedUserImage ?? '').trim()) return 'cached_user_image'
  return 'none'
}
