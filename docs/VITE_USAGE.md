# Vite 化使用说明（Week 2 第一波 · Conservative 模式）

> 负责人：前端工程师 许斌
> 状态：Conservative 落地 —— 引入 Vite 作为前端 dev/build 工具，**不动 app.js / index.html 现有结构**，与 Express 后端并存。
> 适用范围：本地开发 / 演示 / 生产构建。

---

## TL;DR

| 场景 | 命令 | 端口 | 用途 |
| --- | --- | --- | --- |
| 演示 / 生产 / 跑测试 / 真实 API | `npm start` | `5177` | Express 同时 serve `public/` 静态文件 + `/api/*` 后端 |
| 前端 HMR 开发 | `npm run dev` | `5173` | Vite dev server，热重载，`/api/*` 自动代理到 `5177` |
| 生产打包 | `npm run build` | — | 输出到 `dist/`，并保留运行时 `/assets`、`/data`、`/vendor`、`/manifest.json`、`/sw.js` |
| 预览打包结果 | `npm run preview` | `5174` | 本地预览 `dist/` 内容，同样 proxy `/api` → `5177`，用于检查静态资源是否裂图 |
| 仍想用旧 dev | `npm run server` | `5177` | 等价于 `npm start`，仅为兼容历史脚本别名 |

**最常见的开发流程：**

```bash
# 终端 A
npm start            # Express 后端 + 兜底 public/

# 终端 B
npm run dev          # Vite HMR，浏览器打开 http://localhost:5173
```

两端同时跑。Vite 把对 `/api/*`、`/uploads/*`、`/auth/*`、`/login`、`/logout`、`/admin-api/*`、`/school/*`、`/socket.io/*` 的请求透明转发给 Express。

---

## 为什么走 Conservative 模式

当前前端代码现状（截至 2026-05-23）：

- `public/app.js` 1287 行单体脚本，无 `import` / `export`，所有 view 通过全局函数串联。
- `public/index.html` 已经是 `<script type="module" src="/app.js">`，本身符合 Vite dev 入口。
- 后台 `public/admin.html` / `public/admin.js` 仍是旧栈，本期不做改造。
- 50+ 测试围绕 Express 5177 端口构造的 fetch 客户端运行（参见 `test/api*.test.mjs`）。

**全量 ESM 化风险太高**：要动几百处全局符号迁移，会撞坏现有测试和浏览器流程。
**Conservative 方案**：先把 Vite 的开发体验（HMR + 模块图）接上，让前端从「改一行 → F5 → 等 1.5s」缩短到「改一行 → 0.1s 看到结果」；后续若需要 ESM 化，再以新的 `public/app.module.mjs` 为试验入口逐 view 抽离，**老 app.js 不删，作为兼容兜底**。

---

## 文件改动清单

```
package.json                    修改  添加 vite devDependency + dev/build/preview/server 脚本
vite.config.mjs                 新建  Vite 配置（root=public, proxy /api → 5177, build dist/）
docs/VITE_USAGE.md              新建  本文件
public/app.module.mjs           新建  ESM 试验入口（**未被 index.html 引用，保持休眠**）
```

**未动**：
- `public/app.js`（1287 行单体）—— 继续作为唯一在线运行入口
- `public/index.html`、`public/admin.html`、`public/admin.js`
- `server/**`（Express 后端）
- 任何现有测试

---

## 端口约定

| 端口 | 谁在用 | 何时启动 |
| --- | --- | --- |
| `5177` | Express (`server/index.mjs`) | `npm start` / `npm run server` |
| `5173` | Vite dev server | `npm run dev` |
| `5174` | Vite preview server | `npm run preview` |

如果环境变量 `PET_PARADISE_API_TARGET` 被设置（例如指向 staging Express），Vite proxy 会改投到那个目标；默认 `http://localhost:5177`。

---

## 安装

**NG 需要在 Windows 端跑一次：**

```bash
npm install
```

这会把 `vite@^5.4.10` 装到 `node_modules/`。Sandbox 端 **没有跑 `npm install`**（受网络限制），因此提交时 `package-lock.json` 不一定刷新，第一次 `npm install` 会顺手更新它。

> ⚠️ 注意：Vite 5.x 要求 Node ≥ 18。当前项目 `engines` 没有显式声明，但服务端代码已经用到 `node:url` / `node:test`，事实上要求 Node 18+。

---

## 严格约束 · 与项目「本地优先」原则的对齐

