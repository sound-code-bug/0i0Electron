import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import ComposerAttachments from './ComposerAttachments'
import type { ComposerAttachment } from './attachments'

describe('ComposerAttachments', () => {
  it('renders a ready document card instead of a permanent upload spinner', () => {
    const item: ComposerAttachment = {
      id: 'attachment-test',
      name: 'flow workflow.txt',
      size: 2048,
      isImage: false,
    }

    const html = renderToStaticMarkup(
      <ComposerAttachments items={[item]} onRemove={() => {}} />,
    )

    expect(html).toContain('data-attachment-state="ready"')
    expect(html).toContain('flow workflow.txt')
    expect(html).not.toContain('animate-spin')
  })

  it('shows a spinner only while a document is uploading', () => {
    const item: ComposerAttachment = {
      id: 'attachment-uploading',
      name: 'flow workflow.csv',
      size: 2048,
      isImage: false,
      uploadStatus: 'uploading',
    }

    const html = renderToStaticMarkup(
      <ComposerAttachments items={[item]} onRemove={() => {}} />,
    )

    expect(html).toContain('data-attachment-state="uploading"')
    expect(html).toContain('animate-spin')
  })
})
