import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AudioWaveform,
  Check,
  Crown,
  FileAudio,
  LoaderCircle,
  Play,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react'

import { cn } from '@/lib/utils'
import { EmptyState, LoginRequiredState } from '@/components/ui/empty-state'
import { RowListSkeleton } from '@/components/ui/skeleton'
import { selectIsLoggedIn, useAuthStore } from '@/stores/authStore'
import { message } from '@/components/ui/message'
import {
  createVoiceProfile,
  deleteVoiceProfile,
  listVoiceCloneModels,
  listVoiceProfiles,
  previewVoiceProfile,
  refreshVoiceProfile,
  setDefaultVoiceProfile,
  type VoiceCloneModelOption,
  type VoiceProfile,
} from '@/services/api/client-voice-profiles'

const READY_STATUSES = new Set([2, 4])

function StatusPill({ profile }: { profile: VoiceProfile }) {
  const ready = READY_STATUSES.has(profile.status)
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-medium',
        ready
          ? 'bg-emerald-500/10 text-emerald-500'
          : profile.status === 9
            ? 'bg-rose-500/10 text-rose-500'
            : 'bg-amber-500/10 text-amber-500',
      )}
    >
      {!ready && profile.status !== 9 && (
        <LoaderCircle className="size-3 animate-spin" />
      )}
      {profile.status_text}
    </span>
  )
}

