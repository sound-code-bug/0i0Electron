# axios 网络请求工具库

基于 axios 的统一网络请求封装，适用于 Vite + React + TypeScript 项目。

```
src/utils/request/
├── index.ts          # 入口：axios 实例、request / get / post / put / patch / delete / upload / download
├── types.ts          # 类型定义（统一响应结构、扩展请求配置）
├── config.ts         # 全局配置（baseURL / timeout / 策略，支持环境变量与环境切换）
├── error.ts          # 统一错误对象 RequestError + 错误分类 ErrorKind + 默认文案
├── token.ts          # Token 存取（localStorage，降级内存）
├── reporter.ts       # 错误日志上报（短窗口去重）
├── cancel.ts         # 待处理请求管理（重复请求拦截 / 统一取消）
└── interceptors.ts   # 请求 / 响应拦截器（纯函数，可独立单测）
```

## 一、基础配置

### 环境变量（Vite 原生支持，无需代码改动）

在项目根目录新建 `.env.development`、`.env.production` 等文件：

```bash
# .env.development
VITE_API_BASE_URL=/api
VITE_REQUEST_TIMEOUT=15000
```

```bash
# .env.production
VITE_API_BASE_URL=https://api.example.com
```

> 优先级：环境变量 > 默认值（`/api`、15 秒）。变量类型已在 `src/vite-env.d.ts` 声明。

### 运行时动态切换

```ts
import { setBaseURL, setRequestConfig, getRequestConfig } from '@/utils/request'

setBaseURL('https://dev-api.example.com')
setRequestConfig({ timeout: 30000, duplicateStrategy: 'ignore' })
```

## 二、基本用法

```ts
import { get, post, put, del } from '@/utils/request'

interface UserInfo {
  id: number
  nickname: string
}

// GET —— 泛型 T 为成功响应 data 的类型
const user = await get<UserInfo>('/user/profile', { page: 1, ids: [1, 2, 3] })

// POST / PUT / DELETE
await post('/user/update', { nickname: '新名字' })
await put('/user/avatar', { url: 'https://cdn/x.png' })
await del('/user/1')
```

### 统一响应结构约定

后端需返回标准包装结构（`code === 0` 为成功，拦截器自动提取 `data`）：

```json
{ "code": 0, "message": "ok", "data": { "id": 1 } }
```

- 非标准结构（无 `code` 字段）→ 原样返回整个响应体
- 业务错误（`code !== 0`）→ 抛出 `RequestError`，`kind = ErrorKind.Business`，可读取 `error.data` 做表单回显

### 自定义成功码

```ts
await get('/order', undefined, { successCodes: [0, 200] })
```

## 三、扩展配置项（RequestExtendConfig）

所有方法接受额外的业务配置：

```ts
import type { ApiRequestConfig } from '@/utils/request'

const config: ApiRequestConfig = {
  skipAuth: true,        // 跳过自动注入 Authorization
  rawResponse: true,     // 返回原始 AxiosResponse（下载等场景）
  skipErrorToast: true,  // 不触发全局错误提示（业务自行提示）
  skipReport: true,      // 不上报错误日志
  retry: 2,              // 网络错误/超时/5xx 重试 2 次（指数退避）
  repeatable: true,      // 允许并发重复请求（跳过重复拦截）
  requestId: 'load-user',// 请求标识，用于定向取消
  requestKey: 'custom',  // 自定义重复请求指纹 key
}
```

## 四、拦截器行为

### 请求拦截器（发送前）

1. 注入 `X-Request-At` 时间戳（日志排查）
2. 注入 `Authorization: Bearer <token>`
3. 参数序列化：数组展开为重复 key（`ids=1&ids=2`）、过滤空值
4. 重复请求拦截 + 登记待处理请求

### 响应拦截器（返回后）

| 场景 | 处理 |
| --- | --- |
| HTTP 200 + code=0 | 提取 data 返回 |
| HTTP 200 + code≠0 | 抛 `RequestError`（Business） |
| 401 | 自动调用已注册的 token 刷新器并重放原请求；刷新失败后清除 token + 触发 `onUnauthorized` |
| 403 | 错误提示「权限不足，无法执行此操作」 |
| 404 | 错误提示「请求的资源不存在」 |
| 5xx | 错误提示「服务器开小差了，请稍后重试」 |
| 超时 / 断网 | 分别提示「请求超时 / 网络异常」 |
| 取消 / 重复请求 | 静默处理（不提示、不上报） |

### 401 登录跳转定制

工具库不依赖路由库。默认在浏览器环境 `window.location.href = '/login'`；
若使用 `react-router`，可在入口注入：

