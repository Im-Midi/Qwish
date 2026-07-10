# Fast 3G First Screen Report — 2026-06-04

上线清单第 23 项验证：首屏加载 `< 2s`。

## 测量命令

```bash
npm run perf:first-screen -- --threshold-ms 2000 --report docs/performance/fast3g-first-screen-2026-06-04.json
```

脚本会启动临时 Express server 和本机 Chrome，通过 Chrome DevTools Protocol 设置 Fast 3G 网络条件：

- latency: `150ms`
- download throughput: `200000 B/s`
- upload throughput: `93750 B/s`
- cache disabled

## 最终结果

- first screen ready: `1892ms`
- first contentful paint: `1568ms`
- DOMContentLoaded: `1874ms`
- transfer: `304713 bytes`
- requests: `10`
- failed requests: `0`

结果文件：`docs/performance/fast3g-first-screen-2026-06-04.json`

## 本轮优化

- 服务端增加 `compression`，让 Express 直托管 `public/` 时也能压缩 JS/CSS/JSON/HTML。
- 启动路径只等待 `/api/me`，不再阻塞加载 `/api/pokemon`、`items.json`、`creature-animations.json`。
- 登录页先渲染，再异步确认会话；已登录用户随后切到首页。
- 玩法数据登录后由 `hydrateRuntimeData({ rerender: true })` 后台补齐。
- 音频首屏不再 `preload=auto`。
- 首屏品牌图从 512px PNG 改为 96px PNG；favicon 改用轻量 SVG。
- 地区树 `china-regions.json` 只在打开注册页时加载。

## 回归保护

- `test/first-screen-performance-static.test.mjs`
- `test/static-cache-headers-live.test.mjs`
- `scripts/measure-first-screen.mjs`
