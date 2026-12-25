import { uploadClientImage } from '@/services/api/client-upload'

/** 用户自己上传的素材：上传到服务器后把路径记在本机，点击可再次选用 */
export interface MyMaterial {
  id: string
  path: string
  url: string
  name: string
  createdAt: number
}

const STORAGE_KEY = '0i0.user-materials.v1'
const LIMIT = 100

function isMyMaterial(value: unknown): value is MyMaterial {
  if (!value || typeof value !== 'object') return false
  const item = value as MyMaterial
  return (
    typeof item.id === 'string' &&
    typeof item.path === 'string' &&
    item.path.length > 0 &&
    typeof item.name === 'string'
  )
}

export function readMyMaterials(): MyMaterial[] {
  if (typeof window === 'undefined') return []
  try {
    const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || '[]')
    if (!Array.isArray(parsed)) return []
    return parsed.filter(isMyMaterial).slice(0, LIMIT)
  } catch {
    return []
  }
}

function writeMyMaterials(items: MyMaterial[]): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items.slice(0, LIMIT)))
  } catch {
    // 写入失败不影响本次上传，列表仍会显示在当前会话里。
  }
}

export async function uploadMyMaterial(file: File): Promise<MyMaterial> {
  const response = await uploadClientImage(file)
  const path = response.data?.path || response.data?.url
  if (!path) throw new Error('上传接口未返回图片地址')

  const material: MyMaterial = {
    id: `mat-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    path,
    url: response.data?.url || path,
    name: file.name || '未命名素材',
    createdAt: Date.now(),
  }
  writeMyMaterials([material, ...readMyMaterials()])
  return material
}
