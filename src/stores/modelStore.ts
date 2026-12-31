import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { ProviderProtocol } from '@/components/settings/model-data'
import {
  createModel,
  createProvider,
  deleteModel,
  deleteProvider,
  fetchAvailableModels,
  fetchProviders,
  setConversationMemberModel,
  setDefaultUserModel,
  updateModel,
  updateProvider,
  type ApiProvider,
  type ApiUserModel,
} from '@/services/api/client-models'
import { getClientToken } from '@/services/api'

/** 供应商下面挂的一个模型 */
export interface ProviderModelEntry {
  /** 请求体里的 model 字段 */
  name: string
  /** 展示名，空则用 name；只影响界面，不影响请求 */
  displayName?: string
  /** 同一个供应商下可以有多个模型，第一条是默认 */
  isDefault: boolean
  /** 服务端模型行 id：改名、删除时定位用 */
  remoteModelId?: number
}

/** 自定义请求头（租户 id、额外鉴权这类） */
export interface ProviderHeader {
  name: string
  value: string
}

/** 接口格式（与后端 chat_user_model_provider.format 一致） */
export type ApiFormat = 'openai-chat' | 'openai-responses' | 'anthropic' | 'gemini'

/**
 * 用户自己接的供应商。
 *
 * 配置（地址、格式、模型、参数）来自服务端；`apiKeys` 只在本机内存里，
 * 落盘走 Electron safeStorage（window.modelKeys），换设备要重新填。
 */
export interface UserModelProvider {
  id: string
  /** 服务端 id（本地兜底数据没有） */
  remoteId?: number
  presetId?: string
  name: string
  protocol: ProviderProtocol
  baseUrl: string
  /** 本机 Key，只在内存里；发请求时才读 */
  apiKeys: string[]
  models: ProviderModelEntry[]
  /** 服务端模型行的 id，编辑参数时要它 */
  modelIds?: Record<string, number>
  headers: ProviderHeader[]
  compat: Record<string, boolean>
  createdAt: number
  updatedAt: number
}

/** 单条自定义模型：一条记录一个模型，backend 里是「隐式供应商 + 一个模型」 */
export interface CustomModelEntry {
  id: string
  remoteId?: number
  providerRemoteId?: number
  format: ApiFormat
  baseUrl: string
  fullUrl: boolean
  modelId: string
  displayName?: string
  /** 本机 Key，只在内存 */
  apiKey: string
  series: string
  contextInput?: number
  contextOutput?: number
  toolRounds: number
  vision: boolean
  thinkingParam?: string
  thinkingValues: string[]
  temperature?: number
  topP?: number
  topK?: number
  createdAt: number
  updatedAt: number
}

/** 平台模型清单里的一项（来自服务端 /client/models/available） */
export interface PlatformPickerModel {
  /** 服务端模型定义 id */
  id: number
  /** 请求体里用的模型标识 */
  modelIdentifier: string
  label: string
  provider: string
  /** 模型图标地址（服务端给，可能为空，界面回落到品牌预设） */
  icon?: string
  isDefault: boolean
  /** 每 1M tokens 的积分，用来在弹层里标价 */
  inputPrice: number
  outputPrice: number
}

/** 会话里选中的模型 */
export interface ModelSelection {  kind: 'platform' | 'own' | 'custom'
  /** 平台模型用 id；自建模型用「providerId::模型名」；自定义模型用条目 id */
  id: string
  label: string
  sublabel?: string
  free?: boolean
  /** 服务端模型 id（发给 /client/chat 与成员设置用） */
  remoteModelId?: number
  /** 服务端供应商 id：读本机 Key 要用它 */
  providerRemoteId?: number
  /** 成员设置用：哪个角色 */
  agentId?: number
}

interface ModelStoreState {
  providers: UserModelProvider[]
  customModels: CustomModelEntry[]
  conversationModels: Record<string, ModelSelection>
  /** 平台模型清单：服务端给什么就显示什么，不能写死在客户端 */
  platformModels: PlatformPickerModel[]
  /** 上次从服务端同步的状态 */
  syncStatus: 'idle' | 'loading' | 'ready' | 'offline'
  syncError?: string
  /**
   * 每个供应商星标的默认模型（服务端模型行 id），按供应商服务端 id 索引。
   *
   * 后端模型没有排序字段、列表按 id 返回，也不回读用户级默认，
   * 所以星标调序靠这份本机记录在同步后把默认模型排回第一位；
   * 同时星标会调 PUT /client/models/default 把默认写到服务端。
   */
  defaultModelByProvider: Record<string, number>
  syncFromServer: () => Promise<void>
  addProvider: (input: Omit<UserModelProvider, 'id' | 'createdAt' | 'updatedAt'>) => Promise<UserModelProvider | null>
  updateProvider: (id: string, patch: Partial<Omit<UserModelProvider, 'id' | 'createdAt'>>) => Promise<void>
  removeProvider: (id: string) => Promise<void>
  addCustomModel: (input: Omit<CustomModelEntry, 'id' | 'createdAt' | 'updatedAt'>) => Promise<CustomModelEntry | null>
  updateCustomModel: (id: string, patch: Partial<Omit<CustomModelEntry, 'id' | 'createdAt'>>) => Promise<void>
  removeCustomModel: (id: string) => Promise<void>
  setConversationModel: (key: string, selection: ModelSelection | null) => Promise<void>
  /** 群聊里给某个成员单独设模型（不影响其他成员） */
  setMemberModel: (
    conversationUuid: string,
    agentId: number,
    selection: ModelSelection | null,
  ) => Promise<void>
}

