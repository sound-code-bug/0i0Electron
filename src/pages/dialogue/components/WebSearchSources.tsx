import { useId, useState } from 'react'
import {
  ChevronDown,
  ExternalLink,
  Link2,
  Search,
} from 'lucide-react'

import type { WebSearchSummary } from '@/services/api/client-chat'

export default function WebSearchSources({
  summary,
  onOpenLink,
}: {
  summary?: WebSearchSummary | null
  onOpenLink?: (url: string) => void
}) {
  const sourceListId = useId()
  const [expanded, setExpanded] = useState(false)
  if (!summary || summary.count <= 0) return null

  const sites = (summary.sites ?? []).slice(0, 6)
  const results = summary.results ?? []
  const canExpand = results.length > 0 || sites.length > 0

  const openSource = (url: string) => {
    onOpenLink?.(url)
    setExpanded(false)
  }

  return (
    <div className="w-full max-w-[640px]">
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={sourceListId}
        disabled={!canExpand}
        onClick={() => setExpanded((value) => !value)}
        className="flex w-fit max-w-full flex-wrap items-center gap-2 rounded-lg py-0.5 text-[11.5px] text-(--dlg-text-muted) transition-colors hover:text-(--dlg-text) disabled:cursor-default"
      >
        <Search className="size-3.5 shrink-0" strokeWidth={1.8} />
        <span>
          搜索到 <span className="tabular-nums">{summary.count}</span> 个网页
        </span>
        {sites.length > 0 ? (
          <span className="flex items-center -space-x-1.5">
            {sites.map((site) => (
              <span
                key={site.host}
                title={site.name || site.host}
                className="flex size-5 items-center justify-center overflow-hidden rounded-full border border-(--dlg-border) bg-(--dlg-surface) text-[9px] text-(--dlg-text-muted) shadow-sm"
              >
                {site.icon ? (
                  <img
                    src={site.icon}
                    alt=""
                    className="size-full object-cover"
                    loading="lazy"
                  />
                ) : (
                  (site.name || site.host).slice(0, 1).toUpperCase()
                )}
              </span>
            ))}
          </span>
        ) : (
          <span className="flex size-5 items-center justify-center rounded-full border border-(--dlg-border) bg-(--dlg-surface) text-(--dlg-text-faint)">
            <Link2 className="size-3" strokeWidth={1.8} />
          </span>
        )}
        {canExpand && (
          <ChevronDown
            className={`size-3.5 shrink-0 transition-transform ${
              expanded ? 'rotate-180' : ''
            }`}
            strokeWidth={1.8}
          />
        )}
      </button>

      {expanded && canExpand && (
        <div
          id={sourceListId}
          className="mt-2 max-h-80 overflow-y-auto rounded-xl border border-(--dlg-border) bg-(--dlg-surface)/45"
        >
          {results.length > 0
            ? results.slice(0, 10).map((result, index) => {
                const host = (() => {
                  try {
                    return new URL(result.url).hostname.replace(/^www\./, '')
                  } catch {
                    return result.site_name || ''
                  }
                })()
                return (
                  <a
                    key={`${result.url}-${index}`}
                    href={result.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(event) => {
                      if (!onOpenLink) return
                      event.preventDefault()
                      openSource(result.url)
                    }}
                    className="group flex gap-2.5 border-b border-(--dlg-border-soft) px-3 py-2.5 last:border-b-0 hover:bg-(--dlg-hover)/60"
                  >
                    <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-(--dlg-surface-strong) text-[9px] text-(--dlg-text-muted)">
                      {(result.site_name || host || '网').slice(0, 1)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-start gap-2">
                        <span className="min-w-0 flex-1 text-[12.5px] font-medium leading-[1.5] text-(--dlg-text)">
                          {result.title || result.url}
                        </span>
                        <ExternalLink className="mt-0.5 size-3 shrink-0 text-(--dlg-text-faint) opacity-0 transition-opacity group-hover:opacity-100" />
                      </span>
                      {result.snippet && (
                        <span className="mt-0.5 line-clamp-2 text-[11px] leading-[1.55] text-(--dlg-text-muted)">
                          {result.snippet}
                        </span>
                      )}
                      <span className="mt-0.5 block truncate text-[10.5px] text-(--dlg-text-faint)">
                        {result.site_name || host}
                      </span>
                    </span>
                  </a>
                )
              })
            : sites.map((site) => {
                const url = `https://${site.host}`
                return (
                  <a
                    key={site.host}
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(event) => {
                      if (!onOpenLink) return
                      event.preventDefault()
                      openSource(url)
                    }}
                    className="flex items-center gap-2.5 border-b border-(--dlg-border-soft) px-3 py-2.5 text-[12px] text-(--dlg-text-muted) last:border-b-0 hover:bg-(--dlg-hover)/60 hover:text-(--dlg-text)"
                  >
                    <span className="flex size-5 shrink-0 items-center justify-center overflow-hidden rounded-full bg-(--dlg-surface-strong)">
                      {site.icon ? (
                        <img
                          src={site.icon}
                          alt=""
                          className="size-full object-cover"
                        />
                      ) : (
                        <Link2 className="size-3" />
                      )}
                    </span>
                    <span className="min-w-0 flex-1 truncate">
                      {site.name || site.host}
                    </span>
                    <span className="truncate text-[10.5px] text-(--dlg-text-faint)">
                      {site.host}
                    </span>
                  </a>
                )
              })}
        </div>
      )}
    </div>
  )
}
