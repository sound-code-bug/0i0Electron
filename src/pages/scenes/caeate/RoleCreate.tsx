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
   角色创建
   ───────────────────────────────────────────── */

export function RoleCreate({ form, patch, example }: CreateFieldsProps) {
  return (
    <div className="space-y-8">
      <BasicInfo form={form} patch={patch} example={example} showAvatar />
      <CategoryField form={form} patch={patch} example={example} />

      <section>
        <SectionTitle>角色设定</SectionTitle>
        <div className="mt-4 space-y-5">
          <div>
            <Label>身份</Label>
            <Input
              value={form.identity}
              onChange={(v) => patch({ identity: v })}
              placeholder="例如：都市深夜食堂的老板，见过形形色色的客人"
              max={LIMITS.identity}
              textarea
              rows={3}
            />
            <Hint>描述角色是谁、来自哪里、做什么</Hint>
          </div>

          <div>
            <Label>性格</Label>
            <Input
              value={form.personality}
              onChange={(v) => patch({ personality: v })}
              placeholder="例如：沉默寡言，观察力敏锐，偶尔冒出冷幽默"
              max={LIMITS.personality}
              textarea
              rows={3}
            />
            <Hint>描述说话方式、情绪特点、口头禅</Hint>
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
