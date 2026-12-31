import path from 'node:path'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import pages from 'vite-plugin-pages'

/**
 * 仅供自动化测试使用的 dev server 配置。
 *
 * 与 vite.config.ts 的区别：**不加载 vite-plugin-electron**。
 * 主配置在 serve 时会拉起 Electron 主进程，而本机 Electron 主进程起不来
 * （Node 直接执行 ESM 导致 `electron` 模块解析失败），会把整个 vite 进程带崩。
 * 测试只需要一个带 /Api 代理的页面服务，所以单独开一份。
 */
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, __dirname, '')
  const apiProxyTarget = env.VITE_API_PROXY_TARGET || 'https://0i0.com.cn:8099/Api'

  return {
    resolve: {
      alias: { '@': path.join(__dirname, 'src') },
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
          // 与 vite.config.ts 一致：组件/caeate 不是路由页面
          '**/components/**',
          '**/caeate/**',
          // memodemo 是假数据演示页，不进路由
          '**/memodemo/**',
          // memory 下只有 index.tsx 是页面，其余是组件/模型/工具文件
          '**/memory/MemoryCore.tsx',
          '**/memory/MemoryGraph3D.tsx',
          '**/memory/MemoryNebula.tsx',
          '**/memory/MemoryNebula3D.tsx',
          '**/memory/loom-links.ts',
          '**/memory/loom-model.ts',
          '**/memory/memory-links.ts',
        ],
      }),
    ],
    server: {
      host: '127.0.0.1',
      port: 5174,
      strictPort: true,
      // 必须保留 watcher：Vite 靠它失效模块缓存，关掉之后改了代码也永远返回旧模块。
      // 但要把这些排除掉，否则 chokidar 一碰到就 EBUSY 崩进程：
      //   - `*.tmpdir/`：编辑器原子写入留下的临时目录
      //   - `release/`：正在运行的安装包（electron.exe 被锁）
      watch: {
        ignored: [
          /\.tmpdir/,
          '**/node_modules/**',
          '**/dist/**',
          '**/dist-electron/**',
          '**/release/**',
          '**/agent/**',
          '**/logs/**',
          '**/skill/**',
          '**/soul/**',
        ],
      },
      proxy: {
        '/Api': {
          target: apiProxyTarget,
          changeOrigin: true,
          secure: false,
          rewrite: (p) => p.replace(/^\/Api/, ''),
          ws: true,
        },
        '/ws': {
          changeOrigin: true,
          target: 'wss://0i0.com.cn:8092',
          ws: true,
          secure: false,
        },
        '/attach': {
          changeOrigin: true,
          target: 'https://0i0.com.cn',
          secure: false,
        },
      },
    },
    clearScreen: false,
  }
})
