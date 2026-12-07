const VIDEO_REQUEST_PATTERNS = [
  /图生视频|文生视频|视频生视频/i,
  /(?:生成|制作|做|转)(?:一|一个|一条|一条|一段|段)?[^。！？!?\n]{0,20}(?:视频|短片)/i,
  /(?:拍|来)(?:一|一个|条|段)?(?:自拍)?(?:视频|短片)/i,
  /(?:再发|发给我|发给)(?:一|一个|条|段)?[^。！？!?\n]{0,20}(?:视频|短片)/i,
  /要(?:一|一个|条|段)?[^。！？!?\n]{0,16}(?:视频|短片)/i,
];

const VIDEO_WORK_CLAIM =
  /已提交|正在提交|提交中|提交成功|提交完|又提交|派出去了?|已派出|发出去了?|排队中|正在排队|还在排|生成中|正在生成|视频在(?:生成|制作)|生成好了|已生成|正在制作|制作中|等出来|生成完.{0,24}(?:给你看|发给你)|出来.{0,12}(?:给你看|发给你)/i;

const VIDEO_NEGATION =
  /(?:没有|没|未|并未|未能|无法|不能|失败).{0,16}(?:提交|生成|派出|发出|发送)/i;

/** 用户本轮是否明确要求创建一段视频，而不是在讨论已有视频。 */
export function isExplicitVideoRequest(text: string): boolean {
  const value = String(text ?? "").trim();
  return value !== "" && VIDEO_REQUEST_PATTERNS.some((pattern) => pattern.test(value));
}

/**
 * 模型是否声称视频已经提交或正在生成。
 *
 * 这个判断只在没有真实 generate_video 工具结果时使用，用来拦截
 * “已经派出去”“前两条还在排”这类没有事实依据的完成声明。
 */
export function claimsUnverifiedVideoWork(text: string): boolean {
  const value = String(text ?? "").trim();
  if (!value || VIDEO_NEGATION.test(value)) return false;
  return VIDEO_WORK_CLAIM.test(value);
}
