import { useEffect, useRef, useState } from "react";
import { post } from "@/utils/request";
import { executeAgentTool } from "@/services/agent-tools";

export function MessageBubble({ msg, char }) {
  const isUser = msg.role === "user";
  return (
    <div className={`flex gap-3 ${isUser ? "flex-row-reverse" : ""}`}>
      {!isUser && (
        <img
          src={char.avatar}
          className="w-9 h-9 rounded-full object-cover shrink-0 ring-2"
          style={{ "--tw-ring-color": char.color + "55" }}
        />
      )}
      <div
        className={`max-w-[75%] ${isUser ? "items-end" : "items-start"} flex flex-col`}
      >
        {!isUser && (
          <span className="text-xs text-[#9AA0A6] mb-1 ml-1">{char.name}</span>
        )}
        <div
          className={`
            px-4 py-2.5 rounded-2xl text-[15px] leading-relaxed break-words
            ${
              isUser
                ? "bg-[#4F7CFF] text-white rounded-tr-md"
                : "bg-[#1E232B] text-[#E8EAED] rounded-tl-md border border-[#232830]"
            }
          `}
        >
          {msg.text}
        </div>
        <div
          className={`flex items-center gap-2 mt-1 text-[11px] text-[#6B7280] ${isUser ? "mr-1" : "ml-1"}`}
        >
          <span>{msg.time}</span>
          {!isUser && (
            <>
              <button className="hover:text-[#E8EAED]">🔊</button>
              <button className="hover:text-[#E8EAED]">复制</button>
              <button className="hover:text-[#E8EAED]">重生成</button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------- 输入区 ----------
export function InputDock({ value, onChange, onSend, char, onSwitchChar }) {
  const [skillTestOpen, setSkillTestOpen] = useState(false);
  const onKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      onSend();
    }
  };
  return (
    <div className="bg-[#161A21] border border-[#232830] rounded-2xl p-2 focus-within:border-[#4F7CFF]/50 transition">
      {/* 角色切换条 */}
      <div className="flex items-center gap-2 px-2 pb-2 border-b border-[#232830]">
        <button
          onClick={onSwitchChar}
          className="flex items-center gap-1.5 text-xs text-[#9AA0A6] hover:text-[#E8EAED] transition"
        >
          <img
            src={char.avatar}
            className="w-4 h-4 rounded-full object-cover"
          />
          当前：{char.name}
          <span>▾</span>
        </button>
      </div>

      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        rows={1}
        placeholder={`对 ${char.name} 说点什么...`}
        className="w-full bg-transparent text-[15px] text-[#E8EAED] placeholder-[#6B7280] px-2 py-2 resize-none outline-none max-h-32"
        style={{ minHeight: 40 }}
      />

      <div className="flex items-center justify-between px-1 pt-1">
        <div className="flex items-center gap-1">
          <IconBtn title="附件">＋</IconBtn>
          <IconBtn title="语音">🎤</IconBtn>
          <IconBtn title="图片">🖼</IconBtn>
          <IconBtn title="Skill 测试" onClick={() => setSkillTestOpen(true)}>
            🛠
          </IconBtn>
        </div>
        <button
          onClick={onSend}
          disabled={!value.trim()}
          className="px-4 py-1.5 rounded-lg bg-[#4F7CFF] text-white text-sm font-medium disabled:opacity-30 disabled:cursor-not-allowed hover:bg-[#4F7CFF]/90 transition"
        >
          发送
        </button>
      </div>
      <SkillTestPanel
        open={skillTestOpen}
        onClose={() => setSkillTestOpen(false)}
      />
    </div>
  );
}

export function IconBtn({
  children,
  title,
  onClick,
  disabled = false,
}: {
  children: any;
  title: string;
  onClick?: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      title={title}
      onClick={onClick}
      disabled={disabled}
      className="w-8 h-8 rounded-lg hover:bg-[#232830] flex items-center justify-center text-[#9AA0A6] hover:text-[#E8EAED] transition disabled:opacity-40 disabled:cursor-not-allowed"
    >
      {children}
    </button>
  );
}

function SkillTestPanel({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [message, setMessage] = useState("/create-ex");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [skillInfo, setSkillInfo] = useState<any>(null);
  const [skillWorkspace, setSkillWorkspace] = useState("");
  const [messages, setMessages] = useState<any[]>([
    { role: "assistant", content: "已进入 create-ex 测试，请输入 /create-ex 或补充昵称和关系信息。" },
  ]);

  useEffect(() => {
    if (open) {
      setError("");
    }
  }, [open]);

  if (!open) return null;

  const runTest = async () => {
    const input = message.trim();
    if (!input || loading) return;

    setLoading(true);
    setError("");
    let history = [...messages, { role: "user", content: input }];
    setMessages(history);
    setMessage("");

    try {
      let workspace = skillWorkspace;
      if (!workspace && window.desktopTools) {
        const workspaceResult = await window.desktopTools.tool(
          "desktop_get_skill_workspace",
          { skill_name: "create-ex" },
        );
        workspace = String(workspaceResult?.data?.path ?? "");
        setSkillWorkspace(workspace);
      }

      for (let turn = 0; turn < 5; turn++) {
        const response = await post<any>("/client/skills/test-chat", {
          skill_name: "create-ex",
          workspace_dir: workspace,
          messages: history,
        });
        if (response?.status !== 200) {
          throw new Error(response?.info || "Skill 对话失败");
        }

        const data = response.data;
        setSkillInfo(data.skill);

        const assistantMessage =
          data.assistant_message || {
            role: "assistant",
            content: data.reply || "",
          };
        history = [...history, assistantMessage];
        setMessages(history);

        const calls = data.tool_calls || [];
        if (calls.length === 0) {
          break;
        }

        for (const call of calls) {
          setMessages((prev) => [
            ...prev,
            {
              role: "tool",
              name: call.name,
              content: `正在执行：${call.name}`,
              tool_call_id: call.tool_call_id,
            },
          ]);

          const toolResult = await executeAgentTool({
            tool_call_id: call.tool_call_id,
            name: call.name,
            arguments: rewriteToolArguments(
              call.name,
              call.arguments || "{}",
              workspace,
            ),
          });
          const toolMessage = {
            role: "tool",
            tool_call_id: call.tool_call_id,
            name: call.name,
            content: toolResult.content || "",
          };
          history = [...history, toolMessage];
          setMessages(history);
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4">
      <div className="w-full max-w-3xl overflow-hidden rounded-2xl border border-[#2A3038] bg-[#161A21] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#232830] px-5 py-4">
          <div>
            <div className="text-base font-semibold text-[#E8EAED]">
              固定 Skill 测试
            </div>
            <div className="mt-1 text-xs text-[#9AA0A6]">
              POST /client/skills/test · create-ex
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg px-2 py-1 text-[#9AA0A6] hover:bg-[#232830] hover:text-[#E8EAED]"
          >
            ✕
          </button>
        </div>

        <div className="space-y-4 p-5">
          <div className="flex gap-2">
            <input
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="min-w-0 flex-1 rounded-lg border border-[#2A3038] bg-[#0F1115] px-3 py-2 text-sm text-[#E8EAED] outline-none focus:border-[#4F7CFF]/60"
              placeholder="/create-ex"
            />
            <button
              onClick={runTest}
              disabled={loading}
              className="rounded-lg bg-[#4F7CFF] px-4 py-2 text-sm font-medium text-white disabled:opacity-40"
            >
              {loading ? "加载中..." : "测试"}
            </button>
          </div>

          {error && (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">
              {error}
            </div>
          )}

          {skillInfo && (
            <>
              <div className="grid grid-cols-2 gap-3 text-sm">
                <Info label="Skill" value={skillInfo.name} />
                <Info label="允许工具" value={skillInfo.allowed_tools} />
                <Info label="资源包" value={skillInfo.package_path} />
                <Info label="Skill 目录" value={skillInfo.skill_dir} />
                <Info label="客户端工作区" value={skillWorkspace} />
              </div>
            </>
          )}

          <div className="max-h-[420px] space-y-3 overflow-y-auto rounded-xl border border-[#232830] bg-[#0F1115] p-4">
            {messages.map((item, index) => (
              <div
                key={`${item.role}-${index}`}
                className={`flex ${item.role === "user" ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={`max-w-[86%] whitespace-pre-wrap break-words rounded-xl px-3 py-2 text-sm leading-6 ${
                    item.role === "user"
                      ? "bg-[#4F7CFF] text-white"
                      : item.role === "tool"
                        ? "border border-emerald-500/20 bg-emerald-500/10 font-mono text-xs text-emerald-200"
                        : "border border-[#232830] bg-[#1E232B] text-[#E8EAED]"
                  }`}
                >
                  {item.role === "tool" ? `[${item.name}]\n${item.content}` : item.content}
                </div>
              </div>
            ))}
            {loading && (
              <div className="text-xs text-[#9AA0A6]">模型处理中...</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function Info({ label, value }: { label: string; value?: string }) {
  return (
    <div className="rounded-lg border border-[#232830] bg-[#1E232B] p-3">
      <div className="text-[11px] text-[#6B7280]">{label}</div>
      <div className="mt-1 break-all text-xs text-[#E8EAED]">{value || "-"}</div>
    </div>
  );
}

function rewriteToolArguments(
  name: string,
  rawArguments: string,
  workspace: string,
): string {
  let args: Record<string, any> = {};
  try {
    args = JSON.parse(rawArguments || "{}");
  } catch {
    args = {};
  }

  if (name === "terminal_exec" && workspace && !args.cwd) {
    args.cwd = workspace;
  }

  if (name === "desktop_write_file" && workspace && args.path) {
    const normalized = String(args.path).replace(/\\/g, "/");
    const match = normalized.match(/(?:^|\/)exes\/(.+)$/);
    if (match?.[1]) {
      args.path = `${workspace.replace(/\\/g, "/")}/exes/${match[1]}`;
    }
  }

  return JSON.stringify(args);
}

// ---------- 右侧角色档案 ----------
export function CharacterProfile({ char, onSwitch }) {
  return (
    <div className="p-5 space-y-5">
      {/* 头像 + 名字 */}
      <div className="flex flex-col items-center text-center">
        <div className="relative">
          <img
            src={char.avatar}
            className="w-20 h-20 rounded-full object-cover ring-4"
            style={{ "--tw-ring-color": char.color + "33" }}
          />
          <span
            className="absolute -bottom-1 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full text-[10px] font-medium text-white"
            style={{ background: char.color }}
          >
            Lv.{char.level}
          </span>
        </div>
        <h3 className="mt-3 text-base font-semibold">{char.name}</h3>
        <p className="text-xs text-[#9AA0A6]">{char.persona}</p>
      </div>

      {/* 亲密度 */}
      <div>
        <div className="flex justify-between text-xs mb-1.5">
          <span className="text-[#9AA0A6]">亲密度</span>
          <span style={{ color: char.color }}>{char.intimacy}%</span>
        </div>
        <div className="h-1.5 bg-[#232830] rounded-full overflow-hidden">
          <div
            className="h-full rounded-full transition-all"
            style={{ width: `${char.intimacy}%`, background: char.color }}
          />
        </div>
      </div>

      {/* 统计 */}
      <div className="grid grid-cols-2 gap-2">
        <Stat label="对话" value={char.chats} />
        <Stat label="记忆" value={char.memories} />
      </div>

      {/* 性格标签 */}
      <div>
        <p className="text-xs text-[#9AA0A6] mb-2">性格设定</p>
        <div className="flex flex-wrap gap-1.5">
          {char.tags.map((t) => (
            <span
              key={t}
              className="px-2 py-0.5 rounded-md text-[11px] bg-[#232830] text-[#9AA0A6]"
            >
              {t}
            </span>
          ))}
        </div>
      </div>

      {/* 开场白 */}
      <div>
        <p className="text-xs text-[#9AA0A6] mb-2">开场白</p>
        <p className="text-sm text-[#E8EAED] leading-relaxed bg-[#1E232B] rounded-lg p-3 border border-[#232830]">
          “{char.greeting}”
        </p>
      </div>

      {/* 语音 */}
      <div>
        <p className="text-xs text-[#9AA0A6] mb-2">语音</p>
        <button className="w-full flex items-center justify-between px-3 py-2 rounded-lg bg-[#1E232B] border border-[#232830] hover:border-[#4F7CFF]/50 transition text-sm">
          <span>{char.voice}</span>
          <span className="text-[#9AA0A6]">▶</span>
        </button>
      </div>

      {/* 操作 */}
      <div className="flex gap-2 pt-2">
        <button
          onClick={onSwitch}
          className="flex-1 py-2 rounded-lg bg-[#4F7CFF] text-white text-sm font-medium hover:bg-[#4F7CFF]/90 transition"
        >
          切换角色
        </button>
        <button className="px-3 py-2 rounded-lg bg-[#232830] text-sm hover:bg-[#2A3038] transition">
          编辑
        </button>
      </div>
    </div>
  );
}

function Stat({ label, value }) {
  return (
    <div className="bg-[#1E232B] border border-[#232830] rounded-lg p-2.5 text-center">
      <div className="text-base font-semibold">{value}</div>
      <div className="text-[11px] text-[#9AA0A6] mt-0.5">{label}</div>
    </div>
  );
}

// ---------- 角色切换弹层 ----------
export function CharacterPicker({ characters, currentId, onSelect, onClose }) {
  return (
    <>
      {/* 遮罩 */}
      <div className="fixed inset-0 bg-black/50 z-40" onClick={onClose} />
      {/* 弹层 */}
      <div className="fixed left-4 top-16 w-[320px] bg-[#161A21] border border-[#232830] rounded-2xl shadow-2xl z-50 overflow-hidden">
        <div className="px-4 py-3 border-b border-[#232830] flex items-center justify-between">
          <span className="text-sm font-medium">切换角色</span>
          <button
            onClick={onClose}
            className="text-[#9AA0A6] hover:text-[#E8EAED]"
          >
            ✕
          </button>
        </div>
        <div className="max-h-[400px] overflow-y-auto p-2">
          {characters.map((c) => (
            <button
              key={c.id}
              onClick={() => onSelect(c)}
              className={`
                w-full flex items-center gap-3 p-3 rounded-xl transition text-left
                ${c.id === currentId ? "bg-[#232830]" : "hover:bg-[#1E232B]"}
              `}
            >
              <img
                src={c.avatar}
                className="w-10 h-10 rounded-full object-cover ring-2"
                style={{ "--tw-ring-color": c.color + "55" }}
              />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium">{c.name}</span>
                  <span className="text-[10px] text-[#9AA0A6]">
                    Lv.{c.level}
                  </span>
                </div>
                <div className="text-xs text-[#9AA0A6] truncate">
                  {c.persona}
                </div>
              </div>
              <div className="text-xs" style={{ color: c.color }}>
                ❤️ {c.intimacy}
              </div>
            </button>
          ))}
        </div>
        <div className="p-2 border-t border-[#232830]">
          <button className="w-full py-2 rounded-lg hover:bg-[#1E232B] text-sm text-[#9AA0A6] hover:text-[#E8EAED] transition">
            ＋ 创建新角色
          </button>
        </div>
      </div>
    </>
  );
}
