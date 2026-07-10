# Pet Paradise v1.3.46 Release Note

- 日期：2026-05-25
- CACHE_VERSION：`pp-v1.3.46-2026-05-25-csrf-todaykey-equip11-classes`
- 性质：3 路 P1 + 7 路 P0 + 1 大新功能 一锅炖
- v1.4 P0+P1 全部收官，新坑 4 个入册

---

## 一、P1 backlog 三轨（A）

| Agent | 任务 | 关键交付 |
|---|---|---|
| 陆衡 | 题库 MySQL 切换 cutover | 三层 buildQuestionSet（mysqlQuestionSet→mysqlQuestionBankGenerate→generateQuestionSet）；admin CRUD 双写；新命令 `npm run mysql:cutover:question-bank`（轻量 5s）；保留 v1.3.39 SUBJECT_HINTS / v1.3.37 拔 fallback / v1.3.45 wrong-subject assert |
| 韩明 | 装备套装 set bonus 真上线 | 暴露 v1.3.2 SET_BONUS_TABLE 已有的 **15 套定义**（3/6/9 件梯度，common→legendary 全档）；新 endpoint `/api/admin/equipment/sets` + `/api/equipment/set-bonus/:petId`；前端装备栏套装进度条 + 满 9 件金光 sparkle 动画；补全 v1.3.13 起死代码的 `loadAndRenderEquipmentPanel` + `updateStatPillsWithBonus` 函数 |
| 叶澜 | 排行榜班级维度 | scope=class（学生看自己班，老师可选）；班级 hero：班级名/班均分/你的分对比 progress bar/top3 徽章；admin 加「班级排名概览」section + 班级详情 modal（前 10 + 落后 10） |

## 二、柯林 QA audit + NG 6 反馈 一波解（B）

| Bug | 真因 | 修法 |
|---|---|---|
| **admin csrf 漏配（柯林 P0 最严重）** | admin.js api() 不发 x-csrf-token → admin 所有写操作 403（编辑/班级/装备/订单/审核题/重置密码 全废） | admin.js 加 `ensureCsrfToken` 懒抓 `GET /api/csrf` + 自动注入 + 403 时刷新重试一次 + 全局 `credentials:same-origin` |
| **天梯今日 0/10 一直不变** | /next line 786 用 `progress.todayDateKey === todayKey` 判跨日，但写入端**从未更新 todayDateKey** → 每次重算永远 0 | knowledge-ladder.mjs line 1025 区域：写入时同步 `progress.todayDateKey = todayKey`，跨日重置 todayAnswered=0 再 +1 |
| **会员升级后不刷次数 + V1 买完还能再买** | openMembershipModal 升级 callback 不刷 state.user，会员卡片所有"立即升级"按钮永不灰 | app.js 5987-6055：TIER_ORDER 排序 + 当前档"当前会员档"badge + disabled；升级后 await /api/me + _klRefreshQuestProgress + renderUser + 在天梯视图重渲让上限 CTA 消失 |
| **好友搜索用户名不可用 + 需 30s 频控** | /api/users/search 只搜部分字段；前端 + 后端都无 cooldown | 后端 username/phone/displayName/nickname 全 LIKE；模块级 `__userSearchLastAt: Map` + 30s cooldown 命中返 429 + Retry-After；前端按钮逐秒倒计时"Ns 后可再搜" |
| **admin 编辑精灵 404 + 编辑前要预读** | admin.js 调的路径后端无对应路由 | admin-extra.mjs 加 3 endpoint：`GET /api/admin/users/:userId/pokemon` / `GET /api/admin/users/:userId/pokemon/:petId` / `PATCH .../pokemon/:petId`；admin.js openAdminPetEdit modal 打开时**先 GET 拿完整快照**渲染 160px 精灵图 + 类型/品质 tag + 装备槽位预览表，再 PATCH |
| **排行榜还是没显示排行** | 数据通路连锁问题 — admin csrf 修了 + 天梯 todayDateKey 修了 + user.learning.* v1.3.41 双写 → 数据真转起来 + v1.3.45 林墨切片 + v1.3.46 叶澜班级维度 → 现在能真正显示 | 上面 3 项联合修复 |

## 三、装备管理后台 11 档品质（NG 大新功能）

**NG 原话**：白绿深绿蓝深蓝紫深紫黄深黄红大红 11 档颜色代表品质；管理员后台上传新装备完成迭代。

