import { FullscreenPreview, GenerationPreview, GenerationStyles, PromptPanel } from './components'
import { useImageGeneration } from './components/useImageGeneration'

export default function ImageGeneration() {
  const generation = useImageGeneration()

  return (
    <div className="flex h-full flex-col overflow-y-auto bg-(--color-bg-primary) text-(--color-text-primary) md:flex-row md:overflow-hidden">
      <PromptPanel generation={generation} />
      <GenerationPreview generation={generation} />

      {generation.previewOpen && generation.current && (
        <FullscreenPreview
          image={generation.current}
          onDownload={() => void generation.downloadImage(generation.current!)}
          onEdit={() => {
            generation.editImage(generation.current!)
            generation.setPreviewOpen(false)
          }}
          onClose={() => generation.setPreviewOpen(false)}
        />
      )}

      <GenerationStyles />
    </div>
  )
}
