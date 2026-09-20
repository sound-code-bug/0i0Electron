import { useEffect, useRef, useState } from "react"
import { Camera, Loader2 } from "lucide-react"

import { cn } from "@/lib/utils"
import { message } from "@/components/ui/message"
import { uploadClientImage } from "@/services/api/client-upload"
import { useSystemConfigStore } from "@/stores/systemConfigStore"
import { attachUrl } from "@/utils/attach"

interface ImageUploadProps {
  /** 已上传图片的路径（相对路径或完整 URL） */
  value?: string
  /** 上传成功后回传图片路径 */
  onChange: (path: string) => void
  /** 预览块下方的说明文字，同时用于成功提示文案 */
  label?: string
  /** 预览块形状：头像用 circle，封面用 square */
  shape?: "circle" | "square"
  /** 预览块尺寸（Tailwind size 类） */
  size?: string
  disabled?: boolean
  className?: string
}

function ImageUpload({
  value = "",
  onChange,
  label,
  shape = "square",
  size = "size-[72px]",
  disabled,
  className,
}: ImageUploadProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  const systemConfig = useSystemConfigStore((state) => state.config)
  const loadSystemConfig = useSystemConfigStore((state) => state.loadConfig)

  useEffect(() => {
    if (!systemConfig) void loadSystemConfig()
  }, [loadSystemConfig, systemConfig])

  const allowedTypes = systemConfig?.allow_types?.length
    ? systemConfig.allow_types.map((type) => type.toLowerCase())
    : ["jpg", "png", "gif"]

  const handleFile = async (file: File) => {
    if (!file.type.startsWith("image/")) {
      message.error("请选择图片文件")
      return
    }
    const extension = file.name.split(".").pop()?.toLowerCase() ?? ""
    if (!allowedTypes.includes(extension)) {
      message.error(`仅支持 ${allowedTypes.join("/")} 图片`)
      return
    }
    setUploading(true)
    try {
      const response = await uploadClientImage(file)
      const path = response.data?.path || response.data?.url
      if (!path) throw new Error("上传接口未返回图片地址")
      onChange(path)
      message.success(label ? `${label}上传成功` : "图片上传成功")
    } catch (error) {
      message.error(error instanceof Error ? error.message : "图片上传失败")
    } finally {
      setUploading(false)
    }
  }

  return (
    <div className={cn("shrink-0", className)}>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) void handleFile(file)
          e.target.value = ""
        }}
        className="hidden"
      />
      <button
        type="button"
        data-slot="image-upload"
        data-shape={shape}
        onClick={() => inputRef.current?.click()}
        disabled={disabled || uploading}
        className={cn(
          "group relative flex items-center justify-center overflow-hidden border transition-all duration-300 active:scale-95",
          size,
          shape === "circle" ? "rounded-full" : "rounded-2xl",
          value
            ? "border-(--color-accent)/40"
            : "border-dashed border-(--color-border) hover:border-(--color-accent)/40 hover:scale-[1.03]"
        )}
      >
        {value ? (
          <>
            <img
              src={attachUrl(value)}
              alt=""
              className="size-full object-cover transition-transform duration-500 group-hover:scale-110"
            />
            <div className="absolute inset-0 flex items-center justify-center bg-black/50 opacity-0 transition-opacity duration-200 group-hover:opacity-100">
              <Camera className="size-4 text-white" />
            </div>
          </>
        ) : uploading ? (
          <Loader2 className="size-4 animate-spin text-(--color-accent)" />
        ) : (
          <Camera className="size-4 text-(--color-text-secondary) transition-colors group-hover:text-(--color-accent)" />
        )}
      </button>
      {label && (
        <p className="mt-1.5 text-center text-[10px] text-(--color-text-secondary)">
          {label}
        </p>
      )}
    </div>
  )
}

export { ImageUpload }
export type { ImageUploadProps }
