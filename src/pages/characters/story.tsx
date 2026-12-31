import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { BookOpen, Search, Sparkles } from "lucide-react";
import { AppPageShell } from "@/layout";
import { getAgents, type Agent } from "@/services/api/client-characters";
import { loadSelection, saveSelection } from "@/services/ai-selection";
import { attachUrl } from "@/utils/attach";
import { EmptyState } from "@/components/ui/empty-state";
import { CardGridSkeleton } from "@/components/ui/skeleton";
import { selectIsLoggedIn, useAuthStore } from "@/stores/authStore";

export default function StoriesPage() {
  const navigate = useNavigate();
  const isLoggedIn = useAuthStore(selectIsLoggedIn);
  const [stories, setStories] = useState<Agent[]>([]);
  const [keyword, setKeyword] = useState("");
  const [loading, setLoading] = useState(true);
  /** 加载失败与真空分开：失败给重试，不冒充「暂无剧情」 */
  const [loadFailed, setLoadFailed] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadFailed(false);
    getAgents({ category: 2 })
      .then((response) => {
        if (active) setStories(response.data?.data ?? []);
      })
      .catch(() => {
        if (active) {
          setStories([]);
          setLoadFailed(true);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [reloadNonce]);

  const filtered = useMemo(() => {
    const query = keyword.trim().toLowerCase();
    if (!query) return stories;
    return stories.filter(
      (story) =>
        story.name.toLowerCase().includes(query) ||
        (story.description ?? "").toLowerCase().includes(query),
    );
  }, [keyword, stories]);

  const openStory = (story: Agent) => {
    // 进入剧情对话是需登录动作：未登录先去登录，不写选择、不跳转对话。
    if (!isLoggedIn) {
      navigate("/login");
      return;
    }
    saveSelection({
      ...loadSelection(),
      agentId: story.id,
      agentName: story.name,
    });
    // 剧情没有独立详情页：/characters/agent 只加载 category=1 的角色，
    // 传剧情 id 进去会查到空记录而渲染空白页。直接进对话页并用 agent 参数开局。
    navigate(`/dialogue?agent=${story.id}`);
  };

  return (
    <AppPageShell
      title="剧情广场"
      description="选择一个世界观继续故事"
      icon={Sparkles}
    >
      <div className="mx-auto w-full max-w-[1200px] px-6 pt-8 pb-20 lg:px-10">
        <label className="mb-6 flex h-9 max-w-sm items-center gap-2 rounded-lg border border-(--color-border)/70 bg-(--color-bg-secondary) px-3.5">
          <Search className="size-3.5 text-(--color-text-secondary)" />
          <input
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
            placeholder="搜索剧情"
            className="min-w-0 flex-1 bg-transparent text-xs outline-none"
          />
        </label>

        {loading ? (
          <CardGridSkeleton
            count={6}
            coverClassName="aspect-[16/7]"
            className="grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3"
          />
        ) : loadFailed ? (
          <EmptyState
            icon={BookOpen}
            title="剧情没有加载出来"
            description="检查网络后重试。"
            actions={[
              {
                label: "重新加载",
                primary: true,
                onClick: () => setReloadNonce((value) => value + 1),
              },
            ]}
          />
        ) : filtered.length ? (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {filtered.map((story) => (
              <button
                key={story.id}
                type="button"
                onClick={() => openStory(story)}
                className="overflow-hidden rounded-xl border border-(--color-border)/70 bg-(--color-bg-secondary) text-left transition-colors hover:border-(--color-accent)/40"
              >
                <div className="flex h-28 items-center justify-center bg-(--color-surface-muted)">
                  {story.image ? (
                    <img
                      src={attachUrl(story.image)}
                      alt=""
                      className="size-full object-cover"
                    />
                  ) : (
                    <BookOpen className="size-6 text-(--color-text-secondary)" />
                  )}
                </div>
                <div className="mx-auto w-full max-w-[1200px] px-6 pt-8 pb-20 lg:px-10">
                  <h2 className="text-sm font-medium text-(--color-text-primary)">
                    {story.name}
                  </h2>
                  <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-(--color-text-secondary)">
                    {story.description || "暂无剧情简介"}
                  </p>
                </div>
              </button>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={BookOpen}
            title={keyword.trim() ? "没有匹配的剧情" : "暂无剧情"}
            description={keyword.trim() ? "换个关键词试试。" : undefined}
            actions={
              keyword.trim()
                ? [{ label: "清除搜索", onClick: () => setKeyword("") }]
                : undefined
            }
          />
        )}
      </div>
    </AppPageShell>
  );
}
