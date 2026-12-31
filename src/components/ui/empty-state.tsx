import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { LogIn, type LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import emptyIllustration from "@/assets/images/empty-illustration.webp";
import loginDeskLampLight from "@/assets/images/login-desk-lamp-light.jpg";
import loginDeskLampDark from "@/assets/images/login-desk-lamp-dark.jpg";

export interface EmptyStateAction {
  label: string;
  icon?: LucideIcon;
  onClick: () => void;
  primary?: boolean;
}

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description?: ReactNode;
  actions?: EmptyStateAction[];
  /** compact 用于侧栏、列表内的小空状态；默认整页/整卡 */
  compact?: boolean;
  /** 整页版是否显示插画（默认显示）；compact 始终只用图标 */
  showIllustration?: boolean;
  /** 未登录状态使用随主题切换的台灯插画 */
  loginIllustration?: boolean;
  className?: string;
}

/**
 * 未登录台灯插画：随明暗主题切换。原图底色与页面背景接近
 * （明版近白、暗版近页面底色），四边用较宽的渐隐遮罩融进背景，
 * 不套卡片、不加边框，避免出现一块矩形接缝；主体在图面中央，
 * 渐隐区只落在留白和桌面线两端，插画完整不裁切。
 */
function LoginLampIllustration({ compact = false }: { compact?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative block aspect-[16/9]",
        compact ? "w-[min(260px,100%)]" : "w-[min(360px,100%)]",
      )}
      style={{
        maskImage:
          "linear-gradient(to right, transparent, #000 18%, #000 82%, transparent), linear-gradient(to bottom, transparent, #000 16%, #000 84%, transparent)",
        WebkitMaskImage:
          "linear-gradient(to right, transparent, #000 18%, #000 82%, transparent), linear-gradient(to bottom, transparent, #000 16%, #000 84%, transparent)",
        maskComposite: "intersect",
        WebkitMaskComposite: "source-in",
      }}
    >
      <img
        src={loginDeskLampLight}
        alt=""
        aria-hidden="true"
        draggable={false}
        width={1280}
        height={720}
        className="absolute inset-0 block h-full w-full select-none object-contain dark:hidden"
      />
      <img
        src={loginDeskLampDark}
        alt=""
        aria-hidden="true"
        draggable={false}
        width={1280}
        height={720}
        className="absolute inset-0 hidden h-full w-full select-none object-contain dark:block"
      />
    </span>
  );
}

/**
 * 全站统一空状态：整页版插画（右下角带页面图标徽标）/ compact 图标
 * + 标题 + 说明 + 行动按钮。颜色走主题变量，强调色为品牌绿 #24c67e；
 * 插画为浅色图，垫一层浅色圆角底，暗色模式下也不会刺眼。
 */
