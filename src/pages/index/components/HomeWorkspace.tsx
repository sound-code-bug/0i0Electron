import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
} from "react";
import { useNavigate } from "react-router-dom";
import { animate, createTimeline } from "animejs";
import {
  createComposerAttachments,
  isImageFile,
  releaseComposerAttachment,
  resolveAttachmentImages,
  uploadComposerAttachment,
  type ComposerAttachment,
} from "@/components/composer/attachments";
import { message } from "@/components/ui/message";
import { AppPageShell } from "@/layout";
import { useSpeechInput } from "@/hooks/useSpeechInput";
import { useModelCapabilities } from "@/pages/dialogue/hooks/useModelCapabilities";
import { getHomeAssistant } from "@/services/api/client-characters";
import { stashPendingHomeEntry } from "@/services/home-entry";
import { selectIsLoggedIn, useAuthStore } from "@/stores/authStore";
import { useScenesStore, type SceneItem } from "@/stores/scenesStore";
import { shouldReduceMotion } from "@/utils/motion";
import ComposerToolbar from "./ComposerToolbar";
import EmojiPanel, {
  EMOJI_PANEL_WIDTH,
  type PanelPosition,
} from "./EmojiPanel";
import OverviewHero from "./OverviewHero";
import PlusMenu, { PLUS_MENU_WIDTH } from "./PlusMenu";

/** 输入框内最多可添加的附件数量 */
const MAX_ATTACHMENTS = 4;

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

