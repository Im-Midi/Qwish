// @ts-check
/**
 * Pet Paradise · ESM 试验入口（休眠状态）
 * --------------------------------------------------
 * 本文件**当前未被 index.html 引用**，不影响线上运行。
 * 它是 Week 2 Vite 化第二阶段（逐 view ESM 重构）的预留入口。
 *
 * 使用方式（仅当 NG 决定开启 ESM 化时）：
 *   1. 在 public/index.html 里**新增**一行（不替换 app.js）：
 *        <script type="module" src="/app.module.mjs"></script>
 *   2. 把 app.js 中的某个 view（建议先选 wrongbook / pokedex 这类副作用最小的）
 *      抽到 public/views/<name>.mjs，用 export function render<Name>() { ... } 导出。
 *   3. 在下方 setupModuleEntry() 里 import 并挂到 window，让老 app.js 通过 window.* 调用。
 *      （桥接期：新 ESM 模块通过 window 暴露给老 IIFE 调用，避免一次性大改 app.js）
 *
 * 设计原则：
 *   - 老 app.js 始终保留，作为兼容兜底。新 ESM 入口只**增量**接管 view，
 *     不删旧函数，直到所有 view 都迁完。
 *   - 任何运行时禁止访问 CDN / 远程域名；只通过 npm 包 import。
 *   - 与 Vite dev server 配合：HMR 仅对本文件 & 其 import 链生效，老 app.js 仍是整页 reload。
 */

// 试验性：探测 Vite 注入的 import.meta.env（dev 才会有 .DEV / .MODE 等字段）
// 用 try/catch 防止在 Express 直 serve 模式下报错。
let __viteEnv = /** @type {Record<string, unknown>} */ ({});
try {
  // @ts-ignore - import.meta.env 由 Vite 注入
  __viteEnv = import.meta.env || {};
} catch (_) {
  __viteEnv = {};
}

/**
 * 初始化挂载点。当前是 no-op，等到第一个 view 迁过来时再填。
 *
 * 桥接策略：
 *   import { renderWrongbook } from './views/wrongbook.mjs';
 *   window.PP_MODULE = { renderWrongbook };
 *   // 然后在 app.js 老代码里改一行：renderWrongbook() → (window.PP_MODULE?.renderWrongbook || renderWrongbookLegacy)()
 */
function setupModuleEntry() {
  // 暴露一个 namespace 给老 app.js 调用，目前空着
  // @ts-ignore
  window.PP_MODULE = window.PP_MODULE || {
    version: '0.0.1-vite-bootstrap',
    isDev: Boolean(__viteEnv.DEV),
    // views: {}  // 后续在这里挂 view 渲染函数
  };

  if (__viteEnv.DEV) {
    // 仅 dev 模式下打 banner，方便确认 Vite 真的接入了
    // eslint-disable-next-line no-console
    console.info(
      '%c[PP] Vite dev module entry loaded',
      'background:#67D7C4;color:#0a3d3a;padding:2px 6px;border-radius:4px;font-weight:bold;',
    );
  }
}

setupModuleEntry();

export {};