export default function VoiceProfilesPage() {
  const isLoggedIn = useAuthStore(selectIsLoggedIn)
  const [profiles, setProfiles] = useState<VoiceProfile[]>([])
  const [models, setModels] = useState<VoiceCloneModelOption[]>([])
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [previewingId, setPreviewingId] = useState<number | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [name, setName] = useState('')
  const [modelId, setModelId] = useState<number | null>(null)
  const [consent, setConsent] = useState(false)
  const [error, setError] = useState('')
  const audioRef = useRef<HTMLAudioElement | null>(null)
  // 本次复刻提交的幂等键：失败重试复用同一键，成功后清空。
  const cloneKeyRef = useRef('')
  const previewUrlRef = useRef('')

  const defaultProfile = useMemo(
    () => profiles.find((profile) => profile.is_default),
    [profiles],
  )
  const selectedModel = models.find((model) => model.id === modelId)

  const load = useCallback(async (quiet = false) => {
    if (!isLoggedIn) { setLoading(false); return }
    if (!quiet) setLoading(true)
    try {
      const [profileResult, modelResult] = await Promise.all([
        listVoiceProfiles(),
        listVoiceCloneModels(),
      ])
      if (profileResult.status !== 200 || modelResult.status !== 200) {
        throw new Error(profileResult.info || modelResult.info || '加载失败')
      }
      setProfiles(profileResult.data || [])
      setModels(modelResult.data || [])
      setModelId((current) => current ?? modelResult.data?.[0]?.id ?? null)
      setError('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '音色数据加载失败')
    } finally {
      setLoading(false)
    }
  }, [isLoggedIn])

  useEffect(() => {
    if (!isLoggedIn) { setLoading(false); return }
    void load()
  }, [load, isLoggedIn])

  useEffect(() => {
    if (!isLoggedIn) return
    if (!profiles.some((profile) => !READY_STATUSES.has(profile.status) && profile.status !== 9)) {
      return
    }
    const timer = window.setInterval(() => void load(true), 8000)
    return () => window.clearInterval(timer)
  }, [isLoggedIn, load, profiles])

  useEffect(
    () => () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)
    },
    [],
  )

  const handleUpload = async () => {
    if (!isLoggedIn) return
    if (!file || !name.trim() || !modelId || !consent) {
      setError('请填写名称、选择模型、上传样本并确认声音授权')
      return
    }
    // 花积分先确认：成功扣 300，失败不扣，余额不足不调上游。
    if (
      !window.confirm(
        '音色克隆成功将扣 300 积分，失败不扣；余额不足会直接拒绝。确定开始复刻吗？',
      )
    ) {
      return
    }
    if (!cloneKeyRef.current) {
      cloneKeyRef.current =
        typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? crypto.randomUUID()
          : `clone-${Date.now()}-${Math.floor(Math.random() * 1e9)}`
    }
    setSubmitting(true)
    setError('')
    try {
      const result = await createVoiceProfile({
        file,
        name: name.trim(),
        modelId,
        consent,
        idempotencyKey: cloneKeyRef.current,
      })
      if (result.status !== 200) throw new Error(result.info || '创建失败')
      cloneKeyRef.current = ''
      message.success(
        result.info ||
          ((result.data?.points_charged ?? 0) > 0
            ? '音色复刻任务已创建，已扣 300 积分'
            : '音色复刻任务已创建'),
      )
      setFile(null)
      setName('')
      setConsent(false)
      await load(true)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '音色创建失败')
    } finally {
      setSubmitting(false)
    }
  }

  const handleRefresh = async (profile: VoiceProfile) => {
    if (!isLoggedIn) return
    try {
      const result = await refreshVoiceProfile(profile.id)
      if (result.status !== 200) throw new Error(result.info || '状态更新失败')
      setProfiles((current) =>
        current.map((item) => (item.id === profile.id ? result.data : item)),
      )
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '状态更新失败')
    }
  }

  const handleDefault = async (profile: VoiceProfile) => {
    try {
      const result = await setDefaultVoiceProfile(profile.id)
      if (result.status !== 200) throw new Error(result.info || '设置失败')
      setProfiles((current) =>
        current.map((item) => ({
          ...item,
          is_default: item.id === profile.id,
        })),
      )
      message.success('已用于语音通话')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '设置失败')
    }
  }

  const handlePreview = async (profile: VoiceProfile) => {
    setPreviewingId(profile.id)
    setError('')
    try {
      const url = await previewVoiceProfile(profile.id)
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)
      previewUrlRef.current = url
      const audio = audioRef.current ?? new Audio()
      audioRef.current = audio
      audio.src = url
      audio.onended = () => setPreviewingId(null)
      await audio.play()
    } catch (reason) {
      setPreviewingId(null)
      setError(reason instanceof Error ? reason.message : '试听失败')
    }
  }

  const handleDelete = async (profile: VoiceProfile) => {
    if (!window.confirm(`确定删除音色「${profile.name}」吗？`)) return
    try {
      const result = await deleteVoiceProfile(profile.id)
      if (result.status !== 200) throw new Error(result.info || '删除失败')
      setProfiles((current) => current.filter((item) => item.id !== profile.id))
      message.success('音色已删除')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '删除失败')
    }
  }

  return (
    <div className="h-full overflow-auto bg-[var(--color-bg-primary)]">
      <div className="mx-auto w-full max-w-[980px] px-6 py-10 sm:px-8 lg:py-12">
        <header className="flex flex-wrap items-end justify-between gap-4 pb-8">
          <div>
            <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-[var(--color-text-primary)]">
              我的音色
            </h1>
            <p className="mt-2 max-w-2xl text-[13px] leading-6 text-[var(--color-text-secondary)]">
              上传声音样本并绑定复刻模型。每次成功克隆扣 300 积分，失败不扣。设为默认后，语音通话会优先使用这个音色。
            </p>
          </div>
          {isLoggedIn && (
            <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-3 py-2 text-xs text-[var(--color-text-secondary)]">
              当前通话音色：{defaultProfile?.name || '模型默认'}
            </div>
          )}
        </header>

        {isLoggedIn && error && (
          <div className="mt-5 rounded-xl border border-rose-500/30 bg-rose-500/8 px-4 py-3 text-sm text-rose-500">
            {error}
          </div>
        )}

        {!isLoggedIn ? (
          <div className="mt-2">
            <LoginRequiredState />
          </div>
        ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-8">
          <section aria-labelledby="voice-list-title">
            <div className="mb-3 flex items-center justify-between px-1">
              <h2 id="voice-list-title" className="text-sm font-semibold text-[var(--color-text-primary)]">
                已保存音色
              </h2>
              <button
                type="button"
                onClick={() => void load()}
                className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-primary)] hover:text-[var(--color-text-primary)]"
              >
                <RefreshCw className="size-3.5" />
                刷新
              </button>
            </div>

            {loading ? (
              <RowListSkeleton
                count={4}
                className="divide-y divide-[var(--color-border)]/70 overflow-hidden rounded-2xl border border-[var(--color-border)]/70 bg-[var(--color-bg-secondary)]"
              />
            ) : profiles.length === 0 ? (
              <EmptyState
                icon={AudioWaveform}
                title="还没有复刻音色"
                description="使用右侧表单上传一段 10–60 秒的清晰人声。训练完成后即可试听并设为通话音色。"
                className="rounded-2xl border border-dashed border-[var(--color-border)] bg-[var(--color-bg-secondary)]"
              />
            ) : (
              <div className="divide-y divide-[var(--color-border)]/70 overflow-hidden rounded-2xl border border-[var(--color-border)]/70 bg-[var(--color-bg-secondary)]">
                {profiles.map((profile) => (
                  <article
                    key={profile.id}
                    className="flex flex-wrap items-center gap-4 px-5 py-5 transition-colors hover:bg-[var(--color-surface-muted)]/60"
                  >
                    <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-[color-mix(in_srgb,var(--color-accent)_10%,transparent)] text-[var(--color-accent-text)]">
                      <AudioWaveform className="size-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="truncate text-sm font-medium text-[var(--color-text-primary)]">
                          {profile.name}
                        </h3>
                        <StatusPill profile={profile} />
                        {profile.is_default && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-[color-mix(in_srgb,var(--color-accent)_10%,transparent)] px-2 py-1 text-[11px] font-medium text-[var(--color-accent-text)]">
                            <Check className="size-3" />
                            通话默认
                          </span>
                        )}
                      </div>
                      <p className="mt-1 truncate text-xs text-[var(--color-text-secondary)]">
                        {profile.provider} · {profile.model_identifier}
                      </p>
                      {!READY_STATUSES.has(profile.status) && profile.status !== 9 && (
                        <p className="mt-1 text-xs text-[var(--color-text-muted)]">
                          训练通常需要几分钟，页面会自动刷新状态
                        </p>
                      )}
                      {profile.provider_message && profile.status === 9 && (
                        <p className="mt-1 text-xs text-rose-500">
                          {profile.provider_message}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      {!READY_STATUSES.has(profile.status) && profile.status !== 9 && (
                        <button
                          type="button"
                          onClick={() => void handleRefresh(profile)}
                          className="rounded-lg px-2.5 py-2 text-xs text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-primary)]"
                        >
                          查状态
                        </button>
                      )}
                      {READY_STATUSES.has(profile.status) && (
                        <>
                          <button
                            type="button"
                            onClick={() => void handlePreview(profile)}
                            disabled={previewingId === profile.id}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-border)] px-3 py-2 text-xs text-[var(--color-text-primary)] hover:bg-[var(--color-bg-primary)] disabled:opacity-50"
                          >
                            {previewingId === profile.id ? (
                              <LoaderCircle className="size-3.5 animate-spin" />
                            ) : (
                              <Play className="size-3.5" />
                            )}
                            试听
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDefault(profile)}
                            disabled={profile.is_default}
                            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--color-accent-strong)] px-3 py-2 text-xs font-medium text-[var(--color-accent-fg)] transition-colors hover:bg-[var(--color-accent-hover)] disabled:cursor-default disabled:opacity-50"
                          >
                            <Crown className="size-3.5" />
                            {profile.is_default ? '使用中' : '设为默认'}
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleDelete(profile)}
                        aria-label={`删除 ${profile.name}`}
                        className="grid size-9 place-items-center rounded-lg text-[var(--color-text-muted)] hover:bg-rose-500/10 hover:text-rose-500"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          <aside className="lg:sticky lg:top-6 lg:self-start">
            <div className="rounded-2xl border border-[var(--color-border)]/70 bg-[var(--color-bg-secondary)] p-6">
              <div className="flex items-center gap-2">
                <Upload className="size-4 text-[var(--color-accent)]" />
                <h2 className="text-sm font-semibold text-[var(--color-text-primary)]">
                  创建复刻音色
                </h2>
              </div>

              <label className="mt-5 block text-xs font-medium text-[var(--color-text-primary)]">
                音色名称
                <input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  maxLength={80}
                  placeholder="例如：我的声音"
                  className="mt-2 h-11 w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-primary)] px-3.5 text-sm outline-none transition-colors placeholder:text-[var(--color-text-muted)] focus:border-[var(--color-accent)] focus:ring-3 focus:ring-[var(--color-accent)]/15"
                />
              </label>

              <label className="mt-4 block text-xs font-medium text-[var(--color-text-primary)]">
                复刻模型
                <select
                  value={modelId ?? ''}
                  onChange={(event) => setModelId(Number(event.target.value))}
                  className="mt-2 h-11 w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-primary)] px-3.5 text-sm outline-none transition-colors placeholder:text-[var(--color-text-muted)] focus:border-[var(--color-accent)] focus:ring-3 focus:ring-[var(--color-accent)]/15"
                >
                  {models.length === 0 && <option value="">暂无可用模型</option>}
                  {models.map((model) => (
                    <option key={model.id} value={model.id}>
                      {model.display_name} · {model.provider}
                    </option>
                  ))}
                </select>
              </label>
              {selectedModel?.default_voice && (
                <p className="mt-2 text-[11px] leading-5 text-[var(--color-text-muted)]">
                  模型默认音色：{selectedModel.default_voice}
                </p>
              )}

              <label className="mt-4 block cursor-pointer rounded-xl border border-dashed border-[var(--color-border)] bg-[var(--color-bg-primary)]/60 px-4 py-6 text-center transition-colors hover:border-[var(--color-accent)]">
                <input
                  type="file"
                  accept=".wav,.mp3,.ogg,.m4a,.aac,.pcm"
                  className="sr-only"
                  onChange={(event) => setFile(event.target.files?.[0] || null)}
                />
                <FileAudio className="mx-auto size-5 text-[var(--color-text-secondary)]" />
                <span className="mt-2 block truncate text-xs text-[var(--color-text-primary)]">
                  {file?.name || '选择 WAV / MP3 / M4A 样本'}
                </span>
                <span className="mt-1 block text-[11px] text-[var(--color-text-muted)]">
                  10–60 秒，最大 10MB
                </span>
              </label>

              <label className="mt-4 flex items-start gap-2 text-[11px] leading-5 text-[var(--color-text-secondary)]">
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(event) => setConsent(event.target.checked)}
                  className="mt-1 accent-[var(--color-accent)]"
                />
                <span>
                  我确认已获得声音提供者授权，并同意将样本上传到所选厂商用于音色复刻。
                </span>
              </label>

              <button
                type="button"
                disabled={submitting || models.length === 0}
                onClick={() => void handleUpload()}
                className="mt-5 inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[var(--color-accent-strong)] text-sm font-medium text-[var(--color-accent-fg)] transition-colors hover:bg-[var(--color-accent-hover)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting ? (
                  <LoaderCircle className="size-4 animate-spin" />
                ) : (
                  <ShieldCheck className="size-4" />
                )}
                {submitting ? '正在创建复刻任务' : '开始复刻（成功扣 300 积分）'}
              </button>
            </div>
          </aside>
        </div>
        )}
      </div>
    </div>
  )
}
