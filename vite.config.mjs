// @ts-check
import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { cp, mkdir } from 'node:fs/promises';

/**
 * Pet Paradise · Vite 配置（Conservative 兼容模式）
 *
 * 设计要点：
 * 1. Dev / Prod 两条路径并存
 *    - `npm start`  → Express (server/index.mjs)，监听 5177，serve public/ 静态资源
 *      —— 这是「演示 + 生产」入口，所有现有测试 / 浏览器流程围绕它运行。
 *    - `npm run dev` → Vite dev server，监听 5173，作为前端 HMR 开发环境，
 *      `/api/*`、`/uploads/*`、`/socket.io/*` 等运行时调用通过 proxy 透传给 Express。
 *      —— 这是 Week 2 第一波给前端工程师的「加速迭代」入口。
 *
 * 2. 不动 public/index.html、public/app.js 当前结构
 *    - index.html 已是 <script type="module" src="/app.js">，本身就符合 Vite dev 的入口约定。
 *    - app.js 仍是 1287 行单体 IIFE，不引入 import/export，避免几百处全局符号迁移风险。
 *    - 后续若要 ESM 化，请新增 public/app.module.mjs 作为试验入口，逐 view 抽离。
 *
 * 3. Vite root = public/ 让 Vite 直接 serve 现有目录树
 *    - Dev 模式直接从 public/ 提供 /assets、/vendor、/data、/manifest.json、/sw.js。
 *    - admin.html / admin.js 与 index.html 同级，dev 模式下 `http://localhost:5173/admin.html` 可直达。
 *
 * 4. 生产构建仍输出到 dist/（由 NG 决定要不要切到 Express 托管 dist/）。
 *    当前阶段：Express 仍 serve public/，不依赖 dist/。dist/ 只是「可选」打包产物。
 *    build 完成后会保留运行时静态路径，避免 preview/static deploy 下 /assets 或 /data 裂。
 *
 * 注意：vite 必须由 NG 在 Windows 本地跑一次 npm install 才能用，
 *      sandbox 不预装 vite。
 */

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const EXPRESS_TARGET = process.env.PET_PARADISE_API_TARGET || 'http://localhost:5177';

const RUNTIME_PUBLIC_PATHS = [
  'assets',
  'data',
  'vendor',
  'manifest.json',
  'sw.js',
];

// 需要被 Vite dev server 透传给 Express 的运行时路径前缀
const PROXY_PREFIXES = [
  '/api',
  '/uploads',
  '/auth',
  '/login',
  '/logout',
  '/admin-api',
  '/school',
  '/socket.io',
];

const proxy = Object.fromEntries(
  PROXY_PREFIXES.map((prefix) => [
    prefix,
    {
      target: EXPRESS_TARGET,
      changeOrigin: true,
      // WebSocket 升级（socket.io 等）需要 ws: true，对纯 HTTP 路径无害
      ws: true,
    },
  ]),
);

function preserveRuntimePublicAssets() {
  return {
    name: 'preserve-runtime-public-assets',
    apply: 'build',
    async closeBundle() {
      const outDir = path.resolve(__dirname, 'dist');
      await Promise.all(
        RUNTIME_PUBLIC_PATHS.map(async (relPath) => {
          const source = path.resolve(__dirname, 'public', relPath);
          const target = path.resolve(outDir, relPath);
          await mkdir(path.dirname(target), { recursive: true });
          await cp(source, target, { recursive: true, force: true });
        }),
      );
    },
  };
}

export default defineConfig({
  root: path.resolve(__dirname, 'public'),
  // publicDir = false 表示不再额外拷贝静态目录（因为 root 本身就是 public/）
  publicDir: false,
  base: './',

  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: false,
    open: false,
    proxy,
    fs: {
      // 允许访问 public 之外的本项目文件
      allow: [path.resolve(__dirname)],
    },
  },

  preview: {
    host: '127.0.0.1',
    port: 5174,
    proxy,
  },

  build: {
    outDir: path.resolve(__dirname, 'dist'),
    emptyOutDir: true,
    sourcemap: true,
    target: 'es2020',
    rollupOptions: {
      input: {
        // 显式列出入口，避免 Vite 把 *.bak / *.html.bak 当成多入口
        main: path.resolve(__dirname, 'public', 'index.html'),
        admin: path.resolve(__dirname, 'public', 'admin.html'),
      },
    },
  },

  plugins: [preserveRuntimePublicAssets()],

  // 严禁运行时调 CDN —— Vite 默认就不会注入 CDN，这里只做注释提醒，
  // 不开启任何 cdn / unpkg 相关插件。
});