function createId(): string {
  const random = globalThis.crypto?.randomUUID?.()
  return random ?? `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}

function toProtocol(format: string): ProviderProtocol {
  if (format === 'anthropic') return 'anthropic'
  if (format === 'gemini') return 'gemini'
  if (format === 'openai-responses') return 'responses'
  return 'chat'
}

function fromProtocol(protocol: ProviderProtocol): ApiFormat {
  if (protocol === 'anthropic') return 'anthropic'
  if (protocol === 'gemini') return 'gemini'
  if (protocol === 'responses') return 'openai-responses'
  return 'openai-chat'
}

/** 服务端供应商 → 本地结构（Key 稍后从本机补） */
function fromApi(
  provider: ApiProvider,
  keys: string[],
  defaultModelId?: number,
): UserModelProvider {
  const modelIds: Record<string, number> = {}
  const mapped: ProviderModelEntry[] = provider.models.map((model: ApiUserModel) => {
    modelIds[model.model_identifier] = model.id
    return {
      name: model.model_identifier,
      displayName: model.display_name || undefined,
      isDefault: false,
      remoteModelId: model.id,
    }
  })
  // 星标的默认模型排第一（默认就是第一条）；没记录就按服务端 id 顺序的第一条
  const starredIndex = defaultModelId
    ? mapped.findIndex((model) => model.remoteModelId === defaultModelId)
    : -1
  const models =
    starredIndex > 0
      ? [mapped[starredIndex], ...mapped.filter((_, i) => i !== starredIndex)]
      : mapped
  if (models.length > 0) models[0].isDefault = true

  return {
    id: String(provider.id),
    remoteId: provider.id,
    presetId: provider.preset_id || undefined,
    name: provider.name,
    protocol: toProtocol(provider.format),
    baseUrl: provider.base_url,
    apiKeys: keys,
    models,
    modelIds,
    headers: Array.isArray(provider.headers) ? provider.headers : [],
    compat: provider.compat ?? {},
    createdAt: 0,
    updatedAt: 0,
  }
}

/** 本地 Key 读写：只在桌面端可用 */
async function readLocalKeys(providerId: number | string): Promise<string[]> {
  try {
    return (await window.modelKeys?.get(providerId)) ?? []
  } catch {
    return []
  }
}

/**
 * 把 Key 写进本机加密存储。
 *
 * 返回是否真的写成功了。以前这里把所有异常都吞掉，
 * 系统加密不可用（比如没装安装版、DPAPI 取不到密钥）时 Key 悄悄丢了，
 * 用户回到聊天只会看到「本设备还没有填这个模型的 Key」，完全不知道是保存没成功。
 */
async function writeLocalKeys(providerId: number | string, keys: string[]): Promise<boolean> {
  try {
    const result = await window.modelKeys?.set(providerId, keys)
    if (!result) return false
    return result.saved !== false
  } catch {
    /* 浏览器预览下没有 IPC */
    return false
  }
}

/** 保存 Key 失败时抛统一的错误，别让调用方以为存上了 */
function assertKeysSaved(saved: boolean): void {
  if (saved) return
  // 浏览器预览里没有 IPC，本来就没有本机 Key 这一说，不当失败
  if (typeof window === 'undefined' || !window.modelKeys) return
  throw new Error(
    'Key 没能存到本机：系统加密不可用。请用安装版客户端，或检查系统账户的凭据服务',
  )
}

/** 接口返回 status 非 200 就是没保存成功，不能只 await 不看结果 */
function assertApiOk(
  result: { status: number; info?: string } | null | undefined,
  fallback: string,
): void {
  if (result && result.status !== 200) {
    throw new Error(result.info || fallback)
  }
}

/**
 * 供应商与模型。
 *
 * 配置以服务端为准（换设备还在）；Key 只在本机（safeStorage），换设备要重填。
 * 没登录 / 接口不可用时退回本机缓存，避免整页空白。
 */
export const useModelStore = create<ModelStoreState>()(
  persist(
    (set, get) => ({
      providers: [],
      customModels: [],
      conversationModels: {},
      platformModels: [],
      syncStatus: 'idle',
      defaultModelByProvider: {},

      syncFromServer: async () => {
        if (!getClientToken()) {
          set({ syncStatus: 'offline' })
          return
        }

        set({ syncStatus: 'loading', syncError: undefined })

        /*
         * 平台模型清单同样从服务端拿，而且只认这一次的结果。
         *
         * 后台可以把某个模型从客户端列表里关掉，客户端如果沿用上次缓存的清单，
         * 就会出现「后台已经关了、这边还在显示」的情况，选出去必然失败。
         * 所以拿不到就清空并记录原因，不留旧数据。
         */
        try {
          const available = await fetchAvailableModels()
          if (available.status !== 200 || !Array.isArray(available.data?.platform)) {
            set({
              platformModels: [],
              syncError: available.info || '平台模型清单读取失败',
            })
          } else {
            set({
              platformModels: available.data.platform.map((model) => ({
                id: Number(model.id),
                modelIdentifier: String(model.model_identifier ?? ''),
                label: String(model.label ?? model.model_identifier ?? ''),
                provider: String(model.provider ?? ''),
                icon: typeof model.icon === 'string' && model.icon ? model.icon : undefined,
                isDefault: Boolean(model.is_default),
                inputPrice: Number(model.input_price ?? 0),
                outputPrice: Number(model.output_price ?? 0),
              })),
            })
          }
        } catch (error) {
          set({
            platformModels: [],
            syncError: error instanceof Error ? error.message : String(error),
          })
        }

        try {
          const result = await fetchProviders()
          if (result.status !== 200 || !Array.isArray(result.data)) {
            set({ syncStatus: 'offline', syncError: result.info })
            return
          }

          const keysStatus: Record<string, { count: number; preview: string }> =
            (await window.modelKeys?.status().catch(() => ({}))) ?? {}
          const providers: UserModelProvider[] = []
          for (const provider of result.data) {
            const keys = (keysStatus[String(provider.id)]?.count ?? 0) > 0
              ? await readLocalKeys(provider.id)
              : []
            providers.push(
              fromApi(provider, keys, get().defaultModelByProvider[String(provider.id)]),
            )
          }

          set({ providers, syncStatus: 'ready' })
        } catch (error) {
          set({
            syncStatus: 'offline',
            syncError: error instanceof Error ? error.message : String(error),
          })
        }
      },

      /*
       * 新建供应商：只认服务端的结果。
       *
       * 以前接口失败也往本地塞一份，界面上看起来保存成功，重启或换设备就没了。
       * 现在失败直接抛出去，由表单把原因显示给用户。
       */
      addProvider: async (input) => {
        if (!getClientToken()) {
          throw new Error('未登录，配置无法保存到服务器')
        }

        const result = await createProvider({
          name: input.name,
          preset_id: input.presetId,
          format: fromProtocol(input.protocol),
          base_url: input.baseUrl,
          // 首次填写的请求头/兼容选项也要发，不然保存完同步回来就没了
          headers: input.headers,
          compat: input.compat,
          models: input.models.map((model) => ({
            model_identifier: model.name,
            display_name: model.displayName?.trim() || model.name,
          })),
        })

        if (result.status !== 200) {
          throw new Error(result.info || '保存失败')
        }

        let provider = result.data
        /*
         * 同地址+格式已有供应商时后端会复用它，但复用分支不写 headers/compat。
         * 返回值和填写的不一致就再调一次更新接口补上，不能假装存上了。
         */
        const headersDiffer =
          JSON.stringify(provider.headers ?? []) !== JSON.stringify(input.headers ?? [])
        const compatDiffer =
          JSON.stringify(provider.compat ?? {}) !== JSON.stringify(input.compat ?? {})
        if (headersDiffer || compatDiffer) {
          const patched = await updateProvider(provider.id, {
            headers: input.headers,
            compat: input.compat,
          })
          assertApiOk(patched, '请求头/兼容选项保存失败')
          provider = patched.data
        }

        // Key 只写本机，不进服务端；写不进去要当场报错，不能悄悄丢掉
        assertKeysSaved(await writeLocalKeys(provider.id, input.apiKeys))

        // 新建时模型按填写顺序创建，第一条（星标的）就是默认，记下它的服务端 id
        const firstModel = provider.models.find(
          (model) => model.model_identifier === input.models[0]?.name,
        )
        const mapped = fromApi(provider, input.apiKeys, firstModel?.id)
        set((state) => ({
          // 复用已有供应商时别在列表里塞第二份
          providers: [
            ...state.providers.filter((item) => item.remoteId !== provider.id),
            mapped,
          ],
          defaultModelByProvider: firstModel
            ? { ...state.defaultModelByProvider, [String(provider.id)]: firstModel.id }
            : state.defaultModelByProvider,
        }))
        return mapped
      },

      updateProvider: async (id, patch) => {
        const current = get().providers.find((item) => item.id === id)
        if (!current) return

        /*
         * 先更新本地让界面立刻有反馈，接口失败再把本地回滚并抛错。
         * 不回滚等于界面上是新配置、服务器上还是旧的，下次同步才发现对不上。
         */
        const rollback = () => {
          set((state) => ({
            providers: state.providers.map((item) => (item.id === id ? current : item)),
          }))
        }

        set((state) => ({
          providers: state.providers.map((item) =>
            item.id === id ? { ...item, ...patch, updatedAt: Date.now() } : item,
          ),
        }))

        if (!current.remoteId) {
          rollback()
          throw new Error('这条配置还没保存到服务器，先重新添加一次')
        }
        if (!getClientToken()) {
          rollback()
          throw new Error('未登录，改动无法保存到服务器')
        }

        try {
          assertApiOk(
            await updateProvider(current.remoteId, {
              name: patch.name,
              format: patch.protocol ? fromProtocol(patch.protocol) : undefined,
              base_url: patch.baseUrl,
              headers: patch.headers,
              compat: patch.compat,
            }),
            '保存失败',
          )

          // Key 变化只落本机
          if (patch.apiKeys) {
            assertKeysSaved(await writeLocalKeys(current.remoteId, patch.apiKeys))
          }

          // 模型增删改：按名字 diff，新增的调接口、改名的同步、删掉的删接口
          if (patch.models) {
            const previous = new Map(current.models.map((model) => [model.name, model]))
            const nextNames = new Set(patch.models.map((model) => model.name))
            const remoteIdByName = new Map<string, number>()

            for (const model of patch.models) {
              const existing = previous.get(model.name)
              if (!existing) {
                const created = await createModel(current.remoteId, {
                  model_identifier: model.name,
                  // 展示名和请求用的模型标识分开，用户可以填中文名
                  display_name: model.displayName?.trim() || model.name,
                })
                assertApiOk(created, `模型「${model.name}」保存失败`)
                if (created.data?.id) remoteIdByName.set(model.name, created.data.id)
                continue
              }
              const nextDisplay = model.displayName?.trim() || model.name
              const prevDisplay = existing.displayName?.trim() || existing.name
              const remoteModelId = existing.remoteModelId ?? current.modelIds?.[model.name]
              if (remoteModelId) remoteIdByName.set(model.name, remoteModelId)
              if (nextDisplay !== prevDisplay) {
                if (!remoteModelId) {
                  throw new Error(`模型「${model.name}」缺少服务端 id，展示名无法保存`)
                }
                assertApiOk(
                  await updateModel(remoteModelId, { display_name: nextDisplay }),
                  `模型「${model.name}」保存失败`,
                )
              }
            }
            for (const [name, existing] of previous) {
              if (!nextNames.has(name)) {
                const remoteModelId = existing.remoteModelId ?? current.modelIds?.[name]
                if (remoteModelId) {
                  assertApiOk(await deleteModel(remoteModelId), `模型「${name}」删除失败`)
                }
              }
            }

            /*
             * 星标默认：第一条变了（点星标调序、删掉原默认、新模型排第一）
             * 就把新的第一条写成服务端用户级默认，并记在本机，
             * 同步后仍排第一。后端没有排序字段，光调本地顺序存不下。
             */
            const nextFirst = patch.models[0]
            if (nextFirst && nextFirst.name !== current.models[0]?.name) {
              const defaultId = remoteIdByName.get(nextFirst.name)
              if (!defaultId) {
                throw new Error(`默认模型「${nextFirst.name}」缺少服务端 id，无法设为默认`)
              }
              assertApiOk(await setDefaultUserModel(defaultId), '默认模型保存失败')
              set((state) => ({
                defaultModelByProvider: {
                  ...state.defaultModelByProvider,
                  [String(current.remoteId)]: defaultId,
                },
              }))
            } else if (nextFirst) {
              // 第一条没变也把记录补齐，老数据同步后别再回退到 id 顺序
              const defaultId = remoteIdByName.get(nextFirst.name)
              if (defaultId) {
                set((state) => ({
                  defaultModelByProvider: {
                    ...state.defaultModelByProvider,
                    [String(current.remoteId)]: defaultId,
                  },
                }))
              }
            }
          }
        } catch (error) {
          rollback()
          set({ syncError: error instanceof Error ? error.message : String(error) })
          // 部分接口可能已经成功，拉一次服务端真值，避免本地回滚和服务端对不上
          void get().syncFromServer()
          throw error
        }

        /*
         * 模型增删之后，模型行的服务端 id 变了。
         * 本地 modelIds 不刷新的话，聊天时查不到 remoteModelId，
         * 请求里就缺模型行 id，Key 传过去也用不上——用户看到的就是「没填 Key」。
         */
        if (patch.models) {
          void get().syncFromServer()
        }
      },

      /* 删除以服务端为准：接口失败就抛出去，本地不动 */
      removeProvider: async (id) => {
        const current = get().providers.find((item) => item.id === id)
        if (!current) return

        if (current.remoteId) {
          if (!getClientToken()) throw new Error('未登录，无法删除服务器上的配置')
          const result = await deleteProvider(current.remoteId)
          if (result && result.status !== 200) {
            throw new Error(result.info || '删除失败')
          }
          await writeLocalKeys(current.remoteId, [])
        }

        set((state) => {
          const defaultModelByProvider = { ...state.defaultModelByProvider }
          if (current.remoteId) delete defaultModelByProvider[String(current.remoteId)]
          return {
            providers: state.providers.filter((item) => item.id !== id),
            defaultModelByProvider,
            conversationModels: Object.fromEntries(
              Object.entries(state.conversationModels).filter(
                ([, selection]) => !selection.id.startsWith(`${id}::`),
              ),
            ),
          }
        })
      },

      /* 新建自定义模型：同样只认服务端结果，失败直接抛 */
      addCustomModel: async (input) => {
        const now = Date.now()
        const local: CustomModelEntry = { ...input, id: createId(), createdAt: now, updatedAt: now }

        if (!getClientToken()) {
          throw new Error('未登录，配置无法保存到服务器')
        }

        {
          // 自定义模型 = 隐式供应商（一个地址）+ 一个模型
          const result = await createProvider({
            name: input.displayName?.trim() || input.modelId,
            format: input.format,
            base_url: input.baseUrl,
            full_url: input.fullUrl,
            models: [{ model_identifier: input.modelId, display_name: input.displayName }],
          })

          if (result.status !== 200) throw new Error(result.info || '保存失败')

          let provider = result.data
          /*
           * 同地址+格式已有供应商时后端复用它，复用分支不写 full_url。
           * 和填写的不一致就补调更新接口，不能假装存上了。
           */
          if (Boolean(provider.full_url) !== Boolean(input.fullUrl)) {
            const patched = await updateProvider(provider.id, { full_url: input.fullUrl })
            assertApiOk(patched, '完整 URL 设置保存失败')
            provider = patched.data
          }
          assertKeysSaved(await writeLocalKeys(provider.id, [input.apiKey]))

          /*
           * 高级参数挂在模型行上，创建后再补一次。
           * 按模型标识找行：复用已有供应商时 models[0] 是别人的旧模型，
           * 拿它补参数会把旧模型改掉、新条目还指向旧行。
           */
          const modelRow = provider.models.find(
            (model) => model.model_identifier === input.modelId,
          )
          if (!modelRow) {
            throw new Error('模型已提交但服务端没有返回这一行，请刷新后确认')
          }
          assertApiOk(
            await updateModel(modelRow.id, {
              display_name: input.displayName,
              series: input.series,
              context_input: input.contextInput,
              context_output: input.contextOutput,
              tool_rounds: input.toolRounds,
              vision: input.vision,
              thinking_param: input.thinkingParam,
              thinking_values: input.thinkingValues,
              temperature: input.temperature,
              top_p: input.topP,
              top_k: input.topK,
            }),
            '模型参数保存失败',
          )

          const entry: CustomModelEntry = {
            ...local,
            remoteId: modelRow?.id,
            providerRemoteId: provider.id,
          }
          set((state) => ({ customModels: [...state.customModels, entry] }))
          return entry
        }
      },

      updateCustomModel: async (id, patch) => {
        const current = get().customModels.find((item) => item.id === id)
        if (!current) return

        const rollback = () => {
          set((state) => ({
            customModels: state.customModels.map((item) => (item.id === id ? current : item)),
          }))
        }

        set((state) => ({
          customModels: state.customModels.map((item) =>
            item.id === id ? { ...item, ...patch, updatedAt: Date.now() } : item,
          ),
        }))

        if (!current.remoteId) {
          rollback()
          throw new Error('这条模型还没保存到服务器')
        }
        if (!getClientToken()) {
          rollback()
          throw new Error('未登录，改动无法保存到服务器')
        }

        try {
          /*
           * 地址/格式/完整 URL 挂在隐式供应商上，模型 ID 挂在模型行上，
           * 两边都要发。以前只发高级参数，改了地址界面上像改了、服务端还是旧的。
           * 后端核对：更新供应商收 format/base_url/full_url，
           * 更新模型收 model_identifier，都能改。
           */
          const providerPatch: {
            format?: ApiFormat
            base_url?: string
            full_url?: boolean
          } = {}
          if (patch.format !== undefined && patch.format !== current.format) {
            providerPatch.format = patch.format
          }
          if (patch.baseUrl !== undefined && patch.baseUrl !== current.baseUrl) {
            providerPatch.base_url = patch.baseUrl
          }
          if (patch.fullUrl !== undefined && patch.fullUrl !== current.fullUrl) {
            providerPatch.full_url = patch.fullUrl
          }
          if (Object.keys(providerPatch).length > 0 && !current.providerRemoteId) {
            throw new Error('这条模型缺少供应商信息，地址/格式无法保存到服务器')
          }

          assertApiOk(
            await updateModel(current.remoteId, {
              model_identifier: patch.modelId,
              display_name: patch.displayName,
              series: patch.series,
              context_input: patch.contextInput,
              context_output: patch.contextOutput,
              tool_rounds: patch.toolRounds,
              vision: patch.vision,
              thinking_param: patch.thinkingParam,
              thinking_values: patch.thinkingValues,
              temperature: patch.temperature,
              top_p: patch.topP,
              top_k: patch.topK,
            }),
            '保存失败',
          )

          if (Object.keys(providerPatch).length > 0 && current.providerRemoteId) {
            const patched = await updateProvider(current.providerRemoteId, providerPatch)
            if (patched.status !== 200) {
              // 供应商没改成，把刚改的模型 ID 尽量改回去，别留一半新一半旧
              if (patch.modelId && patch.modelId !== current.modelId) {
                await updateModel(current.remoteId, {
                  model_identifier: current.modelId,
                }).catch(() => undefined)
              }
              throw new Error(patched.info || '地址/格式保存失败')
            }
          }

          if (patch.apiKey && current.providerRemoteId) {
            assertKeysSaved(
              await writeLocalKeys(current.providerRemoteId, [patch.apiKey]),
            )
          }
          // 供应商列表里的地址/格式同步成新值，别等下次打开面板才对上
          if (Object.keys(providerPatch).length > 0) {
            void get().syncFromServer()
          }
        } catch (error) {
          rollback()
          set({ syncError: error instanceof Error ? error.message : String(error) })
          throw error
        }
      },

      /* 删除以服务端为准：接口失败就抛出去，本地不动 */
      removeCustomModel: async (id) => {
        const current = get().customModels.find((item) => item.id === id)
        if (!current) return

        let deletedProviderId: number | undefined
        if (current.remoteId) {
          if (!getClientToken()) throw new Error('未登录，无法删除服务器上的配置')

          /*
           * 自定义模型底下是隐式供应商。只删模型行会留一个空供应商，
           * 同步后在「已接入」里冒出来。先查服务端这个供应商下还有几个模型：
           * 只剩这一条就连供应商一起删（后端级联删模型和覆盖项）；
           * 还有别的模型（同地址复用过）就只删这一条，别误删别人的。
           */
          let providerModelCount: number | null = null
          if (current.providerRemoteId) {
            const listed = await fetchProviders()
            if (listed.status !== 200 || !Array.isArray(listed.data)) {
              throw new Error(listed.info || '无法确认这个模型所在的供应商，未删除')
            }
            const owner = listed.data.find((item) => item.id === current.providerRemoteId)
            providerModelCount = owner ? owner.models.length : 0
          }

          if (current.providerRemoteId && providerModelCount !== null && providerModelCount <= 1) {
            const result = await deleteProvider(current.providerRemoteId)
            if (result && result.status !== 200) {
              throw new Error(result.info || '删除失败')
            }
            deletedProviderId = current.providerRemoteId
            await writeLocalKeys(current.providerRemoteId, [])
          } else {
            const result = await deleteModel(current.remoteId)
            if (result && result.status !== 200) {
              // 服务端已经没有这一行了，本地幽灵条目直接清掉，别让用户删不掉
              if (!(result.info || '').includes('不存在')) {
                throw new Error(result.info || '删除失败')
              }
            }
          }
        }

        set((state) => {
          const defaultModelByProvider = { ...state.defaultModelByProvider }
          if (deletedProviderId) delete defaultModelByProvider[String(deletedProviderId)]
          return {
            customModels: state.customModels.filter((item) => item.id !== id),
            providers: deletedProviderId
              ? state.providers.filter((item) => item.remoteId !== deletedProviderId)
              : state.providers,
            defaultModelByProvider,
            conversationModels: Object.fromEntries(
              Object.entries(state.conversationModels).filter(
                ([, selection]) =>
                  !(selection.kind === 'custom' && selection.id === id) &&
                  !(
                    deletedProviderId &&
                    selection.id.startsWith(`${deletedProviderId}::`)
                  ),
              ),
            ),
          }
        })
      },

      setConversationModel: async (key, selection) => {
        if (!key) return
        const previous = get().conversationModels[key]
        const rollback = () => {
          set((state) => {
            const next = { ...state.conversationModels }
            if (previous) next[key] = previous
            else delete next[key]
            return { conversationModels: next }
          })
        }

        set((state) => {
          const next = { ...state.conversationModels }
          if (selection) next[key] = selection
          else delete next[key]
          return { conversationModels: next }
        })

        // 会话成员级覆盖：把选择同步到服务端（同时会写一条切换提示）
        const agentId = selection?.agentId ?? previous?.agentId
        if (!agentId) return

        const uuid = key.includes('-') ? key : ''
        // 还没建会话（`agent:5` 这种键）没有服务端覆盖可写，只留在本地
        if (!uuid) return
        if (!getClientToken()) {
          rollback()
          throw new Error('未登录，模型选择无法同步到服务器')
        }

        const payload = !selection
          ? ({ kind: 'default' } as const)
          : selection.kind === 'platform'
            ? ({ kind: 'platform', id: Number(selection.remoteModelId ?? selection.id) } as const)
            : ({ kind: 'user', id: Number(selection.remoteModelId ?? 0) } as const)

        const result = await setConversationMemberModel(uuid, agentId, payload)
        if (result && result.status !== 200) {
          rollback()
          throw new Error(result.info || '切换模型失败')
        }
      },

      /*
       * 群聊给单个成员设模型。
       *
       * 存在 `${uuid}::${agentId}` 这个键上，和 1v1 的整会话选择分开：
       * 群里 A 换成自建模型，B 继续用平台模型。
       */
      setMemberModel: async (conversationUuid, agentId, selection) => {
        if (!conversationUuid || agentId <= 0) return
        const key = `${conversationUuid}::${agentId}`
        const previous = get().conversationModels[key]
        const rollback = () => {
          set((state) => {
            const next = { ...state.conversationModels }
            if (previous) next[key] = previous
            else delete next[key]
            return { conversationModels: next }
          })
        }

        set((state) => {
          const next = { ...state.conversationModels }
          if (selection) next[key] = { ...selection, agentId }
          else delete next[key]
          return { conversationModels: next }
        })

        if (!getClientToken()) {
          rollback()
          throw new Error('未登录，模型选择无法同步到服务器')
        }

        const payload = !selection
          ? ({ kind: 'default' } as const)
          : selection.kind === 'platform'
            ? ({ kind: 'platform', id: Number(selection.remoteModelId ?? selection.id) } as const)
            : ({ kind: 'user', id: Number(selection.remoteModelId ?? 0) } as const)

        const result = await setConversationMemberModel(conversationUuid, agentId, payload)
        if (result && result.status !== 200) {
          rollback()
          throw new Error(result.info || '切换模型失败')
        }
      },
    }),
    {
      name: 'app:model-providers',
      version: 3,
      /*
       * 老版本把平台清单缓存在本地，升级后必须丢掉：
       * 那份清单是「后台当时开了哪些」，不是现在的。
       */
      migrate: (persisted) => {
        const state = (persisted ?? {}) as Record<string, unknown>
        delete state.platformModels
        return state
      },
      // Key 不落 localStorage：只缓存配置，换设备由服务端恢复
      partialize: (state) => ({
        providers: state.providers.map((provider) => ({ ...provider, apiKeys: [] })),
        customModels: state.customModels.map((model) => ({ ...model, apiKey: '' })),
        conversationModels: state.conversationModels,
        defaultModelByProvider: state.defaultModelByProvider,
        // 平台清单不落本地：它由后台控制可见性，缓存会导致关掉的模型还在显示
      }),
    },
  ),
)

/** 用户接入的供应商列表 */
export function useUserProviders(): UserModelProvider[] {
  return useModelStore((state) => state.providers)
}

/** 平台模型清单（服务端下发） */
export function usePlatformModels(): PlatformPickerModel[] {
  return useModelStore((state) => state.platformModels)
}

/** 用户自定义的单模型条目 */
export function useCustomModels(): CustomModelEntry[] {
  return useModelStore((state) => state.customModels)
}

/** 某个会话当前选中的模型（未选时返回 undefined，表示用角色默认模型） */
export function useConversationModel(key: string): ModelSelection | undefined {
  return useModelStore((state) => (key ? state.conversationModels[key] : undefined))
}

/** 会话选择模型的键：优先会话 uuid，没有会话时退回角色 id */
export function conversationModelKey(conversationId?: string, agentId?: number): string {
  if (conversationId) return conversationId
  if (agentId) return `agent:${agentId}`
  return ''
}

/**
 * 把「会话里选中的模型」还原成「服务端模型行 id + 供应商 id + 本机 Key」。
 *
 * 会话里存的只是一个选择快照。历史版本或跨设备恢复时，
 * 快照里可能缺 remoteModelId / providerRemoteId，直接拿去查 Key 会查不到，
 * 服务端就只能报「本设备还没有填这个模型的 Key」——用户明明填了。
 * 所以这里按 id 回查本地清单补齐，并给 Key 留两条兜底路。
 */
async function resolveUserModelTarget(selection: ModelSelection): Promise<{
  modelId: number
  providerRemoteId: number
  keys: string[]
} | null> {
  const state = useModelStore.getState()
  let modelId = selection.remoteModelId
  let providerRemoteId = selection.providerRemoteId
  let inlineKey = ''

  if (selection.kind === 'custom') {
    const entry = state.customModels.find((item) => item.id === selection.id)
    if (entry) {
      modelId ??= entry.remoteId
      providerRemoteId ??= entry.providerRemoteId
      inlineKey = entry.apiKey ?? ''
    }
  }

  // 自建供应商的模型，id 形如 `providerId::模型名`
  if (selection.kind === 'own' && selection.id.includes('::')) {
    const [providerId, modelName] = selection.id.split('::')
    const provider = state.providers.find((item) => item.id === providerId)
    if (provider) {
      modelId ??= provider.modelIds?.[modelName]
      providerRemoteId ??= provider.remoteId
    }
  }

  const readKeys = async (id?: number): Promise<string[]> => {
    if (!id) return []
    try {
      return (await window.modelKeys?.get(id)) ?? []
    } catch {
      return []
    }
  }

  /*
   * 模型名。注意用 label，不是 sublabel：
   * sublabel 是「供应商名 · 我的 Key」这种说明文字，拿去比对模型名永远对不上。
   */
  const modelName = (selection.label ?? '').trim()
  let keys = await readKeys(providerRemoteId)

  /*
   * 兜底一：按模型名在供应商清单里重找。
   *
   * 这里必须覆盖 providerRemoteId，不能只补空值：同一个模型名下可能有两个供应商
   * （比如建过两次），Key 只挂在其中一个上。选中的那个没有 Key，另一个有，
   * 就得用另一个的 id 去发，否则服务端拿到空 Key，报「没填」。
   */
  if (keys.length === 0 && modelName) {
    for (const provider of state.providers) {
      if (!provider.models.some((item) => item.name === modelName)) continue
      const candidate = await readKeys(provider.remoteId)
      if (candidate.length === 0) continue
      keys = candidate
      if (provider.remoteId) providerRemoteId = provider.remoteId
      modelId ??= provider.modelIds?.[modelName]
      break
    }
  }

  // 兜底二：表单里刚填、还没落盘的 Key
  if (keys.length === 0 && inlineKey.trim()) keys = [inlineKey.trim()]

  if (!modelId || !providerRemoteId) return null
  return { modelId, providerRemoteId, keys }
}

/**
 * 群聊用：把这个群里每个成员选的自建模型与 Key 都带上。
 *
 * 群聊每轮谁发言由服务端决定，客户端猜不到，所以按成员各带一份，
 * 服务端只取本轮发言人那一份。取不到就按平台模型走，不做跨成员兜底。
 */
export async function buildChatUserModels(
  conversationKey: string,
  /** 只保留这个成员的条目；1v1 传当前成员，避免带上别人的 Key 让服务端对不上号 */
  onlyAgentId?: number,
): Promise<Array<{ agent_id: number; model_id: number; api_keys: string[] }>> {
  if (!conversationKey) return []

  const state = useModelStore.getState()
  const entries: Array<{ agent_id: number; model_id: number; api_keys: string[] }> = []

  for (const [key, selection] of Object.entries(state.conversationModels)) {
    if (!key.startsWith(`${conversationKey}::`)) continue
    const agentId = Number(key.split('::')[1] ?? 0)
    if (!agentId || selection.kind === 'platform') continue
    if (onlyAgentId && agentId !== onlyAgentId) continue

    const target = await resolveUserModelTarget(selection)
    if (!target) continue

    entries.push({
      agent_id: agentId,
      model_id: target.modelId,
      api_keys: target.keys,
    })
  }

  return entries
}

/**
 * 1v1 用：拼本轮请求要带的 user_model。
 *
 * 只有选了自建模型才带；Key 从本机加密存储里读，随请求发一次、服务端用完即弃。
 * 本机没填 Key 也照样发（不带 Key），让服务端明确报「请补充 Key」——
 * 静默退回平台模型会让用户以为在用自己 Key，实际在扣积分。
 */
export async function buildChatUserModel(
  key: string,
  agentId: number,
): Promise<{ agent_id: number; model_id: number; api_keys: string[] } | undefined> {
  if (!key || agentId <= 0) return undefined

  // 群聊按成员各自的选择；1v1 用整会话的选择
  const state = useModelStore.getState()

  /*
   * 选择是按「会话 / 成员」分开存的，键可能写成会话 uuid、`uuid::agentId`，
   * 也可能是 `agent:agentId`（选模型时会话 uuid 还没生成）。挨个试，
   * 试不到再退一步：这个成员只有一个非平台选择时，那就是它。
   * 键对不上就等于没选模型，Key 根本不会发出去，服务端只能报「没填 Key」。
   */
  let selection =
    state.conversationModels[`${key}::${agentId}`] ??
    state.conversationModels[key] ??
    state.conversationModels[`agent:${agentId}`]

  if (!selection) {
    const candidates = Object.entries(state.conversationModels).filter(
      ([entryKey, entry]) =>
        entry.kind !== 'platform' &&
        (entryKey.endsWith(`::${agentId}`) || entryKey === key),
    )
    if (candidates.length === 1) selection = candidates[0][1]
  }

  const target = selection && selection.kind !== 'platform'
    ? await resolveUserModelTarget(selection)
    : null

  // 临时诊断：把解析结果写进 runtime-diagnostics.log
  try {
    window.ipcRenderer?.send?.('client-chat-timing', {
      stage: 'user_model_resolve',
      ms: 0,
      conversationKey: key,
      agentId,
      selectionFound: Boolean(selection),
      selectionKind: selection?.kind ?? null,
      hasTarget: Boolean(target),
      modelId: target?.modelId ?? null,
      providerRemoteId: target?.providerRemoteId ?? null,
      keyCount: target?.keys.length ?? 0,
      selectionKeys: Object.keys(state.conversationModels).slice(0, 8),
    })
  } catch {
    /* 诊断失败不影响发消息 */
  }

  if (!target) return undefined

  return {
    agent_id: agentId,
    model_id: target.modelId,
    api_keys: target.keys,
  }
}
