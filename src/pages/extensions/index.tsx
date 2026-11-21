import { useCallback, useEffect, useState } from "react";
import {
  getExtensions,
  getMyCreatedExtensions,
  type Skill,
} from "@/services/api/client-characters";
import { SkillsView } from "@/pages/characters/skill";

export default function ExtensionsPage() {
  const [extensions, setExtensions] = useState<Skill[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [publicResponse, mineResponse] = await Promise.all([
        getExtensions(),
        getMyCreatedExtensions().catch(() => null),
      ]);
      const merged = new Map(
        [
          ...(publicResponse.data?.data ?? []),
          ...(mineResponse?.data?.data ?? []),
        ].map((item) => [
          item.extension_key || `${item.extension_type || "skill"}:${item.id}`,
          item,
        ]),
      );
      setExtensions([...merged.values()]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="min-h-full bg-(--color-bg-primary) text-(--color-text-primary)">
      <div className="relative mx-auto w-full max-w-[1320px] px-[clamp(16px,2.4vw,40px)] pt-[clamp(18px,2.4vw,28px)] pb-16">
        {loading ? (
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 9 }).map((_, index) => (
              <div
                key={index}
                className="h-[168px] animate-pulse rounded-2xl bg-(--color-bg-secondary)"
              />
            ))}
          </div>
        ) : (
          <SkillsView skills={extensions} />
        )}
      </div>
    </div>
  );
}

