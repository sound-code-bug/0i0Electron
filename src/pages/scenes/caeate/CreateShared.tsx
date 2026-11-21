import { useState } from "react";
import type { KeyboardEvent, ReactNode } from "react";
import { Info, Lightbulb } from "lucide-react";
import { ImageUpload } from "@/components/ui/image-upload";

/* ─────────────────────────────────────────────
   共享类型 & 常量
   ───────────────────────────────────────────── */

export type CreateType = "role" | "plot";

/** 创建 / 编辑表单的全部字段（技能走「扩展中心 → 新建扩展」独立页面） */
export interface CreateForm {
  name: string;
  categoryName: string;
  description: string;
  /** 角色性别：male / female / other */
  gender: string;
  avatar: string;
  cover: string;
  identity: string;
  personality: string;
  /** 角色立场：我看重什么 / 我看不惯什么 / 我不会让步的 */
  stance: string;
  storySetting: string;
  userSetting: string;
  narration: string;
  openingLinesText: string;
  participantAgentIds: number[];
  prompt: string;
}

export const INITIAL_FORM: CreateForm = {
  name: "",
  categoryName: "",
  description: "",
  gender: "",
  avatar: "",
  cover: "",
  identity: "",
  personality: "",
  stance: "",
  storySetting: "",
  userSetting: "",
  narration: "",
  openingLinesText: "",
  participantAgentIds: [],
  prompt: "",
};

export const LIMITS = {
  name: 30,
  categoryName: 50,
  description: 100,
  identity: 500,
  personality: 500,
  stance: 1000,
  storySetting: 500,
  userSetting: 500,
  narration: 10000,
  openingLines: 500,
  prompt: 2000,
};

/** 三个创建组件共用的 props */
export interface CreateFieldsProps {
  form: CreateForm;
  patch: (patch: Partial<CreateForm>) => void;
  /** 仅用于输入框占位文案 */
  example?: Partial<CreateForm>;
}

/* ─────────────────────────────────────────────
   基础组件
   ───────────────────────────────────────────── */

export function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <h2 className="flex items-center gap-2 text-[13.5px] font-semibold tracking-tight text-(--color-text-primary)">
      <span className="h-3 w-[2px] rounded-full bg-(--color-accent)/70" />
      {children}
    </h2>
  );
}

export function Label({
  children,
  required,
}: {
  children: ReactNode;
  required?: boolean;
}) {
  return (
    <label className="mb-1.5 block text-[12px] font-medium text-(--color-text-secondary)">
      {children}
      {required && <span className="ml-1 text-red-500 dark:text-red-400">*</span>}
    </label>
  );
}

export function Hint({ children }: { children: ReactNode }) {
  return (
    <p className="mt-1.5 flex items-start gap-1.5 text-[10.5px] leading-relaxed text-(--color-text-secondary)">
      <Info className="mt-[1px] size-3 shrink-0 opacity-60" />
      <span>{children}</span>
    </p>
  );
}

export function Input({
  value,
  onChange,
  placeholder,
  max,
  textarea,
  rows = 1,
  mono,
  onEnter,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  max?: number;
  textarea?: boolean;
  rows?: number;
  mono?: boolean;
  onEnter?: () => void;
}) {
  const [focused, setFocused] = useState(false);
  const near = max != null && value.length > max * 0.9;
  const over = max != null && value.length >= max;

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey && onEnter) {
      e.preventDefault();
      onEnter();
    }
  };

  return (
    <div className="relative">
      <div
        className={`relative rounded-xl border bg-(--color-bg-primary) transition-all duration-200 ${focused
            ? "border-(--color-accent)/60 shadow-[0_0_0_3px_color-mix(in_srgb,var(--color-accent)_12%,transparent)]"
            : "border-(--color-border)"
          }`}
      >
        {textarea ? (
          <textarea
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            rows={rows}
            maxLength={max}
            className={`w-full resize-none bg-transparent px-3.5 py-3 text-[13px] leading-relaxed outline-none placeholder:text-(--color-text-secondary)/70 ${mono ? "font-mono text-[12px]" : ""
              }`}
          />
        ) : (
          <input
            type="text"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            maxLength={max}
            className="w-full bg-transparent px-3.5 py-3 text-[13px] outline-none placeholder:text-(--color-text-secondary)/70"
          />
        )}

        {max != null && (
          <span
            className={`pointer-events-none absolute bottom-2.5 right-3 text-[10px] tabular-nums transition-colors ${over
                ? "text-red-500 dark:text-red-400"
                : near
                  ? "text-amber-600 dark:text-amber-400 animate-[shake_0.4s_ease]"
                  : "text-(--color-text-secondary)/50"
              }`}
          >
            {value.length}/{max}
          </span>
        )}
      </div>

      <div
        className={`pointer-events-none absolute bottom-0 left-3 right-3 h-px origin-center transition-transform duration-300 ${focused
            ? "scale-x-100 bg-(--color-accent)/40"
            : "scale-x-0 bg-transparent"
          }`}
      />
    </div>
  );
}

/* ─────────────────────────────────────────────
   公共区块（三种创建方式共用）
   ───────────────────────────────────────────── */

