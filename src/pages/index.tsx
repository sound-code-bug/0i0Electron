import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
} from "react";
import { useNavigate } from "react-router-dom";
import { animate, createTimeline } from "animejs";
import { message } from "@/components/ui/message";
import { AppPageShell } from "@/layout";
import { useSpeechInput } from "@/hooks/useSpeechInput";
import { getHomeAssistant } from "@/services/api/client-characters";
import { startConversation } from "@/services/api/client-chat";
import { stashHomeEntry } from "@/services/home-entry";
import { useScenesStore, type SceneItem } from "@/stores/scenesStore";
import { shouldReduceMotion } from "@/utils/motion";
import ComposerToolbar from "./index/components/ComposerToolbar";
import EmojiPanel, {
  EMOJI_PANEL_WIDTH,
  type PanelPosition,
} from "./index/components/EmojiPanel";
import OverviewHero from "./index/components/OverviewHero";
import PlusMenu, { PLUS_MENU_WIDTH } from "./index/components/PlusMenu";

/** 依据锚点按钮计算浮层坐标：下方放不下且上方更宽裕时向上弹出 */
function computePanelPosition(
  trigger: HTMLElement,
  { width, minSpace }: { width: number; minSpace: number },
): { placement: "up" | "down"; position: PanelPosition } {
  const rect = trigger.getBoundingClientRect();
  const spaceBelow = window.innerHeight - rect.bottom;
  const up = spaceBelow < minSpace && rect.top > spaceBelow;
  const left = Math.max(
    12,
    Math.min(rect.left, window.innerWidth - width - 12),
  );
  return {
    placement: up ? "up" : "down",
    position: up
      ? { left, bottom: window.innerHeight - rect.top + 8 }
      : { left, top: rect.bottom + 8 },
  };
}

