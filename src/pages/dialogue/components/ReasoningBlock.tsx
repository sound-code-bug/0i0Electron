interface ReasoningBlockProps {
  expanded?: boolean;
  messageId?: string;
  onToggle?: (messageId: string) => void;
  reasoning?: string;
  streaming?: boolean;
}

/**
 * 推理内容仅用于模型上下文和工具续传，不再在界面上提供查看入口。
 * 保留兼容组件，避免历史消息和旧调用点产生渲染错误。
 */
export default function ReasoningBlock(_props: ReasoningBlockProps) {
  return null;
}
