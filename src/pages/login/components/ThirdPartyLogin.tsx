import { OAUTH_PROVIDERS } from '../data'
import type { FormCallbacks } from './types'

interface Props {
  callbacks: FormCallbacks
  disabled?: boolean
}

/** 第三方登录入口（Google OAuth 2.0） */
export default function ThirdPartyLogin({ callbacks, disabled }: Props) {
  return (
    <div className="mt-7">
      <div className="flex items-center gap-3">
        <span className="h-px flex-1 bg-(--color-border)" />
        <span className="text-xs text-(--color-text-secondary)">其他登录方式</span>
        <span className="h-px flex-1 bg-(--color-border)" />
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3">
        {OAUTH_PROVIDERS.map((provider) => {
          const Icon = provider.icon
          return (
            <button
              key={provider.id}
              type="button"
              disabled={disabled}
              onClick={() => callbacks.onOAuthStart(provider.id)}
              className="flex h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-(--color-border)/80 bg-(--color-bg-secondary) text-sm font-medium text-(--color-text-primary) transition-colors hover:border-(--color-accent)/50 hover:bg-(--color-surface-muted)/70 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Icon className="size-4.5" style={{ color: provider.color }} />
              {provider.name}
            </button>
          )
        })}
      </div>
    </div>
  )
}