export default function OverviewPage() {
  const navigate = useNavigate();
  const [text, setText] = useState("");
  /** 输入框里已选中的创作（可同时选剧情 + 角色 + 技能） */
  const [picked, setPicked] = useState<SceneItem[]>([]);
  const [plusOpen, setPlusOpen] = useState(false);
  const [plusPos, setPlusPos] = useState<PanelPosition | null>(null);
  const [plusPlacement, setPlusPlacement] = useState<"up" | "down">("down");
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [panelPos, setPanelPos] = useState<PanelPosition | null>(null);
  const [panelPlacement, setPanelPlacement] = useState<"up" | "down">("down");
  const [attachmentName, setAttachmentName] = useState("");
  const [focused, setFocused] = useState(false);
  const [clearSignal, setClearSignal] = useState(0);
  const [focusSignal, setFocusSignal] = useState(0);
  const [insertSignal, setInsertSignal] = useState({ n: 0, text: "" });
  const [homeAssistantId, setHomeAssistantId] = useState<number | null>(null);
  const [sending, setSending] = useState(false);

  const plusTriggerRef = useRef<HTMLButtonElement>(null);
  const plusPanelRef = useRef<HTMLDivElement>(null);
  const emojiTriggerRef = useRef<HTMLButtonElement>(null);
  const emojiPanelRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const homeRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const glowRef = useRef<HTMLDivElement>(null);

  /** 可供选择的创作列表 */
  const sceneItems = useScenesStore((state) => state.items);

  const { listening, toggle: toggleVoiceInput } = useSpeechInput(
    (transcript) => {
      setInsertSignal((current) => ({
        n: current.n + 1,
        text: transcript,
      }));
      setFocusSignal((current) => current + 1);
    },
  );

  useEffect(() => {
    let active = true;
    void getHomeAssistant()
      .then((response) => {
        if (!active || response.status !== 200 || !response.data?.id) return;
        setHomeAssistantId(Number(response.data.id));
      })
      .catch(() => {
        // 未配置首页助手时在发送阶段给出明确提示。
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const root = homeRef.current;
    if (!root || shouldReduceMotion()) return;

    const glow = glowRef.current;
    const mark = root.querySelector("[data-home-mark]");
    const hello = root.querySelector("[data-home-hello]");
    const sub = root.querySelector("[data-home-sub]");
    const composer = root.querySelector("[data-home-composer]");
    const targets = [glow, mark, hello, sub, composer].filter(
      Boolean,
    ) as HTMLElement[];
    targets.forEach((element) => (element.style.opacity = "0"));

    const timeline = createTimeline({ defaults: { ease: "out(3)" } });
    if (glow) {
      timeline.add(glow, {
        opacity: [0, 1],
        scale: [0.92, 1],
        duration: 1400,
        ease: "out(4)",
      });
    }
    if (mark) {
      timeline.add(
        mark,
        {
          opacity: [0, 1],
          scale: [0.6, 1],
          rotate: [-14, 0],
          duration: 720,
          ease: "out(4)",
        },
        "-=1100",
      );
    }
    if (hello) {
      timeline.add(
        hello,
        { opacity: [0, 1], translateY: [14, 0], duration: 620 },
        "-=420",
      );
    }
    if (sub) {
      timeline.add(
        sub,
        { opacity: [0, 1], translateY: [10, 0], duration: 560 },
        "-=420",
      );
    }
    if (composer) {
      timeline.add(
        composer,
        {
          opacity: [0, 1],
          translateY: [22, 0],
          scale: [0.98, 1],
          duration: 780,
          ease: "out(4)",
        },
        "-=380",
      );
    }

    return () => {
      timeline.pause();
    };
  }, []);

  useEffect(() => {
    const stage = stageRef.current;
    const glow = glowRef.current;
    if (!stage || shouldReduceMotion()) return;

    let breath: ReturnType<typeof animate> | null = null;
    if (!focused) {
      breath = animate(stage, {
        scale: [1, 1.004, 1],
        duration: 4400,
        loop: true,
        ease: "inOutSine",
      });
    }

    if (focused) {
      animate(stage, {
        scale: 1.012,
        translateY: -3,
        duration: 500,
        ease: "out(3)",
      });
      if (glow) {
        animate(glow, {
          opacity: [0.55, 1],
          scale: [1, 1.06],
          duration: 600,
          ease: "out(3)",
        });
      }
    } else {
      animate(stage, {
        scale: 1,
        translateY: 0,
        duration: 450,
        ease: "out(3)",
      });
      if (glow) {
        animate(glow, {
          opacity: [1, 0.55],
          scale: [1.06, 1],
          duration: 500,
          ease: "out(3)",
        });
      }
    }

    return () => {
      breath?.pause();
    };
  }, [focused]);

  const openPlusMenu = useCallback(() => {
    const trigger = plusTriggerRef.current;
    if (!trigger) return;
    const { placement, position } = computePanelPosition(trigger, {
      width: PLUS_MENU_WIDTH,
      minSpace: 150,
    });
    setPlusPlacement(placement);
    setPlusPos(position);
    setPlusOpen(true);
  }, []);

  const handleTogglePlus = useCallback(() => {
    if (plusOpen) {
      setPlusOpen(false);
      return;
    }
    // 两个浮层互斥，避免同时叠在一起
    setEmojiOpen(false);
    openPlusMenu();
  }, [plusOpen, openPlusMenu]);

  const openEmojiPanel = useCallback(() => {
    const trigger = emojiTriggerRef.current;
    if (!trigger) return;
    const { placement, position } = computePanelPosition(trigger, {
      width: EMOJI_PANEL_WIDTH,
      minSpace: 300,
    });
    setPanelPlacement(placement);
    setPanelPos(position);
    setEmojiOpen(true);
  }, []);

  const handleToggleEmoji = useCallback(() => {
    if (emojiOpen) {
      setEmojiOpen(false);
      return;
    }
    setPlusOpen(false);
    openEmojiPanel();
  }, [emojiOpen, openEmojiPanel]);

  /* ── 选择创作：选中后以标签的形式显示在输入框中 ── */
  const handlePickScene = useCallback((item: SceneItem) => {
    setPicked((current) =>
      current.some((i) => i.id === item.id)
        ? current.filter((i) => i.id !== item.id)
        : [...current, item],
    );
    // 选完直接聚焦输入框，方便马上开始对话
    setFocusSignal((current) => current + 1);
  }, []);

  const removePicked = useCallback((id: number) => {
    setPicked((current) => current.filter((i) => i.id !== id));
  }, []);

  /* ── 浮层跟随容器变化重定位 ── */
  useEffect(() => {
    if (!plusOpen) return;
    const reposition = () => openPlusMenu();
    window.addEventListener("resize", reposition);
    window.addEventListener("scroll", reposition, true);
    return () => {
      window.removeEventListener("resize", reposition);
      window.removeEventListener("scroll", reposition, true);
    };
  }, [plusOpen, openPlusMenu]);

  useEffect(() => {
    if (!emojiOpen) return;
    const reposition = () => openEmojiPanel();
    window.addEventListener("resize", reposition);
    window.addEventListener("scroll", reposition, true);
    return () => {
      window.removeEventListener("resize", reposition);
      window.removeEventListener("scroll", reposition, true);
    };
  }, [emojiOpen, openEmojiPanel]);

  useEffect(() => {
    if (!plusOpen && !emojiOpen) return;
    const onMouseDown = (event: MouseEvent) => {
      const target = event.target as Node;
      const inside =
        plusTriggerRef.current?.contains(target) ||
        plusPanelRef.current?.contains(target) ||
        emojiTriggerRef.current?.contains(target) ||
        emojiPanelRef.current?.contains(target);
      if (!inside) {
        setPlusOpen(false);
        setEmojiOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setPlusOpen(false);
        setEmojiOpen(false);
      }
    };
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [plusOpen, emojiOpen]);

  useEffect(() => {
    if (!plusOpen || shouldReduceMotion()) return;
    const panel = plusPanelRef.current;
    if (!panel) return;
    animate(panel, {
      opacity: [0, 1],
      translateY: plusPlacement === "up" ? [8, 0] : [-8, 0],
      scale: [0.96, 1],
      duration: 280,
      ease: "out(3)",
    });
  }, [plusOpen, plusPlacement]);

  useEffect(() => {
    if (!emojiOpen || shouldReduceMotion()) return;
    const panel = emojiPanelRef.current;
    if (!panel) return;
    animate(panel, {
      opacity: [0, 1],
      translateY: panelPlacement === "up" ? [8, 0] : [-8, 0],
      scale: [0.96, 1],
      duration: 280,
      ease: "out(3)",
    });
  }, [emojiOpen, panelPlacement]);

  const insertToolbarText = (value: string) => {
    setInsertSignal((current) => ({
      n: current.n + 1,
      text: value,
    }));
    setFocusSignal((current) => current + 1);
  };

  const handlePickEmoji = (emoji: string) => {
    insertToolbarText(emoji);
    setEmojiOpen(false);
  };

  const clearInput = () => {
    setText("");
    setAttachmentName("");
    setClearSignal((current) => current + 1);
    setFocusSignal((current) => current + 1);
  };

  const handleAttachment = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setAttachmentName(file.name);
  };

  const handleSend = async () => {
    const content = text.trim();
    if (!content || sending) return;

    setSending(true);
    try {
      let assistantId = homeAssistantId;
      if (!assistantId) {
        const assistantResponse = await getHomeAssistant();
        if (assistantResponse.status !== 200 || !assistantResponse.data?.id) {
          throw new Error("尚未配置首页助手");
        }
        assistantId = Number(assistantResponse.data.id);
        setHomeAssistantId(assistantId);
      }

      const started = await startConversation(assistantId);
      if (started.status !== 200 || !started.data?.uuid) {
        throw new Error(started.info || "创建首页会话失败");
      }

      const bindings = picked.map((item) => ({
        type:
          item.category === 2
            ? ("story" as const)
            : item.category === 3
              ? ("skill" as const)
              : ("agent" as const),
        id: item.id,
        name: item.name,
        description: item.description,
      }));
      stashHomeEntry(started.data.uuid, {
        message: content,
        bindings,
      });
      navigate(
        `/dialogue?uuid=${encodeURIComponent(started.data.uuid)}&autosend=1`,
      );
    } catch (error) {
      message.error(error instanceof Error ? error.message : "发送失败");
    } finally {
      setSending(false);
    }
  };

  const handleToolbarPrimaryAction = () => {
    if (listening) {
      toggleVoiceInput();
      return;
    }
    handleSend();
  };

  return (
    <AppPageShell title="对话工作台" header={false}>
      <div className="mx-auto flex min-h-full w-[min(100%,1440px)] flex-col p-[clamp(18px,2.4vw,32px)]">
        <OverviewHero
          homeRef={homeRef}
          glowRef={glowRef}
          stageRef={stageRef}
          clearSignal={clearSignal}
          focusSignal={focusSignal}
          insertSignal={insertSignal}
          onTextChange={setText}
          onSend={handleSend}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          tools={
            <ComposerToolbar
              plusTriggerRef={plusTriggerRef}
              emojiTriggerRef={emojiTriggerRef}
              fileInputRef={fileInputRef}
              plusOpen={plusOpen}
              emojiOpen={emojiOpen}
              listening={listening}
              textLength={text.length}
              canClear={Boolean(text.trim())}
              canSend={Boolean(text.trim())}
              attachmentName={attachmentName}
              picked={picked}
              onTogglePlus={handleTogglePlus}
              onToggleEmoji={handleToggleEmoji}
              onToggleVoice={toggleVoiceInput}
              onClear={clearInput}
              onAttachment={handleAttachment}
              onRemoveAttachment={() => setAttachmentName("")}
              onRemovePicked={removePicked}
              onPrimaryAction={handleToolbarPrimaryAction}
            />
          }
        />
      </div>

      <PlusMenu
        open={plusOpen}
        position={plusPos}
        panelRef={plusPanelRef}
        items={sceneItems}
        selectedIds={picked.map((i) => i.id)}
        onPick={handlePickScene}
      />

      <EmojiPanel
        open={emojiOpen}
        position={panelPos}
        panelRef={emojiPanelRef}
        onPick={handlePickEmoji}
      />
    </AppPageShell>
  );
}
