import { useEffect, useRef, useState } from "react";
import { Camera, Library, MoreHorizontal, PanelLeft, PanelRightOpen, Phone } from "lucide-react";
import DialogueIconButton from "./DialogueIconButton";
import ConversationQuickMenu from "./ConversationQuickMenu";
import type { DialogueConversation } from "../data";

interface DialogueHeaderProps {
  leftOpen: boolean;
  rightOpen: boolean;
  /** 顶栏显示的会话名（纯展示） */
  title: string;
  /** 服务端虚拟生命快照：关系阶段 / 心情 / 可用性 / 当前生活场景（纯展示） */
  persona?: {
    stage?: string;
    mood?: string;
    availability?: string;
    scene?: string;
    sceneNote?: string;
    sceneText?: string;
    conversationScene?: string;
  } | null;
  /** 当前会话身份色：标题前的状态点 */
  accentColor?: string;
  browserOpen: boolean;
  conversations: DialogueConversation[];
  activeId: string;
  onSelectConversation: (id: string) => void;
  onCreateConversation: () => void;
  onToggleLeft: () => void;
  onToggleRight: () => void;
  onToggleBrowser: () => void;
  /** 发起语音通话；通话进行中高亮。 */
  onStartVoiceCall: () => void;
  voiceCallActive?: boolean;
  /** 视觉（摄像头）是否开启；开关收在通话菜单里，输入区不再占位。 */
  cameraActive?: boolean;
  onToggleCamera?: () => void;
}

/**
 * 顶栏布局：左 = 会话入口 + 标题两行（标题 / 人格摘要），右 = 两个动作。
 *
 * 几条约束：
 * - 高度固定 h-14。副标题必须单行截断。折成两行会顶出顶栏，压到第一条消息上。
 * - 副标题缩进到标题文字左缘（状态点 6px + 间距 6px = 12px = pl-3），
 *   否则会顶在状态点下面，两行看起来是错位的。
 * - 右侧动作统一用 DialogueIconButton：尺寸、hover 底色、焦点环、描边粗细一致。
 */
