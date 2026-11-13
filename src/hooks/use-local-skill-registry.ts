import { useEffect, useState } from 'react'

import type {
  SkillRegistryChange,
  SkillRegistrySnapshot,
} from '@/types/skill-tools'
import {
  normalizeSkillUserUid,
  setActiveSkillUserUid,
} from '@/services/local-skill-identity'
import { useAuthStore } from '@/stores/authStore'

export function useLocalSkillRegistry() {
  const userUid = useAuthStore(
    (state) => normalizeSkillUserUid(state.userInfo?.uid),
  )
  const [snapshot, setSnapshot] = useState<SkillRegistrySnapshot | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    setActiveSkillUserUid(userUid)
    setSnapshot(null)
    setError('')
    const api = typeof window === 'undefined' ? undefined : window.skillTools
    if (!api?.getRegistry) {
      setError('本地技能注册表仅在桌面客户端可用')
      return
    }
    if (!userUid) return

    let active = true
    void api
      .getRegistry(userUid)
      .then((result) => {
        if (!active) return
        if (result.ok && result.data) {
          setSnapshot(result.data)
          setError('')
        } else {
          setError(result.error || '读取本地技能注册表失败')
        }
      })
      .catch((reason) => {
        if (active) {
          setError(reason instanceof Error ? reason.message : String(reason))
        }
      })

    const unsubscribe = api.onRegistryChanged((change: SkillRegistryChange) => {
      if (!active || change.ownerUid !== userUid) return
      setSnapshot(change)
      setError('')
    })
    return () => {
      active = false
      unsubscribe()
    }
  }, [userUid])

  return { snapshot, error }
}
