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