export default function HomeWorkspace() {
  const navigate = useNavigate();
  const isLoggedIn = useAuthStore(selectIsLoggedIn);
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<SceneItem[]>([]);
  const [plusOpen, setPlusOpen] = useState(false);
  const [plusPos, setPlusPos] = useState<PanelPosition | null>(null);
  const [plusPlacement, setPlusPlacement] = useState<"up" | "down">("down");
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [panelPos, setPanelPos] = useState<PanelPosition | null>(null);
  const [panelPlacement, setPanelPlacement] = useState<"up" | "down">("down");
  const [attachments, setAttachments] = useState<ComposerAttachment[]>([]);
  const [focused, setFocused] = useState(false);
  const [clearSignal, setClearSignal] = useState(0);
  // 初始 1：进首页就把光标放进输入框，打开即可直接打字（Editor 的 FocusPlugin 只在非 0 时生效）
  const [focusSignal, setFocusSignal] = useState(1);
  const [insertSignal, setInsertSignal] = useState({ n: 0, text: "" });
  const [homeAssistantId, setHomeAssistantId] = useState<number | null>(null);
  const [sending, setSending] = useState(false);

  const plusTriggerRef = useRef<HTMLButtonElement>(null);
  const plusPanelRef = useRef<HTMLDivElement>(null);
  const emojiTriggerRef = useRef<HTMLButtonElement>(null);
  const emojiPanelRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const attachmentsRef = useRef<ComposerAttachment[]>([]);
  const homeRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const glowRef = useRef<HTMLDivElement>(null);
  const sceneItems = useScenesStore((state) => state.items);

  useEffect(() => {
    attachmentsRef.current = attachments;
  }, [attachments]);

  useEffect(
    () => () => {
      attachmentsRef.current.forEach(releaseComposerAttachment);
    },
    [],
  );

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
    // 首页可公开浏览；首页助手是登录后发送才用到的，未登录不发请求。
    if (!isLoggedIn) {
      setHomeAssistantId(null);
      return;
    }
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
  }, [isLoggedIn]);

  // 首页助手模型的图片识别开关：关闭后这里的输入框同样不接受图片
  const homeCapabilities = useModelCapabilities(homeAssistantId || undefined);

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

  const handlePickScene = useCallback((item: SceneItem) => {
    setPicked((current) =>
      current.some((i) => i.id === item.id)
        ? current.filter((i) => i.id !== item.id)
        : [...current, item],
    );
    setFocusSignal((current) => current + 1);
  }, []);

  const removePicked = useCallback((id: number) => {
    setPicked((current) => current.filter((item) => item.id !== id));
  }, []);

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

  const addFiles = useCallback((files: File[]) => {
    if (files.length === 0) return;
    // 未登录先去登录：不先上传、也不弹图片识别/数量之类的错误。
    if (!isLoggedIn) {
      navigate("/login");
      return;
    }
    // 后台关闭「支持图片识别」时，图片不进输入框；文档附件照旧可用。
    let accepted = files;
    if (!homeCapabilities.vision) {
      accepted = files.filter((file) => !isImageFile(file));
      if (accepted.length < files.length) {
        message.warning("当前模型未开启图片识别，无法上传图片");
      }
      if (accepted.length === 0) return;
    }
    const available = MAX_ATTACHMENTS - attachmentsRef.current.length;
    if (available <= 0) {
      message.warning(`最多添加 ${MAX_ATTACHMENTS} 个附件`);
      return;
    }
    const created = createComposerAttachments(accepted.slice(0, available));
    setAttachments((current) => [...current, ...created]);
    // 选中即上传，避免卡片一直停留在上传中。
    created.forEach((item) => {
      if (item.isImage || !item.file) return;
      void uploadComposerAttachment(item).then((uploaded) => {
        setAttachments((current) =>
          current.map((entry) =>
            entry.id === uploaded.id
              ? {
                  ...entry,
                  uploadStatus: uploaded.uploadStatus,
                  serverId: uploaded.serverId,
                  uploadError: uploaded.uploadError,
                }
              : entry,
          ),
        );
      });
    });
  }, [homeCapabilities.vision, isLoggedIn, navigate]);

  // 整窗拖放：文件丢在程序任意位置都能收进来，不再只认输入框那一小块。
  // 输入框自己处理过的 drop 会 preventDefault，这里跳过以免重复添加。
  useEffect(() => {
    if (typeof window === "undefined") return;
    const hasFiles = (event: globalThis.DragEvent) =>
      Array.from(event.dataTransfer?.types ?? []).includes("Files");
    const onDragOver = (event: globalThis.DragEvent) => {
      if (hasFiles(event)) event.preventDefault();
    };
    const onDrop = (event: globalThis.DragEvent) => {
      if (!hasFiles(event)) return;
      if (event.defaultPrevented) return;
      event.preventDefault();
      addFiles(Array.from(event.dataTransfer?.files ?? []));
    };
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("drop", onDrop);
    };
  }, [addFiles]);

  const removeAttachment = useCallback((id: string) => {
    setAttachments((current) => {
      const target = current.find((item) => item.id === id);
      if (target) releaseComposerAttachment(target);
      return current.filter((item) => item.id !== id);
    });
  }, []);

  const clearInput = () => {
    setText("");
    setAttachments((current) => {
      current.forEach(releaseComposerAttachment);
      return [];
    });
    setClearSignal((current) => current + 1);
    setFocusSignal((current) => current + 1);
  };

  const handleAttachment = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    addFiles(files);
  };

  const handleSend = async () => {
    const content = text.trim();
    if ((!content && attachments.length === 0) || sending) return;
    // 未登录发送直接去登录，不查首页助手、不弹附件错误。
    if (!isLoggedIn) {
      navigate("/login");
      return;
    }

    const pending = attachments.filter(
      (item) => !item.isImage && item.uploadStatus === "uploading",
    );
    if (pending.length > 0) {
      message.warning("附件上传中，请稍候");
      return;
    }
    const failed = attachments.filter(
      (item) => !item.isImage && item.uploadStatus === "error",
    );
    if (failed.length > 0) {
      message.warning("有附件上传失败，请移除后重试");
      return;
    }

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
      // 图片压缩成 data URL 后随会话入口一起带走；非图片附件只保留文件名。
      if (attachments.some((item) => item.isImage)) {
        await resolveAttachmentImages(attachments);
      }
      /*
       * 不在首页等创建会话的接口：先带着首页助手 id 跳转，由对话页立即呈现，
       * 会话创建和消息发送都在对话页内完成，点击发送后不再有等待感。
       */
      stashPendingHomeEntry(assistantId, {
        message: content,
        bindings,
        attachments: attachments.map((item) => ({
          name: item.name,
          isImage: item.isImage,
          dataUrl: item.dataUrl,
          serverId: item.serverId,
        })),
      });
      navigate(
        `/dialogue?agent=${encodeURIComponent(String(assistantId))}&autosend=1`,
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
      <div className="mx-auto flex min-h-full w-full max-w-[1120px] flex-col">
        <OverviewHero
          homeRef={homeRef}
          glowRef={glowRef}
          stageRef={stageRef}
          clearSignal={clearSignal}
          focusSignal={focusSignal}
          insertSignal={insertSignal}
          attachments={attachments}
          onRemoveAttachment={removeAttachment}
          onFilesDropped={addFiles}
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
              canClear={Boolean(text.trim()) || attachments.length > 0}
              canSend={Boolean(text.trim()) || attachments.length > 0}
              attachments={attachments}
              picked={picked}
              onTogglePlus={handleTogglePlus}
              onToggleEmoji={handleToggleEmoji}
              onToggleVoice={toggleVoiceInput}
              onClear={clearInput}
              onAttachment={handleAttachment}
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
