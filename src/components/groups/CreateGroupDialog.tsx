import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ChevronDown,
  ChevronRight,
  Search,
  Users,
  X,
} from 'lucide-react'

import { ScrollArea } from '@/layout'
import { message } from '@/components/ui/message'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { getContactAgents, type Agent } from '@/services/api/client-characters'
import {
  createGroup,
  getGroups,
  type GroupConversation,
} from '@/services/api/client-groups'
import { attachUrl } from '@/utils/attach'
import {
  comparePinyin,
  getNameIndexLetter,
  INDEX_LETTERS,
} from '@/utils/pinyin-index'

interface CreateGroupDialogProps {
  open: boolean
  onClose: () => void
  onSuccess: (group: GroupConversation) => void
}

/**
 * 微信式发起群聊：左侧搜索/联系人，右侧已选成员和群名称。
 * 当前只允许创建角色群聊。
 */
export default function CreateGroupDialog({
  open,
  onClose,
  onSuccess,
}: CreateGroupDialogProps) {
  const [characters, setCharacters] = useState<Agent[]>([])
  const [existingGroups, setExistingGroups] = useState<GroupConversation[]>([])
  const [selected, setSelected] = useState<number[]>([])
  const [keyword, setKeyword] = useState('')
  const [name, setName] = useState('')
  const [groupsOpen, setGroupsOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [loading, setLoading] = useState(false)
  const viewportRef = useRef<HTMLDivElement | null>(null)
  const groupRefs = useRef<Record<string, HTMLDivElement | null>>({})
  const portalContainer =
    typeof document !== 'undefined'
      ? (document.querySelector<HTMLElement>('.app-window') ?? undefined)
      : undefined

  useEffect(() => {
    if (!open) return
    let cancelled = false
    setSelected([])
    setKeyword('')
    setName('')
    setGroupsOpen(false)
    setLoading(true)
    viewportRef.current?.scrollTo({ top: 0 })
    void Promise.all([getContactAgents(), getGroups()])
      .then(([contacts, groups]) => {
        if (cancelled) return
        setCharacters(contacts.data?.data ?? [])
        setExistingGroups(groups.data ?? [])
      })
      .catch(() => {
        if (cancelled) return
        message.error('角色列表加载失败')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [open])

  const filtered = useMemo(() => {
    const query = keyword.trim().toLowerCase()
    if (!query) return characters
    return characters.filter((character) =>
      `${character.name} ${character.category_name ?? ''}`
        .toLowerCase()
        .includes(query),
    )
  }, [characters, keyword])

  const selectedCharacters = useMemo(
    () =>
      selected
        .map((id) => characters.find((character) => character.id === id))
        .filter((character): character is Agent => Boolean(character)),
    [characters, selected],
  )

  const grouped = useMemo(() => {
    const buckets = new Map<string, Agent[]>()
    for (const character of filtered) {
      const key = getNameIndexLetter(character.name)
      const bucket = buckets.get(key)
      if (bucket) {
        bucket.push(character)
      } else {
        buckets.set(key, [character])
      }
    }
    return [...INDEX_LETTERS, '#']
      .filter((letter) => buckets.has(letter))
      .map((letter) => {
        const agents = buckets.get(letter) ?? []
        agents.sort((a, b) => comparePinyin(a.name, b.name))
        return [letter, agents] as const
      })
  }, [filtered])

  const indexLetters = useMemo(
    () => grouped.map(([letter]) => letter),
    [grouped],
  )

  const jumpToLetter = (letter: string) => {
    const viewport = viewportRef.current
    const target = groupRefs.current[letter]
    if (!viewport || !target) return
    const top =
      target.getBoundingClientRect().top -
      viewport.getBoundingClientRect().top +
      viewport.scrollTop
    viewport.scrollTo({ top: Math.max(0, top - 6), behavior: 'smooth' })
  }

  const toggle = (id: number) => {
    setSelected((current) => {
      if (current.includes(id)) {
        return current.filter((item) => item !== id)
      }
      if (current.length >= 5) {
        message.warning('最多选择 5 个角色')
        return current
      }
      return [...current, id]
    })
  }

  const selectExistingGroup = (group: GroupConversation) => {
    const available = new Set(characters.map((character) => character.id))
    setSelected(
      group.members
        .map((member) => Number(member.agent_id))
        .filter((id) => available.has(id))
        .slice(0, 5),
    )
    setGroupsOpen(false)
  }

  const create = async () => {
    if (selected.length < 2) {
      message.warning('请至少选择 2 个角色')
      return
    }
    setSubmitting(true)
    try {
      const response = await createGroup({
        type: 1,
        agent_ids: selected,
        ...(name.trim() ? { name: name.trim() } : {}),
      })
      if (response.status !== 200 || !response.data) {
        throw new Error(response.info || '创建群聊失败')
      }
      message.success('群聊创建成功')
      onSuccess(response.data)
    } catch (error) {
      message.error(error instanceof Error ? error.message : '创建群聊失败')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        portalContainer={portalContainer}
        className="!block !h-0 !max-w-none !gap-0 !border-0 !bg-transparent !p-0 !shadow-none [&>button]:hidden"
      >
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-7">
          <div
            className="flex h-[min(84vh,780px)] w-full max-w-[980px] overflow-hidden rounded-2xl border border-(--color-border) bg-(--color-bg-secondary) shadow-[0_40px_140px_-45px_rgba(0,0,0,0.85)]"
            onClick={(event) => event.stopPropagation()}
          >
            <aside className="flex w-[44%] min-w-[260px] flex-col border-r border-(--color-border) bg-(--color-bg-secondary)">
              <div className="border-b border-(--color-border) px-5 pb-4 pt-5">
                <DialogHeader>
                  <DialogTitle className="text-[18px] font-medium text-(--color-text-primary)">
                    发起群聊
                  </DialogTitle>
                </DialogHeader>
                <div className="relative mt-4">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-(--color-text-secondary)" />
                  <input
                    value={keyword}
                    onChange={(event) => setKeyword(event.target.value)}
                    placeholder="搜索"
                    className="h-10 w-full rounded-xl border border-(--color-border) bg-(--color-bg-primary) pl-10 pr-9 text-[13px] text-(--color-text-primary) outline-none transition focus:border-(--color-accent) focus:ring-2 focus:ring-(--color-accent)/15"
                  />
                  {keyword ? (
                    <button
                      type="button"
                      onClick={() => setKeyword('')}
                      className="absolute right-2 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-full text-(--color-text-secondary) hover:bg-(--color-bg-secondary)"
                      aria-label="清除搜索"
                    >
                      <X className="size-3.5" />
                    </button>
                  ) : null}
                </div>
              </div>

              <div className="relative flex min-h-0 flex-1">
                <ScrollArea
                  viewportRef={viewportRef}
                  className="min-h-0 min-w-0 flex-1"
                >
                  <div className="py-3 pl-4 pr-10">
                  <button
                    type="button"
                    onClick={() => setGroupsOpen((value) => !value)}
                    className="flex w-full items-center justify-between rounded-lg px-2 py-3 text-left text-[13px] text-(--color-text-primary) hover:bg-(--color-bg-primary)"
                  >
                    <span className="flex items-center gap-2">
                      {groupsOpen ? (
                        <ChevronDown className="size-4 text-(--color-text-secondary)" />
                      ) : (
                        <ChevronRight className="size-4 text-(--color-text-secondary)" />
                      )}
                      选择一个已有群
                    </span>
                    <span className="text-[11px] text-(--color-text-secondary)">
                      {existingGroups.length}
                    </span>
                  </button>
                  {groupsOpen ? (
                    <div className="mb-3 space-y-1 pl-7">
                      {existingGroups.length === 0 ? (
                        <p className="py-2 text-[12px] text-(--color-text-secondary)">
                          暂无已有群聊
                        </p>
                      ) : (
                        existingGroups.map((group) => (
                          <button
                            key={group.uuid}
                            type="button"
                            onClick={() => selectExistingGroup(group)}
                            className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-[12.5px] text-(--color-text-primary) hover:bg-(--color-bg-primary)"
                          >
                            <Users className="size-4 text-(--color-text-secondary)" />
                            <span className="min-w-0 flex-1 truncate">
                              {group.name}
                            </span>
                            <span className="text-[10px] text-(--color-text-secondary)">
                              {group.members.length} 人
                            </span>
                          </button>
                        ))
                      )}
                    </div>
                  ) : null}

                  <div className="my-2 h-px bg-(--color-border)" />
                  <div className="flex items-center gap-2 px-2 py-2 text-[12px] text-(--color-text-secondary)">
                    <span>联系人</span>
                    <span className="rounded-full bg-(--color-bg-primary) px-1.5 py-0.5 text-[10px]">
                      {selected.length}/5
                    </span>
                  </div>

                  {loading ? (
                    <div className="py-16 text-center text-[12px] text-(--color-text-secondary)">
                      加载联系人中…
                    </div>
                  ) : filtered.length === 0 ? (
                    <div className="py-16 text-center text-[12px] text-(--color-text-secondary)">
                      <p>
                        {characters.length === 0
                          ? '还没有聊过的角色'
                          : '没有匹配的角色'}
                      </p>
                      {characters.length === 0 ? (
                        <p className="mt-1.5 text-[11px] opacity-70">
                          和角色聊过天后会出现在这里
                        </p>
                      ) : null}
                    </div>
                  ) : (
                    grouped.map(([letter, agents]) => (
                      <div
                        key={letter}
                        ref={(node) => {
                          groupRefs.current[letter] = node
                        }}
                        data-letter={letter}
                        className="mb-2"
                      >
                        <p className="px-3 py-2 text-[11px] text-(--color-text-secondary)">
                          {letter}
                        </p>
                        {agents.map((character) => {
                          const checked = selected.includes(character.id)
                          const disabled = !checked && selected.length >= 5
                          return (
                            <button
                              key={character.id}
                              type="button"
                              disabled={disabled}
                              onClick={() => toggle(character.id)}
                              className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition hover:bg-(--color-bg-primary) disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              <span
                                className={`grid size-5 shrink-0 place-items-center rounded-full border transition ${
                                  checked
                                    ? 'border-(--color-accent) bg-(--color-accent)'
                                    : 'border-(--color-border) bg-transparent'
                                }`}
                              >
                                {checked ? (
                                  <svg
                                    width="10"
                                    height="10"
                                    viewBox="0 0 10 10"
                                    fill="none"
                                  >
                                    <path
                                      d="M2 5.2L4 7.1L8 2.9"
                                      stroke="white"
                                      strokeWidth="1.5"
                                      strokeLinecap="round"
                                      strokeLinejoin="round"
                                    />
                                  </svg>
                                ) : null}
                              </span>
                              <img
                                src={attachUrl(character.image ?? '')}
                                alt={character.name}
                                className="size-10 shrink-0 rounded-lg object-cover ring-1 ring-(--color-border)"
                              />
                              <span className="min-w-0 flex-1 truncate text-[13px] text-(--color-text-primary)">
                                {character.name}
                              </span>
                            </button>
                          )
                        })}
                      </div>
                    ))
                  )}
                  </div>
                </ScrollArea>
                {indexLetters.length > 0 ? (
                  <nav
                    aria-label="角色索引"
                    className="absolute right-3.5 top-1/2 z-10 flex -translate-y-1/2 select-none flex-col items-center gap-px"
                  >
                    {indexLetters.map((letter) => (
                      <button
                        key={letter}
                        type="button"
                        onClick={() => jumpToLetter(letter)}
                        title={`跳转到 ${letter}`}
                        className="grid h-3.5 w-4 place-items-center rounded text-[10px] font-medium leading-none text-(--color-text-secondary) transition hover:bg-(--color-accent) hover:text-white"
                      >
                        {letter}
                      </button>
                    ))}
                  </nav>
                ) : null}
              </div>
            </aside>

            <section className="flex min-w-0 flex-1 flex-col bg-(--color-bg-primary)">
              <div className="flex items-center justify-between border-b border-(--color-border) px-6 py-5">
                <div>
                  <h3 className="text-[17px] font-medium text-(--color-text-primary)">
                    发起群聊
                  </h3>
                  <p className="mt-1 text-[11px] text-(--color-text-secondary)">
                    选择 2–5 个角色
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  className="grid size-8 place-items-center rounded-full text-(--color-text-secondary) transition hover:bg-(--color-bg-secondary) hover:text-(--color-text-primary)"
                  aria-label="关闭"
                >
                  <X className="size-4" />
                </button>
              </div>

              <div className="flex-1 px-6 py-5">
                {selectedCharacters.length === 0 ? (
                  <div className="flex h-full items-center justify-center">
                    <div className="text-center text-(--color-text-secondary)">
                      <div className="mx-auto grid size-14 place-items-center rounded-full border border-dashed border-(--color-border)">
                        <Users className="size-6" strokeWidth={1.5} />
                      </div>
                      <p className="mt-4 text-[12px]">
                        从左侧联系人中选择群成员
                      </p>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-5 gap-3">
                      {selectedCharacters.map((character) => (
                        <button
                          key={character.id}
                          type="button"
                          onClick={() => toggle(character.id)}
                          className="group flex min-w-0 flex-col items-center gap-1.5"
                          title={`移除 ${character.name}`}
                        >
                          <span className="relative">
                            <img
                              src={attachUrl(character.image ?? '')}
                              alt={character.name}
                              className="size-12 rounded-xl object-cover ring-1 ring-(--color-border)"
                            />
                            <span className="absolute -right-1 -top-1 grid size-4 place-items-center rounded-full bg-black/60 text-white opacity-0 transition group-hover:opacity-100">
                              <X className="size-2.5" />
                            </span>
                          </span>
                          <span className="w-full truncate text-center text-[11px] text-(--color-text-secondary)">
                            {character.name}
                          </span>
                        </button>
                      ))}
                    </div>
                    <div className="mt-8">
                      <label className="mb-2 block text-[11px] text-(--color-text-secondary)">
                        群名称（可选）
                      </label>
                      <input
                        value={name}
                        onChange={(event) => setName(event.target.value)}
                        maxLength={80}
                        placeholder="留空则自动使用成员姓名"
                        className="h-10 w-full rounded-xl border border-(--color-border) bg-(--color-bg-secondary) px-3.5 text-[13px] text-(--color-text-primary) outline-none focus:border-(--color-accent)"
                      />
                    </div>
                  </>
                )}
              </div>

              <div className="flex items-center justify-end gap-3 border-t border-(--color-border) px-6 py-4">
                <button
                  type="button"
                  onClick={onClose}
                  className="h-9 min-w-[88px] rounded-lg border border-(--color-border) px-4 text-[12px] text-(--color-text-secondary) transition hover:bg-(--color-bg-secondary) hover:text-(--color-text-primary)"
                >
                  取消
                </button>
                <button
                  type="button"
                  disabled={selected.length < 2 || submitting}
                  onClick={() => void create()}
                  className="h-9 min-w-[108px] rounded-lg bg-(--color-accent) px-4 text-[12px] font-medium text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {submitting ? '创建中…' : '完成'}
                </button>
              </div>
            </section>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
