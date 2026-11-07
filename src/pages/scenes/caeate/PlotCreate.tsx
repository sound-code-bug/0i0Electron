import { Check } from "lucide-react";
import { attachUrl } from "@/utils/attach";
import {
  BasicInfo,
  CategoryField,
  CreateTip,
  Hint,
  Input,
  Label,
  LIMITS,
  NarrationFields,
  PromptField,
  SectionTitle,
} from "./CreateShared";
import type { CreateFieldsProps } from "./CreateShared";

/* ─────────────────────────────────────────────
   剧情创建
   ───────────────────────────────────────────── */

export function PlotCreate({
  form,
  patch,
  example,
  participants = [],
}: CreateFieldsProps & {
  participants?: Array<{ id: number; name: string; avatar?: string }>;
}) {
  return (
    <div className="space-y-8">
      <BasicInfo form={form} patch={patch} example={example} />
      <CategoryField form={form} patch={patch} example={example} />

      <section>
        <div className="flex items-baseline justify-between gap-3">
          <SectionTitle>参与角色</SectionTitle>
          <span className="text-[10.5px] text-(--color-text-secondary)">
            可多选 · 仅自己创建的角色
          </span>
        </div>
        {participants.length === 0 ? (
          <p className="mt-3 rounded-xl border border-dashed border-(--color-border) px-3.5 py-3 text-[11.5px] leading-relaxed text-(--color-text-secondary)">
            还没有创建角色。先到「我的创作 → 角色」创建一个，再回来加入剧情。
          </p>
        ) : (
          <div className="mt-3 flex flex-wrap gap-2">
            {participants.map((participant) => {
              const selected = form.participantAgentIds.includes(participant.id);
              return (
                <button
                  key={participant.id}
                  type="button"
                  title={participant.name}
                  onClick={() =>
                    patch({
                      participantAgentIds: selected
                        ? form.participantAgentIds.filter(
                            (id) => id !== participant.id,
                          )
                        : [...form.participantAgentIds, participant.id],
                    })
                  }
                  className={`flex w-[78px] flex-col items-center gap-1.5 rounded-xl border p-2.5 transition-colors ${
                    selected
                      ? "border-(--color-accent)/50 bg-(--color-accent)/10"
                      : "border-(--color-border) hover:border-(--color-accent)/30 hover:bg-(--color-surface-muted)/40"
                  }`}
                >
                  <span className="relative">
                    {participant.avatar ? (
                      <img
                        src={attachUrl(participant.avatar)}
                        alt=""
                        className="size-10 rounded-full object-cover"
                      />
                    ) : (
                      <span
                        className={`flex size-10 items-center justify-center rounded-full text-[13px] ${
                          selected
                            ? "bg-(--color-accent)/15 text-(--color-accent-text)"
                            : "bg-(--color-surface-muted) text-(--color-text-secondary)"
                        }`}
                      >
                        {participant.name.slice(0, 1)}
                      </span>
                    )}
                    {selected && (
                      <span className="absolute -right-1 -top-1 flex size-4 items-center justify-center rounded-full bg-(--color-accent) text-(--color-accent-fg)">
                        <Check className="size-2.5" />
                      </span>
                    )}
                  </span>
                  <span
                    className={`w-full truncate text-center text-[11px] ${
                      selected
                        ? "font-medium text-(--color-accent-text)"
                        : "text-(--color-text-secondary)"
                    }`}
                  >
                    {participant.name}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      <section>
        <SectionTitle>剧情设定</SectionTitle>
        <div className="mt-4 space-y-5">
          <div>
            <Label>世界观</Label>
            <Input
              value={form.storySetting}
              onChange={(v) => patch({ storySetting: v })}
              placeholder="例如：1937 年的上海法租界，暗流涌动"
              max={LIMITS.storySetting}
              textarea
              rows={3}
            />
            <Hint>描述时代背景、地点、氛围</Hint>
          </div>

          <div>
            <Label>用户身份</Label>
            <Input
              value={form.userSetting}
              onChange={(v) => patch({ userSetting: v })}
              placeholder="例如：潜伏在租界的年轻情报员，代号「白鸽」"
              max={LIMITS.userSetting}
              textarea
              rows={3}
            />
            <Hint>描述用户在故事中扮演谁</Hint>
          </div>
        </div>
      </section>

      <NarrationFields form={form} patch={patch} example={example} />

      <PromptField
        value={form.prompt}
        onChange={(v) => patch({ prompt: v })}
        placeholder="完整的 system prompt，留空则自动根据上方设定生成"
        optional
      />

      <CreateTip>
        比如「说话简短有力」比「话少」更好；「凌晨两点还开着的食堂」比「一家食堂」更有画面感。
      </CreateTip>
    </div>
  );
}