export function BasicInfo({
  form,
  patch,
  example,
  showAvatar = false,
  showCover = true,
  showGender = false,
  showCategory = false,
}: CreateFieldsProps & {
  showAvatar?: boolean;
  showCover?: boolean;
  showGender?: boolean;
  showCategory?: boolean;
}) {
  return (
    <section>
      <SectionTitle>基础信息</SectionTitle>
      <div className="mt-4 space-y-5">
        {/* 封面 + 名称 / 分类 */}
        <div className="flex items-start gap-4">
          {showAvatar && (
            <ImageUpload
              value={form.avatar}
              onChange={(path) => patch({ avatar: path })}
              label="头像"
              shape="circle"
            />
          )}

          {showCover && (
            <ImageUpload
              value={form.cover}
              onChange={(path) => patch({ cover: path })}
              label="封面"
            />
          )}

          <div
            className={`grid min-w-0 flex-1 gap-4 ${showCategory ? "sm:grid-cols-2" : ""
              }`}
          >
            <div>
              <Label required>名称</Label>
              <Input
                value={form.name}
                onChange={(v) => patch({ name: v })}
                placeholder={example?.name ?? "给这个创作起个名字"}
                max={LIMITS.name}
              />
            </div>

            {showCategory && (
              <div>
                <Label>分类</Label>
                <Input
                  value={form.categoryName}
                  onChange={(value) => patch({ categoryName: value })}
                  placeholder={example?.categoryName ?? "例如：赛博女友"}
                  max={LIMITS.categoryName}
                />
                <Hint>只能填一个分类，会显示在卡片上。</Hint>
              </div>
            )}
          </div>
        </div>

        <div>
          <Label>描述</Label>
          <Input
            value={form.description}
            onChange={(v) => patch({ description: v })}
            placeholder={example?.description ?? "一句话描述"}
            max={LIMITS.description}
            textarea
            rows={2}
          />
        </div>

        {showGender && (
          <div>
            <Label>性别</Label>
            <div className="mt-2 flex flex-wrap gap-2">
              {[
                { value: "male", label: "男" },
                { value: "female", label: "女" },
                { value: "other", label: "其他" },
              ].map((option) => {
                const active = form.gender === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => patch({ gender: active ? "" : option.value })}
                    className={`h-9 cursor-pointer rounded-full border px-4 text-[12px] transition-colors ${active
                        ? "border-(--color-accent)/40 bg-(--color-accent)/10 text-(--color-accent-text)"
                        : "border-(--color-border) text-(--color-text-secondary) hover:text-(--color-text-primary)"
                      }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
            <Hint>仅用于详情展示，可留空</Hint>
          </div>
        )}
      </div>
    </section>
  );
}

export function PromptField({
  value,
  onChange,
  placeholder,
  optional,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  optional?: boolean;
}) {
  return (
    <section>
      <div className="flex items-baseline justify-between">
        <SectionTitle>系统提示词</SectionTitle>
        {optional && (
          <span className="text-[10.5px] text-(--color-text-secondary)">
            可选
          </span>
        )}
      </div>
      <div className="mt-4">
        <Input
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          max={LIMITS.prompt}
          textarea
          rows={5}
          mono
        />
      </div>
    </section>
  );
}

export function CategoryField({ form, patch, example }: CreateFieldsProps) {
  return (
    <section>
      <Label>分类</Label>
      <div className="mt-2">
        <Input
          value={form.categoryName}
          onChange={(value) => patch({ categoryName: value })}
          placeholder={example?.categoryName ?? "只能填写一个分类，例如：赛博女友"}
          max={LIMITS.categoryName}
        />
      </div>
      <Hint>每个角色或剧情只能配置一个分类。</Hint>
    </section>
  );
}

export function NarrationFields({ form, patch, example }: CreateFieldsProps) {
  return (
    <section>
      <SectionTitle>开场内容</SectionTitle>
      <div className="mt-4 grid gap-5 sm:grid-cols-2">
        <div>
          <Label>旁白</Label>
          <Input
            value={form.narration}
            onChange={(value) => patch({ narration: value })}
            placeholder="交代场景、气氛或初始状态"
            max={LIMITS.narration}
            textarea
            rows={3}
          />
        </div>
        <div>
          <Label>开场白</Label>
          <Input
            value={form.openingLinesText}
            onChange={(value) => patch({ openingLinesText: value })}
            placeholder={example?.openingLinesText ?? "每行一句，创建对话时随机抽一句发送"}
            max={LIMITS.openingLines}
            textarea
            rows={3}
          />
          <Hint>
            每次新建对话会从这些开场白里随机选一句发出；旁白固定作为开场，
            开场白跟在旁白之后。留空则只发旁白。
          </Hint>
        </div>
      </div>
    </section>
  );
}

export function CreateTip({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-start gap-2.5 rounded-xl border border-(--color-border) bg-(--color-bg-secondary)/50 p-3.5">
      <Lightbulb className="mt-0.5 size-4 shrink-0 text-(--color-accent)" />
      <div className="text-[11.5px] leading-relaxed text-(--color-text-secondary)">
        <p className="font-medium text-(--color-text-primary)">
          写得更具体，效果更好
        </p>
        <p className="mt-0.5">{children}</p>
      </div>
    </div>
  );
}

