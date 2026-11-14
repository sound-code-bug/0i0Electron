import { useCallback, useEffect, useState } from "react";
import { LoaderCircle } from "lucide-react";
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
    <div className="min-h-full p-4 text-(--color-text-primary) sm:p-6 lg:p-8">
      <div className="mx-auto max-w-[1440px]">
        {loading ? (
          <div className="flex min-h-[360px] items-center justify-center gap-2 text-[12px] text-(--color-text-secondary)">
            <LoaderCircle className="size-4 animate-spin" />
            正在加载扩展…
          </div>
        ) : (
          <SkillsView skills={extensions} />
        )}
      </div>
    </div>
  );
}
