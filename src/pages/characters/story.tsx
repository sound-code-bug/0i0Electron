import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { BookOpen, Search, Sparkles } from "lucide-react";
import { AppPageShell } from "@/layout";
import { getAgents, type Agent } from "@/services/api/client-characters";
import { loadSelection, saveSelection } from "@/services/ai-selection";
import { attachUrl } from "@/utils/attach";

export default function StoriesPage() {
  const navigate = useNavigate();
  const [stories, setStories] = useState<Agent[]>([]);
  const [keyword, setKeyword] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    getAgents({ category: 2 })
      .then((response) => {
        if (active) setStories(response.data?.data ?? []);
      })
      .catch(() => {
        if (active) setStories([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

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
      <div className="p-4">
        <label className="mb-4 flex h-9 max-w-sm items-center gap-2 rounded-xl border border-(--color-border) bg-(--color-bg-secondary) px-3">
          <Search className="size-3.5 text-(--color-text-secondary)" />
          <input
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
            placeholder="搜索剧情"
            className="min-w-0 flex-1 bg-transparent text-xs outline-none"
          />
        </label>

        {loading ? (
          <p className="py-16 text-center text-sm text-(--color-text-secondary)">
            加载中…
          </p>
        ) : filtered.length ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {filtered.map((story) => (
              <button
                key={story.id}
                type="button"
                onClick={() => openStory(story)}
                className="overflow-hidden rounded-2xl border border-(--color-border) bg-(--color-bg-secondary) text-left transition-colors hover:border-(--color-accent)/40"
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
                <div className="p-4">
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
          <p className="py-16 text-center text-sm text-(--color-text-secondary)">
            暂无剧情
          </p>
        )}
      </div>
    </AppPageShell>
  );
}
