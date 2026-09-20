import type { ReactNode, RefObject } from "react";
import Editor from "@/components/editor/Editor";
import HomeIntro from "./HomeIntro";

interface OverviewHeroProps {
  homeRef: RefObject<HTMLElement | null>;
  glowRef: RefObject<HTMLDivElement | null>;
  stageRef: RefObject<HTMLDivElement | null>;
  tools: ReactNode;
  clearSignal: number;
  focusSignal: number;
  insertSignal: { n: number; text: string };
  onTextChange: (text: string) => void;
  onSend: () => void;
  onFocus: () => void;
  onBlur: () => void;
}

export default function OverviewHero({
  homeRef,
  glowRef,
  stageRef,
  tools,
  clearSignal,
  focusSignal,
  insertSignal,
  onTextChange,
  onSend,
  onFocus,
  onBlur,
}: OverviewHeroProps) {
  return (
    <section
      ref={homeRef}
      className="relative flex min-h-full flex-1 flex-col items-center justify-center overflow-hidden px-6 max-[640px]:min-h-[calc(100vh-92px)] max-[640px]:px-0 max-[640px]:py-8 "
    >
      <div
        ref={glowRef}
        aria-hidden
        className="pointer-events-none absolute left-1/2 top-1/2 z-0 -ml-[380px] -mt-[230px] h-[460px] w-[760px] bg-[radial-gradient(ellipse_at_center,color-mix(in_srgb,var(--color-accent)_14%,transparent)_0%,transparent_70%)] blur-[80px]"
        style={{ opacity: 0 }}
      />

      <div
        ref={stageRef}
        className="relative z-[1] flex w-full max-w-[680px] flex-col items-center bottom-20"
      >
        <HomeIntro />

        <div
          className="w-full overflow-hidden rounded-2xl border border-(--color-border) bg-(--color-bg-secondary) shadow-[0_1px_2px_rgba(0,0,0,0.03),0_8px_24px_-12px_rgba(0,0,0,0.08)] transition-[border-color,box-shadow] duration-[250ms] focus-within:border-(--color-accent) focus-within:shadow-[0_0_0_3px_color-mix(in_srgb,var(--color-accent)_12%,transparent),0_16px_40px_-16px_color-mix(in_srgb,var(--color-accent)_35%,transparent)]"
          data-home-composer
        >
          <Editor
            placeholder="说点什么，或者开始一段故事…"
            onChange={onTextChange}
            onEnter={onSend}
            onFocus={onFocus}
            onBlur={onBlur}
            tools={tools}
            clearSignal={clearSignal}
            focusSignal={focusSignal}
            insertSignal={insertSignal}
            height="120px"
          />
        </div>
      </div>
    </section>
  );
}
