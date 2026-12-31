import { Sparkles } from "lucide-react";

export default function HomeIntro() {
  return (
    <div className="flex flex-col w-full">
      {/* <div
        className="mb-5 flex size-12 items-center justify-center rounded-[16px] bg-[color-mix(in_srgb,var(--color-accent)_14%,transparent)] text-(--color-accent) ring-1 ring-[color-mix(in_srgb,var(--color-accent)_22%,transparent)] shadow-[0_6px_18px_-10px_color-mix(in_srgb,var(--color-accent)_45%,transparent)] [&_svg]:size-5"
        data-home-mark
        aria-hidden
      >
        <Sparkles />
      </div> */}
      <h2
        className="m-0 text-left text-[28px] font-medium leading-[1.3] tracking-[-0.02em] text-(--color-text-primary) max-[640px]:text-2xl"
        data-home-hello
      >
        今天想做什么？
      </h2>
      <p
        className="m-0 mb-7 mt-2.5 text-left text-sm leading-relaxed text-(--color-text-secondary)"
        data-home-sub
      >
        选择角色、剧情或工具，然后说出你的想法。
      </p>
    </div>
  );
}