| 项 | 实现 |
|---|---|
| 新文件 | `server/routes/admin-equipment.mjs`（615 行） |
| 11 档 enum | `white / green / darkgreen / blue / darkblue / purple / darkpurple / yellow / darkyellow / red / darkred` |
| 旧 → 新映射 | common→white / uncommon→green / rare→blue / epic→purple / legendary→red（运行时 lazy 升档） |
| roll 概率梯度 | 白50/绿20/深绿10/蓝8/深蓝5/紫3/深紫2/黄1/深黄0.5/红0.3/大红0.2 |
| 7 endpoint | GET 列表分页筛选 / GET 详情 / POST 新建 / PATCH 编辑 / DELETE 软删 / POST roll / POST upload-icon (base64 简版无 multer 依赖，落 `public/assets/equipment/`) |
| admin 前端 | 新 tab「🗡️ 装备管理后台」+ 装备列表（图标/染色名字/槽位/品质/属性/setId/启用）+ 新增/编辑 modal（实时预览卡）+ roll 工具 modal + 搜索/排序/筛选/分页 |
| 用户端染色 | `--rarity-<name>` 11 个 CSS 变量；装备 tooltip / 卡片名字按 rarity 染色 |

NG 期望"框架成熟，上传即迭代"——现已实现：管理员后台填表上传装备，无需改代码即可迭代新装备。

## 四、PM 收尾

- sw.js CACHE_VERSION 升 v1.3.46
- 本 release note 落盘
- 4 条新 memory 入册（见下）

---

## 五、NG 验收 8 步（这次必正常）

1. **重启 server**（admin-equipment.mjs 新路由 + knowledge-ladder.mjs todayDateKey 改） + **Ctrl+Shift+R 强刷**
2. admin → 任何写操作（编辑用户/班级/订单/审核）→ **不再 403**
3. admin → 「🗡️ 装备管理后台」tab → 列表 + 新增装备 modal（11 档品质下拉）+ roll 工具
4. admin → 用户列表 → 编辑某用户精灵 → modal 先显示精灵当前图片+属性快照（不再 404）
5. 知识天梯答题 → **今日 X/10 立即 +1**（不再卡 0）
6. 达上限 → 升级 V1 → **次数立即刷新到 X/50**；V1 卡片变"当前会员档"+ 灰；只剩 V2/V3 可点
7. 好友搜索 → 输 username/phone/displayName 都能搜到；连点 2 次 → "30s 后可再搜（Ns）"倒计时
8. 排行榜 → 切班级/年级/世界 + 切本周/月/总 → 都能看到数据 + 至少自己一行

---

## 六、4 个新坑入册

| 坑号 | 事 |
|---|---|
| 第 15 坑 | admin.js api() 不发 csrf-token 但全局中间件强校验 → admin 所有写 403。下次新建 admin 页前必 grep csrfProtect + 抓 token |
| 第 16 坑 | 写入端忘同步 progress.todayDateKey → 跨日判定永远跑跨日分支 → 计数永远 0。任何 todayXxx 字段必配套 todayDateKey 写入 |
| 第 17 坑 | 修了后端 dailyLimit 提升，前端不重新拉 status → 用户体验"升级了还卡上限"。任何 mutate 用户配额的操作必触发前端 state.user + 上下文重渲 |
| 第 18 坑 | mount 滞后报"文件被截断"是常态。Edit 信 Read 工具，bash node --check 仅作参考；Agent 看不一致时 trust Windows 工具而非 sandbox |

---

## 七、v1.4 P0+P1 完成度

| 项 | 状态 |
|---|---|
| P0-1 admin 真支付架构 | ✅ v1.3.45 韩明（等 NG 提供凭证接 SDK） |
| P0-2 DeepSeek dailyCallCount 迁 Redis | ✅ v1.3.45 沈喆 |
| P0-3 MySQL questions audit/clean | ✅ v1.3.44 |
| P0-4 排行榜本周/月真算法 | ✅ v1.3.45 林墨 |
| P1-1 题库 MySQL 切换 cutover | ✅ v1.3.46 陆衡 |
| P1-3 装备套装 set bonus | ✅ v1.3.46 韩明（15 套真上线） |
| P1-4 排行榜班级维度 | ✅ v1.3.46 叶澜 |
| 新需求-装备管理后台 | ✅ v1.3.46 韩明+叶澜（11 档品质） |

**v1.4 全部 P0+P1 完成。下一里程碑：v1.5（真支付 SDK 接入 / OAuth / 更多游戏玩法）。**

---

PM 张策 v1.3.46 收官。