```ts
import { onUnauthorized } from '@/utils/request'
import { useNavigate } from 'react-router-dom'

function AuthBoundary() {
  const navigate = useNavigate()
  useEffect(() => onUnauthorized(() => navigate('/login', { replace: true })), [navigate])
  return null
}
```

### 401 自动刷新 token

在 API 初始化处注册刷新实现。多个并发 401 会共享同一个刷新 Promise，并各自使用新 token 重放一次原请求：

```ts
import { setTokenRefreshHandler } from '@/utils/request'

setTokenRefreshHandler(async () => {
  const result = await refreshApi()
  if (!result.token) return null
  setToken(result.token)
  return result.token
})
```

刷新请求自身应配置 `_skipAuthRefresh: true`，避免刷新接口返回 401 时递归调用刷新逻辑。

客户端 API 还注册了 `setTokenFreshnessHandler()`：access token 到期前 5 分钟会
主动续签，正常 Axios 请求和 SSE/fetch 请求都会先检查。网络异常、5xx 或限流
只保留会话并稍后重试；只有 refresh token 明确失效或账号停用时才触发登出。

### 全局错误提示定制

默认 `console.warn`，接入 UI toast：

```ts
import { setErrorNotifier } from '@/utils/request'

setErrorNotifier((message, error) => {
  // 例如调用项目内 toast 组件
  showToast(message)
})
```

## 五、错误处理

统一抛出 `RequestError`：

```ts
import { get, ErrorKind, isRequestError, type RequestError } from '@/utils/request'

try {
  const data = await get('/x')
} catch (error) {
  if (isRequestError(error)) {
    switch (error.kind) {
      case ErrorKind.Unauthorized: // 已自动跳转登录页
        break
      case ErrorKind.Business:
        console.log(error.code, error.data) // 业务错误码 + 业务数据
        break
      default:
        console.error(error.message)
    }
  }
}
```

### 错误上报

默认 `console.error` 并做 10 秒窗口去重；接入监控平台：

```ts
import { setErrorReporter } from '@/utils/request'

setErrorReporter((info) => {
  // info: { kind, url, method, status, message, requestId, at }
  // 例如：sentry.captureMessage(info.message, { extra: info })
})
```

## 六、Token 管理

```ts
import { setToken, getToken, clearToken, setTokenKey } from '@/utils/request'

setTokenKey('auth:token')   // 自定义存储键（默认 auth:token）
setToken('xxx.yyy.zzz')     // 登录成功后写入
clearToken()                // 退出登录时清除
```

## 七、重复请求拦截与取消

- 默认策略 `cancel-new`：同一 key（method + url + params + data）并发时，后发起的请求直接拦截，抛出 `ErrorKind.Duplicate`
- `cancel-old`：后发起的替换先发起的（取消旧的）
- `ignore`：不拦截

```ts
import { cancelAll, cancelRequest } from '@/utils/request'

const p = get('/slow', undefined, { requestId: 'loading' })
cancelRequest('loading')   // 定向取消
cancelAll()                // 取消全部
```

> 内部使用 `AbortController`（axios 1.x 推荐），也兼容外部传入 `signal`。

## 八、文件上传 / 下载

```ts
import { upload, download } from '@/utils/request'

// 上传：自动构造 FormData
await upload('/file/upload', file, {
  fieldName: 'file',
  formData: { scene: 'avatar' },
  onProgress: (percent) => console.log(percent),
})

// 下载：Blob 流式保存，自动解析 Content-Disposition 文件名
await download('/file/export', { type: 'story' }, {
  fileName: '导出.txt',   // 可选，缺省时从响应头解析
  onProgress: (percent) => console.log(percent),
})
```

## 九、直接使用实例

```ts
import { http } from '@/utils/request'

const res = await http.get('/path') // 同样走完整拦截器链路
```

## 十、测试

```bash
npx vitest run test/request.test.ts   # 工具库单测（28 例）
```

覆盖：基础配置、token/时间戳注入、参数序列化、成功解包、业务错误、401/403/404/500/网络/超时分类、重复请求拦截、统一与定向取消、全部方法封装、失败重试、错误上报去重。

## 参数速查

| 方法 | 签名 |
| --- | --- |
| `request<T>` | `(config: ApiRequestConfig) => Promise<T>` |
| `get<T>` | `(url, params?, config?) => Promise<T>` |
| `post<T>` | `(url, data?, config?) => Promise<T>` |
| `put<T>` | `(url, data?, config?) => Promise<T>` |
| `patch<T>` | `(url, data?, config?) => Promise<T>` |
| `del<T>` | `(url, config?) => Promise<T>` |
| `upload<T>` | `(url, file, options?) => Promise<T>` |
| `download` | `(url, params?, options?) => Promise<void>` |