- **运行时禁止访问 CDN / 远程 API。** Vite dev server 默认不会注入任何 CDN script，`<script src="https://unpkg.com/...">` 这类必须由我们手写才会出现 —— 不要写。
- **npm 包是允许的。** 例如 `three` 已经在 `dependencies` 中，Vite 会把它 pre-bundle 到本地。
- **build 产物自包含。** `vite build` 会把所有依赖打到 `dist/assets/*.js`，不留 CDN 外链。

---

## 常见问题

### Q1: `npm run dev` 跑起来了，但是登录失败 / API 拿不到数据？

A: 检查 Express 是否在 `5177` 监听。Vite proxy 配置默认指向 `http://localhost:5177`。
   - 如果你只跑了 `npm run dev` 而没起 `npm start`，那 `/api/*` 没有人响应。
   - 解决：另开一个终端 `npm start`。

### Q2: 修改 `app.js` 后 Vite 没有热更新？

A: app.js 当前仍是非模块化全局脚本，HMR 只能做整页 reload（这本来也比 F5 快很多）。
   想要真正的局部 HMR，请把改造目标迁移到 `public/app.module.mjs`，并以 ESM 风格 `import` / `export`。
   迁移路径见下一节。

### Q3: 测试还跑得起来吗？

A: 测试用的是 `npm test`（`node --test`），完全独立于 Vite。Vite 不影响任何测试。
   测试本身会启动 Express 自测，不会用到 5173。

### Q4: 生产部署该用 `public/` 还是 `dist/`？

A: **目前阶段仍用 `public/`**（Express `app.use(express.static(PUBLIC))` 没变）。
   `dist/` 是为后续切换准备的；`npm run build` 现在会把运行时必须的
   `public/assets/`、`public/data/`、`public/vendor/`、`manifest.json`、`sw.js`
   按原路径复制到 `dist/`，避免 `npm run preview` 或静态部署试跑时出现 logo、精灵图、
   道具图、动画 manifest、QR vendor 缺失。

   真正切换正式入口前仍要等：
   1. `app.js` 拆分完成；
   2. `index.html` 改成只引用 ESM 入口；
   3. 验证 `dist/` 体积 / 性能优于 `public/` 直 serve；
   4. 用 `npm run preview` 跑完首页、登录、仓库、野外、抽卡、商城和管理后台静态资源检查。
   再由 NG 决定是否切换 Express 的 PUBLIC 路径到 `dist/`。

---

## 后续 ESM 化路线（不在本期 scope）

1. 新建 `public/app.module.mjs`（本期已建空壳，**未引用，不影响线上**）。
2. 把 `app.js` 中独立性最高的 view（建议从 **错题本** 或 **图鉴** 开始）切出来：
   ```js
   // public/views/wrongbook.mjs
   export function renderWrongbook(state) { ... }
   ```
3. 在 `app.module.mjs` 里 `import { renderWrongbook } from './views/wrongbook.mjs'`，
   并在 `index.html` 里**新增** `<script type="module" src="/app.module.mjs"></script>`（不替换 app.js）。
4. 一旦所有 view 都迁完，把 `app.js` 改成 `// deprecated, see app.module.mjs`，再观察 1 周。
5. 删除 `app.js`。

每一步都保持「旧入口仍在跑」，回滚只需删掉新 `<script>` 即可。

---

## 已知 Unknown / 待确认

- **测试是否需要补一条 Vite build smoke test？** 例如 `npm run build && test -f dist/index.html`。
  当前没补，等 NG 决定优先级。
- **PWA `sw.js` 与 Vite dev 的兼容性。** Vite dev 模式下 sw.js 可能会缓存住老的 module URL，
  建议开发时在 DevTools 里 "Application → Service Workers → Bypass for network"。
  生产 build 不受影响。
- **`three` pre-bundle 是否会撞 sw.js 的预缓存清单？** 本期未触及，看下一波。

---

## 验证 checklist（NG 跑一遍）

```bash
# 1. 装依赖
npm install

# 2. 仍然能起 Express
npm start
#    → 打开 http://localhost:5177，登录、抓宝、刷图鉴一切如旧

# 3. Vite dev 起得来 & proxy 通
npm run dev
#    → 打开 http://localhost:5173，登录页能加载，登录后 API 通
#    （需要 5177 同时在跑）

# 4. build 产物存在
npm run build
ls dist/index.html dist/assets/   # 应该有

# 5. 测试不破
npm test
```

任一步报错，回滚方案：

```bash
git revert <vite 化 commit>
# 或手工：
#  - 把 package.json 的 dev / build / preview / server 脚本、devDependencies 删掉
#  - 删掉 vite.config.mjs
#  - 删掉 public/app.module.mjs
#  - npm install
```
