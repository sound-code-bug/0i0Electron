import { useEffect, useMemo, useState } from "react";
import {
  Bot,
  Check,
  Loader2,
  MessageSquare,
  QrCode,
  Search,
  Sparkles,
  Zap,
} from "lucide-react";
import { Switch } from "@/components/ui/switch";
import SettingsPanel from "./SettingsPanel";
import SettingGroup from "./SettingGroup";
import SettingRow from "./SettingRow";
import { getAgents, type Agent } from "@/services/api/client-characters";
import { loadSelection, saveSelection } from "@/services/ai-selection";
import {
  loadWechatSelection,
  saveWechatSelection,
} from "@/services/wechat-selection";
import { attachUrl } from "@/utils/attach";
import type { SettingsPanelProps } from "../useSettings";

/** 智能体列表行：头像/图标 + 名称 + 描述 + 选中态（默认智能体与 ClawBot 角色共用） */
function AgentListRow({
  agent,
  active,
  onClick,
}: {
  agent: Agent;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full cursor-pointer items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-(--color-sidebar-hover) ${
        active ? "bg-(--color-accent)/5" : ""
      }`}
    >
      {agent.image ? (
        <img
          src={attachUrl(agent.image)}
          alt={agent.name}
          className="size-8 shrink-0 rounded-lg object-cover"
        />
      ) : (
        <span
          className={`flex size-8 shrink-0 items-center justify-center rounded-lg transition-colors ${
            active
              ? "bg-(--color-accent)/10 text-(--color-accent)"
              : "bg-(--color-sidebar-hover) text-(--color-text-secondary)"
          }`}
        >
          <Bot className="size-4" />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span
          className={`block truncate text-sm transition-colors ${
            active
              ? "font-medium text-(--color-accent)"
              : "text-(--color-text-primary)"
          }`}
        >
          {agent.name}
        </span>
        <span className="mt-0.5 block truncate text-[11px] text-(--color-text-secondary)">
          {agent.description || "暂无描述"}
        </span>
      </span>
      <span
        className={`flex size-4.5 shrink-0 items-center justify-center rounded-full border transition-colors ${
          active
            ? "border-(--color-accent) bg-(--color-accent) text-white"
            : "border-(--color-border)"
        }`}
      >
        {active && <Check className="size-3" />}
      </span>
    </button>
  );
}

/**
 * 智能体设置面板：默认智能体（真实 /client/agents 列表）+ 对话偏好。
 *
 * 选中的智能体同时写入两处，保证对话页与设置页共用同一数据源：
 * - ai-selection（localStorage）：对话面板发送请求时注入 agent_id，实时生效；
 * - settings.defaultAgentId：新建会话兜底，并随设置同步到后端。
 */
export default function AgentPanel({
  settings,
  update,
  notify,
}: SettingsPanelProps) {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [loading, setLoading] = useState(true);
  const [keyword, setKeyword] = useState("");

  /** 当前选中：优先 ai-selection（对话页实际生效值），回退设置项 */
  const [selectedId, setSelectedId] = useState<number | null>(
    () => loadSelection().agentId ?? settings.defaultAgentId,
  );
  /** ClawBot 专属角色：独立于默认智能体，未设置时微信对话跟随默认智能体 */
  const [clawbotId, setClawbotId] = useState<number | null>(
    () => loadWechatSelection().agentId ?? null,
  );

  useEffect(() => {
    let cancelled = false;
    getAgents({ category: 1, pageSize: 100 })
      .then((res) => {
        if (cancelled) return;
        setAgents(res.data?.data ?? []);
      })
      .catch(() => {
        // 未登录 / 网络异常：保持空列表，下方展示空态提示
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const filtered = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    if (!kw) return agents;
    return agents.filter(
      (a) =>
        a.name.toLowerCase().includes(kw) ||
        (a.description ?? "").toLowerCase().includes(kw),
    );
  }, [agents, keyword]);

  /** 切换默认智能体：同步写入 ai-selection + 设置项 */
  const pickAgent = (agent: Agent) => {
    setSelectedId(agent.id);
    saveSelection({ agentId: agent.id, agentName: agent.name });
    update({ defaultAgentId: agent.id, defaultAgentName: agent.name });
    notify(`已将默认智能体切换为「${agent.name}」`);
  };

  /** 指定 ClawBot 角色：仅影响微信 ClawBot 对话 */
  const pickClawbotAgent = (agent: Agent) => {
    setClawbotId(agent.id);
    saveWechatSelection({ agentId: agent.id, agentName: agent.name });
    notify(`已将 ClawBot 角色切换为「${agent.name}」`);
  };

  /** 恢复跟随默认智能体 */
  const clearClawbotAgent = () => {
    setClawbotId(null);
    saveWechatSelection({ agentId: undefined, agentName: undefined });
    notify("ClawBot 已恢复跟随默认智能体");
  };

  return (
    <SettingsPanel
      icon={<Sparkles className="size-5" />}
      title="智能体设置"
      desc="配置默认智能体与对话偏好"
    >
      <SettingGroup title="默认智能体">
        {/* 搜索框 */}
        <div className="border-b border-(--color-border) px-4 py-3">
          <div className="flex items-center gap-2 rounded-xl border border-(--color-border) bg-(--color-bg-primary) px-3 py-2">
            <Search className="size-3.5 shrink-0 text-(--color-text-secondary)" />
            <input
              type="text"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜索智能体名称或描述"
              className="min-w-0 flex-1 bg-transparent text-sm text-(--color-text-primary) placeholder:text-(--color-text-secondary) focus:outline-none"
            />
          </div>
          <p className="mt-2 text-[11px] text-(--color-text-secondary)">
            切换后立即生效；未单独设置 ClawBot 角色时，微信对话也使用该智能体
          </p>
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-2 px-4 py-8 text-xs text-(--color-text-secondary)">
            <Loader2 className="size-3.5 animate-spin" />
            加载智能体列表…
          </div>
        ) : filtered.length === 0 ? (
          <div className="px-4 py-8 text-center text-xs text-(--color-text-secondary)">
            {agents.length === 0
              ? "暂无可用智能体，请先登录账号"
              : "没有匹配的智能体"}
          </div>
        ) : (
          filtered.map((agent) => {
            return (
              <AgentListRow
                key={agent.id}
                agent={agent}
                active={selectedId === agent.id}
                onClick={() => pickAgent(agent)}
              />
            );
          })
        )}
      </SettingGroup>

      <div className="mt-5">
        <SettingGroup title="ClawBot 角色">
          <button
            type="button"
            onClick={clearClawbotAgent}
            className={`flex w-full cursor-pointer items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-(--color-sidebar-hover) ${
              clawbotId === null ? "bg-(--color-accent)/5" : ""
            }`}
          >
            <span
              className={`flex size-8 shrink-0 items-center justify-center rounded-lg transition-colors ${
                clawbotId === null
                  ? "bg-(--color-accent)/10 text-(--color-accent)"
                  : "bg-(--color-sidebar-hover) text-(--color-text-secondary)"
              }`}
            >
              <QrCode className="size-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span
                className={`block truncate text-sm transition-colors ${
                  clawbotId === null
                    ? "font-medium text-(--color-accent)"
                    : "text-(--color-text-primary)"
                }`}
              >
                跟随默认智能体
              </span>
              <span className="mt-0.5 block truncate text-[11px] text-(--color-text-secondary)">
                微信对话使用上方默认智能体
              </span>
            </span>
            <span
              className={`flex size-4.5 shrink-0 items-center justify-center rounded-full border transition-colors ${
                clawbotId === null
                  ? "border-(--color-accent) bg-(--color-accent) text-white"
                  : "border-(--color-border)"
              }`}
            >
              {clawbotId === null && <Check className="size-3" />}
            </span>
          </button>
          {loading ? (
            <div className="flex items-center justify-center gap-2 px-4 py-5 text-xs text-(--color-text-secondary)">
              <Loader2 className="size-3.5 animate-spin" />
              加载智能体列表…
            </div>
          ) : filtered.length === 0 ? (
            <div className="px-4 py-5 text-center text-xs text-(--color-text-secondary)">
              {agents.length === 0
                ? "暂无可用智能体，请先登录账号"
                : "没有匹配的智能体"}
            </div>
          ) : (
            filtered.map((agent) => (
              <AgentListRow
                key={agent.id}
                agent={agent}
                active={clawbotId === agent.id}
                onClick={() => pickClawbotAgent(agent)}
              />
            ))
          )}
        </SettingGroup>
      </div>

      <div className="mt-5">
        <SettingGroup title="对话偏好">
          <SettingRow
            icon={<MessageSquare className="size-4" />}
            label="自动滚动"
            desc="新消息到达时自动滚动到底部"
          >
            <Switch
              checked={settings.autoScroll}
              onCheckedChange={(autoScroll) => update({ autoScroll })}
            />
          </SettingRow>
          <SettingRow
            icon={<Zap className="size-4" />}
            label="快捷回复"
            desc="展示常用回复短语一键发送"
          >
            <Switch
              checked={settings.quickReply}
              onCheckedChange={(quickReply) => update({ quickReply })}
            />
          </SettingRow>
        </SettingGroup>
      </div>
    </SettingsPanel>
  );
}
