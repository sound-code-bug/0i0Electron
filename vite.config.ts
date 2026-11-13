import { rmSync } from 'node:fs'
import path from 'node:path'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import pages from 'vite-plugin-pages'
import { electronSimple } from 'vite-plugin-electron/multi-env'
import { notBundle } from 'vite-plugin-electron/plugin'
import pkg from './package.json'

const external = Object.keys(
  'dependencies' in pkg ? (pkg.dependencies as Record<string, string>) : {},
)
const runtimeWatchRoots = ['agent', 'logs', 'skill', 'soul'].flatMap((name) => {
  const absolute = path.resolve(__dirname, name)
  return [absolute, `${absolute}/**`]
})

// https://vitejs.dev/config/
export default defineConfig(({ command, mode }) => {
  rmSync('dist-electron', { recursive: true, force: true })

  const isServe = command === 'serve'
  const isBuild = command === 'build'
  const sourcemap = isServe || !!process.env.VSCODE_DEBUG
  const env = loadEnv(mode, __dirname, '')
  const apiProxyTarget =
    env.VITE_API_PROXY_TARGET || 'https://0i0.com.cn:8099/Api'
  // 附件服务跟随后端地址切换：本地开发指向 127.0.0.1:8002，
  // 线上仍可回落到站点根地址。客户端侧最好用同源 /attach，
  // 这样头像参考图进 canvas 时不会被跨端口污染。
  const attachProxyTarget = (
    env.VITE_ATTACH_PROXY_TARGET ||
    (env.VITE_ATTACH_BASE_URL && env.VITE_ATTACH_BASE_URL !== '/'
      ? env.VITE_ATTACH_BASE_URL
      : 'https://0i0.com.cn')
  ).replace(/\/$/, '')

  return {
    define: {
      // 「关于」页展示的版本与打包日期：版本取自 package.json（release:* 会先回写它），
      // 日期取打包当天；安装包内还会用主进程的 app.getVersion() 覆盖一次。
      __APP_VERSION__: JSON.stringify(pkg.version),
      __APP_BUILD_DATE__: JSON.stringify(new Date().toLocaleDateString('sv-SE')),
    },
    resolve: {
      alias: {
        '@': path.join(__dirname, 'src'),
      },
    },
    server: {
      // Google Identity Services 会校验来源，开发地址保持固定便于加入 Google 白名单。
      host: '127.0.0.1',
      port: 5173,
      strictPort: true,
      // 仅排除项目根目录下应用运行时自写的目录（灵魂 soul、旧版 agent 和本地技能 skill）。
      // 注意：不能写成 '**/agent/**' 这类通配去排除源码目录；但 chokidar 收到的是绝对路径，
      // 写成 'skill/**' 这种相对形式匹配不到，必须带 '**/' 前缀才生效。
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
        '/Api': {
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/Api/, ''),
          target: apiProxyTarget,
          ws: true,
          timeout: 0,
          proxyTimeout: 0,
          configure: (proxy) => {
            proxy.on('proxyReq', (proxyReq, req) => {
              // Apache + mod_fcgid 会丢弃 chunked 请求体，导致后端读不到 JSON。
              // 保留浏览器发送的 Content-Length，避免大请求体被代理转换为 chunked。
              const contentLength = req.headers['content-length'];
              if (!contentLength) return;

              proxyReq.removeHeader('transfer-encoding');
              proxyReq.setHeader('content-length', contentLength);
            });
            proxy.on('proxyRes', (proxyRes) => {
              // SSE 响应禁止代理缓冲，确保实时转发
              const ct = proxyRes.headers['content-type'] ?? '';
              if (ct.includes('text/event-stream')) {
                proxyRes.headers['content-encoding'] = 'identity';
                Object.assign(proxyRes.headers, {
                  'Cache-Control': 'no-cache, no-transform',
                  Connection: 'keep-alive',
                  'X-Accel-Buffering': 'no',
                });
              }
            });
          },
        },
        '/ws': {
          changeOrigin: true,
          target: 'wss://0i0.com.cn:8092',
          ws: true,
        },
        '/attach': {
          changeOrigin: true,
          target: attachProxyTarget,
        },
      },
    },
    plugins: [
      react(),
      tailwindcss(),
      pages({
        dirs: ['src/pages'],
        extensions: ['tsx', 'ts'],
        exclude: ['**/*.test.{ts,tsx}', '**/*.spec.{ts,tsx}'],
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
              rolldownOptions: {
                external,
              },
            },
          },
        },
        preload: {
          input: 'electron/preload/index.ts',
          plugins: [notBundle()],
          options: {
            build: {
              sourcemap: sourcemap ? 'inline' : undefined, // #332
              minify: isBuild,
              outDir: 'dist-electron/preload',
              rolldownOptions: {
                external,
              },
            },
          },
        },
        // Polyfill the Electron and Node.js API for Renderer process.
        // If you want use Node.js in Renderer process, the `nodeIntegration` needs to be enabled in the Main process.
        // See 👉 https://github.com/electron-vite/vite-plugin-electron-renderer
        // renderer: {},
      }),
    ],
    clearScreen: false,
  }
})
