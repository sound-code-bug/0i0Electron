import { rmSync } from 'node:fs'
import path from 'node:path'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import pages from 'vite-plugin-pages'
import { electronSimple } from 'vite-plugin-electron/multi-env'
import { notBundle } from 'vite-plugin-electron/plugin'
import pkg from './package.json'

/** Vite 开发服务的唯一配置入口。 */
const APP_CONFIG = {
  server: {
    host: '127.0.0.1',
    port: 5173,
  },
  proxy: {
    apiPath: '/Api',
    apiFallback: 'https://0i0.com.cn:8099/Api',
    attachPath: '/attach',
    attachFallback: 'https://0i0.com.cn',
    websocketTarget: 'wss://0i0.com.cn:8092',
  },
} as const

const external = Object.keys(
  'dependencies' in pkg ? (pkg.dependencies as Record<string, string>) : {},
)
const runtimeWatchRoots = ['agent', 'logs', 'skill', 'soul'].flatMap((name) => {
  const absolute = path.resolve(__dirname, name)
  return [absolute, `${absolute}/**`]
})

function createApiProxy(target: string) {
  return {
    target,
    changeOrigin: true,
    ws: true,
    timeout: 0,
    proxyTimeout: 0,
    rewrite: (requestPath: string) => requestPath.replace(/^\/Api/, ''),
    configure: (proxy: any) => {
      // Apache 会丢弃 chunked 请求体，保留浏览器原始 Content-Length。
      proxy.on('proxyReq', (proxyReq: any, req: any) => {
        const contentLength = req.headers['content-length']
        if (!contentLength) return
        proxyReq.removeHeader('transfer-encoding')
        proxyReq.setHeader('content-length', contentLength)
      })
      proxy.on('proxyRes', (proxyRes: any) => {
        const contentType = String(proxyRes.headers['content-type'] ?? '')
        if (!contentType.includes('text/event-stream')) return
        Object.assign(proxyRes.headers, {
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
          'X-Accel-Buffering': 'no',
          'content-encoding': 'identity',
        })
      })
    },
  }
}

export default defineConfig(({ command, mode }) => {
  rmSync('dist-electron', { recursive: true, force: true })

  const env = loadEnv(mode, __dirname, '')
  const isServe = command === 'serve'
  const isBuild = command === 'build'
  const sourcemap = isServe || !!process.env.VSCODE_DEBUG
  const apiTarget = env.VITE_API_PROXY_TARGET || APP_CONFIG.proxy.apiFallback

  // 页面统一访问同源 /attach，代理目标由环境变量决定。
  const attachTarget = (
    env.VITE_ATTACH_PROXY_TARGET ||
    (env.VITE_ATTACH_BASE_URL && env.VITE_ATTACH_BASE_URL !== '/'
      ? env.VITE_ATTACH_BASE_URL
      : APP_CONFIG.proxy.attachFallback)
  ).replace(/\/$/, '')

  return {
    define: {
      __APP_VERSION__: JSON.stringify(pkg.version),
      __APP_BUILD_DATE__: JSON.stringify(
        new Date().toLocaleDateString('sv-SE'),
      ),
    },
    resolve: {
      alias: { '@': path.join(__dirname, 'src') },
    },
    // 会话页是懒加载路由；提前预构建其中的浏览器依赖，避免首次点击
    // “会话中心”时 Vite 在运行中发现新依赖并触发整页 reload。
    optimizeDeps: {
      include: [
        '@base-ui/react/button',
        'class-variance-authority',
        'react-markdown',
        'rehype-raw',
        'rehype-sanitize',
        'remark-gfm',
      ],
    },
    server: {
      ...APP_CONFIG.server,
      strictPort: true,
      watch: {
        ignored: [
          ...runtimeWatchRoots,
          '**/agent/**',
          '**/logs/**',
          '**/skill/**',
          '**/soul/**',
          '**/dist-electron/**',
        ],
      },
      proxy: {
        [APP_CONFIG.proxy.apiPath]: createApiProxy(apiTarget),
        '/ws': {
          target: APP_CONFIG.proxy.websocketTarget,
          changeOrigin: true,
          ws: true,
        },
        [APP_CONFIG.proxy.attachPath]: {
          target: attachTarget,
          changeOrigin: true,
        },
      },
    },
    plugins: [
      react(),
      tailwindcss(),
      pages({
        dirs: ['src/pages'],
        extensions: ['tsx', 'ts'],
        exclude: [
          '**/*.test.{ts,tsx}',
          '**/*.spec.{ts,tsx}',
          // 组件与 caeate 目录只被页面引用，不是路由页面
          '**/components/**',
          '**/caeate/**',
        ],
      }),
      electronSimple({
        main: {
          input: 'electron/main/index.ts',
          plugins: [notBundle()],
          options: {
            build: {
              sourcemap,
              minify: isBuild,
              outDir: 'dist-electron/main',
              rolldownOptions: { external },
            },
          },
        },
        preload: {
          input: 'electron/preload/index.ts',
          plugins: [notBundle()],
          options: {
            build: {
              sourcemap: sourcemap ? 'inline' : undefined,
              minify: isBuild,
              outDir: 'dist-electron/preload',
              rolldownOptions: { external },
            },
          },
        },
      }),
    ],
    clearScreen: false,
  }
})
