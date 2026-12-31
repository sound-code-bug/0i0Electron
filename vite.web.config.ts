import path from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import pages from 'vite-plugin-pages'
import pkg from './package.json'

export default defineConfig({
  define: {
    // 与 vite.config.ts 保持一致：浏览器预览没有主进程 IPC，用构建期常量兜底
    __APP_VERSION__: JSON.stringify(pkg.version),
    __APP_BUILD_DATE__: JSON.stringify(new Date().toLocaleDateString('sv-SE')),
  },
  resolve: {
    alias: {
      '@': path.join(__dirname, 'src'),
    },
  },
  server: {
    host: '127.0.0.1',
    port: 5174,
    // 编辑器原子写入会留下 `*.tmpdir/`，被 watcher 当成源码目录会 EBUSY 崩掉进程。
    // 与 vite.e2e.config.ts 保持一致，只忽略临时目录和构建产物。
    watch: {
      ignored: [/\.tmpdir/, '**/node_modules/**', '**/dist/**', '**/dist-electron/**'],
    },
  },
  plugins: [
    react(),
    tailwindcss(),
    pages({
      pagesDir: 'src/pages',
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
})