export default function DialogueHeader({
  leftOpen,
  rightOpen,
  title,
  persona,
  accentColor,
  browserOpen,
  conversations,
  activeId,
  onSelectConversation,
  onCreateConversation,
  onToggleLeft,
  onToggleRight,
  onToggleBrowser,
  onStartVoiceCall,
  voiceCallActive = false,
  cameraActive = false,
  onToggleCamera,
}: DialogueHeaderProps) {
  const [callMenuOpen, setCallMenuOpen] = useState(false);
  const callMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!callMenuOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!callMenuRef.current?.contains(event.target as Node)) {
        setCallMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [callMenuOpen]);

  // 睡了就只报睡；醒着时把“她此刻在做什么”作为随机生活场景显示。
  const fullLifeScene = (persona?.sceneText || persona?.sceneNote || "").trim();
  const lifeScene =
    persona?.availability === "asleep"
      ? "睡着了"
      : fullLifeScene
        ? fullLifeScene
        : persona?.scene
          ? persona.scene === "出去走走"
            ? "在外面走走"
            : persona.scene === "想找你说话"
              ? "想找你说话"
                : persona.scene.startsWith("在")
                  ? persona.scene
                  : `在${persona.scene}`
          : persona?.availability === "busy"
            ? "在忙"
            : "";
  // 前三段是并列的状态标签，用「·」分隔；最后一段是「她此刻在做什么」，
  // 用逗号接在后面读成一整句，否则「平静 · 瘫在沙发上…」看着像两件无关的事。
  const statusText = [persona?.stage, persona?.mood, persona?.conversationScene]
    .filter(Boolean)
    .join(" · ");
  const personaText = lifeScene
    ? statusText
      ? `${statusText}，${lifeScene}`
      : lifeScene
    : statusText;

  return (
    <header className="dialogue-header relative z-30 flex h-14 shrink-0 items-center gap-2 border-b border-(--dlg-border-soft) bg-(--dlg-panel) px-2.5">
      <div className="flex min-w-0 flex-1 items-center gap-1">
        {leftOpen ? (
          <DialogueIconButton
            icon={PanelLeft}
            label="收起会话列表"
            active
            onClick={onToggleLeft}
            size="md"
          />
        ) : (
          <ConversationQuickMenu
            conversations={conversations}
            activeId={activeId}
            onSelect={onSelectConversation}
            onExpand={onToggleLeft}
            onCreate={onCreateConversation}
          />
        )}

        <div className="ml-1 flex min-w-0 flex-1 flex-col justify-center overflow-hidden">
          <div className="flex min-w-0 items-center gap-1.5">
            {accentColor && (
              <span
                className="size-1.5 shrink-0 rounded-full"
                style={{
                  background: accentColor,
                  boxShadow: `0 0 8px color-mix(in srgb, ${accentColor} 55%, transparent)`,
                }}
                aria-hidden="true"
              />
            )}
            <h1
              title={title}
              className="truncate text-[13px] font-semibold leading-4 tracking-[-0.01em] text-(--dlg-text)"
            >
              {title}
            </h1>
          </div>
          {personaText && (
            <p
              title={personaText}
              className="dialogue-header-status mt-0.5 text-[11px] leading-4 text-(--dlg-text-muted)"
              /* 有状态点时缩进对齐标题文字，没有时贴左 */
              style={{ paddingLeft: accentColor ? 12 : 0 }}
            >
              {personaText}
            </p>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1">
        {/* 语音通话 / 视觉识别：同一入口下拉，输入区不再放「视觉」占位 */}
        <div ref={callMenuRef} className="relative">
          <DialogueIconButton
            icon={Phone}
            label={
              voiceCallActive
                ? "通话中"
                : cameraActive
                  ? "视觉已开启"
                  : "语音通话与视觉"
            }
            active={voiceCallActive || cameraActive}
            onClick={() => setCallMenuOpen((open) => !open)}
            size="md"
          />
          {callMenuOpen && (
            <div
              role="menu"
              className="absolute right-0 top-full z-50 mt-1 w-36 overflow-hidden rounded-lg border border-(--dlg-border) bg-(--dlg-panel) p-1 shadow-[0_16px_40px_-24px_rgba(0,0,0,0.8)]"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setCallMenuOpen(false);
                  onStartVoiceCall();
                }}
                className="flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-[11.5px] text-(--dlg-text) transition-colors hover:bg-(--dlg-hover)"
              >
                <Phone className="size-3.5 text-(--dlg-text-muted)" aria-hidden="true" />
                语音通话
              </button>
              {onToggleCamera && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setCallMenuOpen(false);
                    onToggleCamera();
                  }}
                  aria-pressed={cameraActive}
                  className="flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-[11.5px] text-(--dlg-text) transition-colors hover:bg-(--dlg-hover)"
                >
                  <Camera
                    className={`size-3.5 ${cameraActive ? "text-(--color-accent)" : "text-(--dlg-text-muted)"}`}
                    aria-hidden="true"
                  />
                  {cameraActive ? "关闭视觉" : "视觉识别"}
                </button>
              )}
            </div>
          )}
        </div>
        {/* 素材库：和角色面板同一个位置，打开时先收起角色面板，避免两个右栏叠在一起 */}
        <DialogueIconButton
          icon={Library}
          label="素材库"
          onClick={() => {
            if (rightOpen) onToggleRight();
            window.dispatchEvent(new Event("dialogue:open-wardrobe"));
          }}
          size="md"
        />
        <DialogueIconButton
          icon={PanelRightOpen}
          label={browserOpen ? "收起侧边浏览器" : "展开侧边浏览器"}
          active={browserOpen}
          onClick={onToggleBrowser}
          size="md"
        />
        <DialogueIconButton
          icon={MoreHorizontal}
          label={rightOpen ? "收起角色信息" : "角色信息"}
          active={rightOpen}
          onClick={() => {
            // 角色信息与素材库同占右栏，打开这个就把那个收起
            if (!rightOpen) {
              window.dispatchEvent(new Event("dialogue:close-wardrobe"));
            }
            onToggleRight();
          }}
          size="md"
        />
      </div>
    </header>
  );
}
