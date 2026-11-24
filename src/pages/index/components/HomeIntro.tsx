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
        className="m-0 text-left text-[30px] font-light leading-[1.24] tracking-[-0.015em] text-(--color-text-primary)"
        data-home-hello
      >
        今天想做什么？
      </h2>
      <p
        className="m-0 mb-8 mt-3 text-left text-[13px] leading-relaxed tracking-[0.015em] text-(--color-text-secondary)"
        data-home-sub
      >
        选择角色、剧情或工具，然后说出你的想法。
      </p>
    </div>
  );
}
