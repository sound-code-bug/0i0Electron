import { Navigate, useParams } from "react-router-dom";

/**
 * 旧版聊天路由只做兼容跳转。
 * 真实会话创建、消息发送和流式展示全部由 /dialogue 处理。
 */
export default function LegacyChatRoute() {
  const { id } = useParams();
  const agentId = id && /^\d+$/.test(id) ? id : "";
  const target = agentId
    ? `/dialogue?agent=${encodeURIComponent(agentId)}`
    : "/dialogue";

  return <Navigate to={target} replace />;
}
