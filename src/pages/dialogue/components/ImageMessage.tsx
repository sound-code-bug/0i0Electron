import { useState } from "react";
import { ImageOff } from "lucide-react";
import { attachUrl } from "@/utils/attach";
import ImagePreviewDialog from "@/components/composer/ImagePreviewDialog";

interface ImageMessageProps {
  imageUrl: string;
}

export default function ImageMessage({ imageUrl }: ImageMessageProps) {
  const [previewOpen, setPreviewOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const source = attachUrl(imageUrl);

  return (
    <>
      <button
        type="button"
        onClick={() => setPreviewOpen(true)}
        disabled={failed}
        aria-label="放大预览图片"
        title={failed ? "图片加载失败" : "点击放大预览"}
        className="block max-w-[86%] cursor-zoom-in overflow-hidden rounded-2xl border border-(--dlg-border) bg-(--dlg-surface-strong) p-0 outline-none transition focus-visible:ring-2 focus-visible:ring-(--color-accent)/35 disabled:cursor-default"
      >
        {failed ? (
          <div className="flex h-40 w-64 max-w-full flex-col items-center justify-center gap-2 text-(--dlg-text-muted)">
            <ImageOff className="size-6" />
            <span className="text-xs">图片加载失败</span>
          </div>
        ) : (
          <img
            src={source}
            alt="生成图片"
            loading="lazy"
            onError={() => setFailed(true)}
            className="max-h-[520px] w-full object-contain"
          />
        )}
      </button>

      {previewOpen && (
        <ImagePreviewDialog
          src={source}
          alt="生成图片预览"
          fileName={source.split("/").pop()}
          onClose={() => setPreviewOpen(false)}
        />
      )}
    </>
  );
}
