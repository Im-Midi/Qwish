# CDN 国内源策略 · v1.4.13（2026-05-26）

> NG 命令"所有外链 CDN 改国内源 + 国内快 + 国际友好"。本文锁定主源 + fallback 链。

## 决策结论

| 优先级 | 域名 | 国内速度 | 国际可达 | 用途 |
|---|---|---|---|---|
| **主源** | `cdn.staticfile.net` | ⭐⭐⭐⭐⭐（七牛云华北/华东/华南） | ⭐⭐⭐⭐（全球节点） | 默认全部 vendor |
| 备 1 | `cdn.bootcdn.net` | ⭐⭐⭐⭐⭐（BootCDN，七牛系） | ⭐⭐（国际部分地区弱） | 主源 fail 时 |
| 备 2 | `cdn.jsdelivr.net` | ⭐⭐⭐（fastly 偶被墙） | ⭐⭐⭐⭐⭐（国际超快） | 海外用户 fallback |
| 备 3 | `cdnjs.cloudflare.com` | ⭐⭐（国内有时慢/墙） | ⭐⭐⭐⭐⭐（原版国际） | 终极兜底 |

为什么 staticfile.net 是最佳：
- 七牛云后继 staticfile.org，国内 ISP 全骨干节点（电信/联通/移动）
- 全球 CDN 节点（HK/JP/SG/US），国际用户也快
- HTTPS + CORS 全开
- 不收费 + 不下架老版本（关键，jsdelivr 偶会下架老 npm 版本）
- 配 `<script crossorigin>` 不报错

## 当前 vendor 文件清单

| 文件 | 路径 | 大小 | 用途 |
|---|---|---|---|
| chart.umd.min.js | `public/vendor/` | ~200 KB | admin dashboard 4 chart |
| three.module.min.js | `public/vendor/` | ~600 KB | 用户端 3D 精灵展示 |

## NG 一键下载（推荐）

项目根目录 PowerShell：

```powershell
npm run vendor:download
```

或直接：
```powershell
powershell -ExecutionPolicy Bypass -File scripts\vendor-download.ps1
```

脚本会按 4 源优先级尝试，第一个成功即存盘。完成后会显示绿色 OK 提示。

## NG 手动单文件下载（备选）

### Chart.js 4.4.0

```powershell
# 主源（国内最快）
Invoke-WebRequest -Uri "https://cdn.staticfile.net/Chart.js/4.4.0/chart.umd.min.js" -OutFile "D:\pet-paradise\pet-paradise\public\vendor\chart.umd.min.js"

# 备 1（BootCDN）
Invoke-WebRequest -Uri "https://cdn.bootcdn.net/ajax/libs/Chart.js/4.4.0/chart.umd.min.js" -OutFile "D:\pet-paradise\pet-paradise\public\vendor\chart.umd.min.js"

# 备 2（jsdelivr，国际首选）
Invoke-WebRequest -Uri "https://cdn.jsdelivr.net/npm/chart.js@4.4.0/dist/chart.umd.min.js" -OutFile "D:\pet-paradise\pet-paradise\public\vendor\chart.umd.min.js"
```

### Three.js r157

```powershell
Invoke-WebRequest -Uri "https://cdn.staticfile.net/three.js/0.157.0/three.module.min.js" -OutFile "D:\pet-paradise\pet-paradise\public\vendor\three.module.min.js"
```

## 未来加新 vendor 的规则

1. 把新文件加进 `scripts/vendor-download.ps1` 的 `$VendorList` 数组（4 源 URL）
2. 在 `public/index.html` 或 `public/admin.html` 用 `/vendor/xxx.js` 本地引用
3. **绝对不要**直接写 `<script src="https://cdn.xxx.com/...">` — CSP `script-src 'self'` 会拦
4. 文档化大小 + 用途到本文表

## CSP 严守

`server/index.mjs` line 882-892 CSP 仍是 `script-src 'self' 'unsafe-inline'`，不放任何外部域名。所有 vendor 必走本地 `/vendor/`，确保：
- 离线可用
- 无 CDN 单点故障
- 内网部署也能跑
- 隐私合规（不向第三方泄露 IP/UA）

## 当前代码已无运行时外部 CDN 引用

`Grep https?://[a-z0-9.-]+\.(?:com|net|org)/` 全 public 目录确认：
- ❌ 无 `cdnjs.cloudflare.com`
- ❌ 无 `cdn.jsdelivr.net`
- ❌ 无 `unpkg.com`
- ❌ 无 `fonts.googleapis.com`（系统字体兜底）
- ✅ 所有第三方库都在 `public/vendor/` 本地

仅 docs 里的下载命令历史用 cdnjs.cloudflare.com — 本轮已全部更新为 staticfile.net 主源。

## NG 验收

1. `npm run vendor:download` 应在 ≤10 秒内全部 OK
2. 重启 server + Ctrl+F5 admin 后台 dashboard 4 chart 应渲染
3. F12 Network 仅看到 `/vendor/chart.umd.min.js` 200，**不应有** cdnjs / jsdelivr 等外部域名请求
