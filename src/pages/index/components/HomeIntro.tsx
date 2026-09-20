import { Sparkles } from "lucide-react";

export default function HomeIntro() {
  return (
    <div className="flex flex-col w-full">
      <div
        className="mb-5 flex size-11 items-center justify-center rounded-[14px] bg-(--color-accent)/12 text-(--color-accent) [&_svg]:size-5"
        data-home-mark
        aria-hidden
      >
        <Sparkles />
      </div>
      <h2
        className="m-0 text-left text-[28px] font-light leading-[1.3] tracking-[0.01em] text-(--color-text-primary)"
        data-home-hello
      >
        今天想做什么？
      </h2>
      <p
        className="m-0 mb-8 mt-2.5 text-left text-[13px] tracking-[0.02em] text-(--color-text-secondary)"
        data-home-sub
      >
        选择角色、剧情或工具，然后说出你的想法。
      </p>
    </div>
  );
}