export function EmptyState({
  icon: Icon,
  title,
  description,
  actions,
  compact = false,
  showIllustration = true,
  loginIllustration = false,
  className,
}: EmptyStateProps) {
  const withIllustration = !compact && showIllustration;
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center text-center",
        compact ? "px-4 py-10" : "px-6 py-12",
        className,
      )}
    >
      {withIllustration && loginIllustration ? (
        <LoginLampIllustration />
      ) : withIllustration ? (
        <span className="relative block w-[min(300px,72vw)] overflow-hidden rounded-3xl border border-(--color-accent)/20 bg-[#f7fcf9] shadow-[0_10px_32px_-16px_rgba(21,128,61,0.35)]">
          <img
            src={emptyIllustration}
            alt=""
            aria-hidden="true"
            draggable={false}
            className="block h-auto w-full select-none"
          />
          <span className="absolute right-3 bottom-3 grid size-9 place-items-center rounded-xl bg-(--color-bg-secondary)/90 text-(--color-accent-text) shadow-sm ring-1 ring-(--color-accent)/20 backdrop-blur-sm">
            <Icon className="size-4.5" strokeWidth={1.7} />
          </span>
        </span>
      ) : (
        <span
          className={cn(
            "relative grid place-items-center rounded-2xl bg-(--color-accent)/10 text-(--color-accent-text)",
            compact ? "size-11 rounded-xl" : "size-14",
          )}
        >
          <span
            aria-hidden="true"
            className={cn(
              "absolute rounded-[inherit] border border-dashed border-(--color-accent)/30",
              compact ? "-inset-1.5" : "-inset-2",
            )}
          />
          <Icon className={compact ? "size-5" : "size-6"} strokeWidth={1.7} />
        </span>
      )}
      <p
        className={cn(
          "font-semibold text-(--color-text-primary)",
          compact ? "mt-4 text-[13px]" : "mt-6 text-[15px]",
        )}
      >
        {title}
      </p>
      {description && (
        <p
          className={cn(
            "max-w-[44ch] leading-6 text-(--color-text-secondary)",
            compact ? "mt-1 text-[11.5px] leading-5" : "mt-1.5 text-[12.5px]",
          )}
        >
          {description}
        </p>
      )}
      {actions && actions.length > 0 && (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
          {actions.map((action) => {
            const ActionIcon = action.icon;
            return (
              <button
                key={action.label}
                type="button"
                onClick={action.onClick}
                className={cn(
                  "inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-4 text-[12.5px] transition-colors",
                  action.primary
                    ? "bg-(--color-accent-strong) font-semibold text-(--color-accent-fg) hover:bg-(--color-accent-hover)"
                    : "border border-(--color-border) bg-(--color-bg-secondary) font-medium text-(--color-text-primary) hover:border-(--color-accent)/40 hover:text-(--color-accent-text)",
                )}
              >
                {ActionIcon && <ActionIcon className="size-3.5" />}
                {action.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

interface LoginRequiredStateProps {
  /** compact 用于侧栏、弹窗等小区域：只缩小尺寸，插画与文案不变 */
  compact?: boolean;
  className?: string;
}

/**
 * 未登录状态（全站锁死一致）：台灯插画（明暗）+ 固定文案 +
 * 「登录 / 注册」按钮。克制版：不套卡片、不铺光晕点阵，
 * 内容就是居中一列（最宽 420px），插画边缘渐隐融进页面背景，
 * 区域其余部分保持页面原背景，不整页变色、不抢页面框架。
 * 放在页面对应内容区里，页面标题 / 框架 / 公开数据区保留在它外面；
 * 自身不强制最小高度，宽度随内容区自适应。
 * 调用方不得自定义 icon / title / description，
 * 避免各页面未登录观感不一致，也不拿 0 数据冒充空列表。
 */
export function LoginRequiredState({
  compact = false,
  className,
}: LoginRequiredStateProps) {
  const navigate = useNavigate();
  return (
    <div
      className={cn(
        "flex w-full items-center justify-center text-center",
        compact ? "px-4 py-6" : "px-6 py-10",
        className,
      )}
    >
      <div className="flex w-full max-w-[420px] flex-col items-center">
        <LoginLampIllustration compact={compact} />

        {/* 插画下部是留白，标题上提一点，视觉间距才不散 */}
        <p
          className={cn(
            "font-semibold text-(--color-text-primary)",
            compact ? "-mt-4 text-[16px]" : "-mt-5 text-[18px] leading-7",
          )}
        >
          登录后继续
        </p>
        <p
          className={cn(
            "max-w-[36ch] text-(--color-text-secondary)",
            compact
              ? "mt-1.5 text-[12px] leading-5"
              : "mt-2 text-[13px] leading-6",
          )}
        >
          登录后同步你的账号数据，在这里继续。
          {!compact && "角色、会话和创作都会回到你手边。"}
        </p>

        <button
          type="button"
          onClick={() => navigate("/login")}
          className={cn(
            "inline-flex cursor-pointer items-center gap-2 rounded-full bg-(--color-accent-strong) font-semibold text-(--color-accent-fg) shadow-[0_6px_16px_-8px_rgba(21,128,61,0.55)] transition-colors hover:bg-(--color-accent-hover) focus-visible:ring-2 focus-visible:ring-(--color-accent)/60 focus-visible:outline-none",
            compact ? "mt-5 h-9 px-6 text-[13px]" : "mt-6 h-10 px-7 text-[13.5px]",
          )}
        >
          <LogIn className={compact ? "size-4" : "size-[17px]"} />
          登录 / 注册
        </button>
      </div>
    </div>
  );
}
