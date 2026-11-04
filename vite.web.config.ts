import path from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import pages from 'vite-plugin-pages'

export default defineConfig({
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
      exclude: ['**/*.test.{ts,tsx}', '**/*.spec.{ts,tsx}'],
    }),
  ],
})
