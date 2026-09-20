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
  participants?: Array<{ id: number; name: string }>;
}) {
  return (
    <div className="space-y-8">
      <BasicInfo form={form} patch={patch} example={example} />
      <CategoryField form={form} patch={patch} example={example} />

      <section>
        <SectionTitle>参与角色</SectionTitle>
        <div className="mt-3 flex flex-wrap gap-2">
          {participants.map((participant) => {
            const selected = form.participantAgentIds.includes(participant.id);
            return (
              <button
                key={participant.id}
                type="button"
                onClick={() =>
                  patch({
                    participantAgentIds: selected
                      ? form.participantAgentIds.filter(
                          (id) => id !== participant.id,
                        )
                      : [...form.participantAgentIds, participant.id],
                  })
                }
                className={`rounded-full border px-3 py-1.5 text-[12px] transition-colors ${
                  selected
                    ? "border-(--color-accent)/40 bg-(--color-accent)/10 text-(--color-accent-text)"
                    : "border-(--color-border) text-(--color-text-secondary) hover:border-(--color-accent)/30"
                }`}
              >
                {participant.name}
              </button>
            );
          })}
        </div>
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
