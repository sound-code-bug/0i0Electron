import { useEffect, useRef } from "react";
import { Trash2 } from "lucide-react";
import { animate, remove, stagger } from "animejs";
import CurrentImagePreview from "./CurrentImagePreview";
import EmptyState from "./EmptyState";
import GeneratingState from "./GeneratingState";
import HistoryItem from "./HistoryItem";
import type { ImageGenerationController } from "./useImageGeneration";

interface Props {
  generation: ImageGenerationController;
}


function useGridTransition(deps: unknown[] = []) {
  const gridRef = useRef<HTMLDivElement>(null);
  const lastCols = useRef<number>(0);

  useEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;

    const getCols = () => {
      const cols = getComputedStyle(grid).gridTemplateColumns;
      return cols.split(" ").filter(Boolean).length;
    };

    const play = () => {
      const items = Array.from(grid.children) as HTMLElement[];
      if (!items.length) return;

      remove(items);
      animate(items, {
        opacity: [0, 1],
        scale: [0.92, 1],
        translateY: [8, 0],
        duration: 420,
        delay: stagger(35),
        easing: "easeOutCubic",
      });
    };

    // 首次进入：记录初始列数并播放
    lastCols.current = getCols();
    play();

    // Tailwind 默认断点：md=768, lg=1024, 2xl=1536
    const queries = [
      window.matchMedia("(min-width: 768px)"),
      window.matchMedia("(min-width: 1024px)"),
      window.matchMedia("(min-width: 1536px)"),
    ];

    const handler = () => {
      const cols = getCols();
      if (cols !== lastCols.current) {
        lastCols.current = cols;
        play();
      }
    };

    queries.forEach((q) => q.addEventListener("change", handler));
    return () => {
      queries.forEach((q) => q.removeEventListener("change", handler));
      // anime.remove(grid.children);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return gridRef;
}

export default function GenerationPreview({ generation }: Props) {
  const {
    history,
    current,
    setCurrent,
    generating,
    ratio,
    count,
    setPreviewOpen,
    generate,
    downloadImage,
    editImage,
    deleteImage,
    clearHistory,
    setPrompt,
  } = generation;

  const gridRef = useGridTransition([history.length]);

  return (
    <main className="flex min-w-0 flex-1 flex-col">
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-(--color-border) px-4 sm:px-6">
        <div className="text-[12.5px] text-(--color-text-secondary)">
          {history.length > 0 ? `${history.length} 张历史记录` : "暂无生成记录"}
        </div>
        {history.length > 0 && (
          <button
            type="button"
            onClick={clearHistory}
            className="flex items-center gap-1.5 rounded-md px-2 py-1 text-[11.5px] text-(--color-text-secondary) transition-colors hover:bg-(--color-surface-muted) hover:text-(--color-text-primary)"
          >
            <Trash2 className="size-3.5" />
            清空
          </button>
        )}
      </div>

      <div className="flex-1 p-4 sm:p-6 md:overflow-y-auto">
        {generating ? (
          <GeneratingState ratio={ratio} count={count} />
        ) : current ? (
          <CurrentImagePreview
            image={current}
            onFullscreen={() => setPreviewOpen(true)}
            onDownload={() => void downloadImage(current)}
            onEdit={() => editImage(current)}
            onRegenerate={() => void generate()}
          />
        ) : (
          <EmptyState onSelectPrompt={setPrompt} />
        )}

        {history.length > 1 && (
          <div className="mt-10">
            <div className="mb-4 flex items-center gap-3">
              <h2 className="text-[11.5px] font-semibold uppercase tracking-[0.14em] text-(--color-text-secondary)">
                历史记录
              </h2>
              <div className="h-px flex-1 bg-(--color-border)" />
            </div>

            {/* ref 挂上动画 hook，类名保持原样 */}
            <div
              ref={gridRef}
              className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-6 2xl:grid-cols-8"
            >
              {history.slice(1).map((image) => (
                <HistoryItem
                  key={image.id}
                  image={image}
                  onSelect={() => {
                    setCurrent(image)
                    setPreviewOpen(true)
                  }}
                  onDownload={() => void downloadImage(image)}
                  onEdit={() => editImage(image)}
                  onDelete={() => void deleteImage(image.id)}
                />
              ))}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
