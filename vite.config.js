import { rmSync } from 'node:fs';
import path from 'node:path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import pages from 'vite-plugin-pages';
import { electronSimple } from 'vite-plugin-electron/multi-env';
import { notBundle } from 'vite-plugin-electron/plugin';
import pkg from './package.json';
const external = Object.keys('dependencies' in pkg ? pkg.dependencies : {});
const runtimeWatchRoots = ['agent', 'logs', 'skill', 'soul'].flatMap((name) => {
    const absolute = path.resolve(__dirname, name);
    return [absolute, `${absolute}/**`];
});
// https://vitejs.dev/config/
export default defineConfig(({ command, mode }) => {
    rmSync('dist-electron', { recursive: true, force: true });
    const isServe = command === 'serve';
    const isBuild = command === 'build';
    const sourcemap = isServe || !!process.env.VSCODE_DEBUG;
    const env = loadEnv(mode, __dirname, '');
    const apiProxyTarget = env.VITE_API_PROXY_TARGET || 'https://0i0.com.cn:8099/Api';
    return {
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
            // 仅排除项目根目录下应用运行时自写的目录（智能体记忆 soul.md、本地技能 skill 等），避免误触发整页刷新。
            // 注意：不能写成 '**/agent/**' 这类通配，否则会连带忽略 src/pages 下的同名源码目录，导致路由无法热更新。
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
                            if (!contentLength)
                                return;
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
                    target: 'https://0i0.com.cn',
                },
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
    };
});
