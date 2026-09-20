import { FullscreenPreview, GenerationPreview, GenerationStyles, PromptPanel } from './components'
import { useImageGeneration } from './components/useImageGeneration'

export default function ImageGeneration() {
  const generation = useImageGeneration()

  return (
    <div className="flex h-full bg-(--color-bg-primary) text-(--color-text-primary)">
      <PromptPanel generation={generation} />
      <GenerationPreview generation={generation} />

      {generation.previewOpen && generation.current && (
        <FullscreenPreview
          image={generation.current}
          onClose={() => generation.setPreviewOpen(false)}
        />
      )}

      <GenerationStyles />
    </div>
  )
}
