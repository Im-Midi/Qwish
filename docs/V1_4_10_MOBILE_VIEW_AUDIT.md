# v1.4.10 mobile 全 view 显示矩阵 verify 报告

> 作者：柯林（QA） 2026-05-26
> 触发：NG P0 「mobile 端有些 view 不显示」
> 范围：≤ 767px / ≤ 820px 用户端 14 个 view + sidebar nav 15 个 button

---

## 一、TL;DR 真根因（v1.4.10 柯林发现）

**`public/styles.css:1979-1986` 用 `:nth-child()` 写死了 mobile 底部 Tab 白名单，只放出 5 个 nav button**：

```css
.sidebar nav button:nth-child(1),  /* home */
.sidebar nav button:nth-child(2),  /* warehouse */
.sidebar nav button:nth-child(6),  /* training */
.sidebar nav button:nth-child(4),  /* wild */
.sidebar nav button:nth-child(11){ /* friends */
  display:grid;
}
.sidebar nav button{ display:none; }  /* 其他全部 hide */
```

**index.html 实际 nav 有 15 个 button**（含 v1.3+ 后加的 chat / creatures-preview / knowledge-ladder / shop）。
**白名单外的 10 个 view 在 mobile 全部消失**——包含 NG P0 的「知识天梯」「星辉商城」「聊天」「图鉴」「副本」「背包」「每日」「错题」「新版图鉴」「admin」。

view 容器 `<section>` 和 `renderXxx()` 函数本身都没问题，**唯一断点在 nav 入口被 CSS 隐藏，用户根本点不到**。

---

## 二、用户端 14 个 view 显示矩阵

| # | data-view | nav 入口（PC） | nth-child 位置 | 容器 section | render 函数 | mobile 显示 | 备注 |
|---|---|---|---|---|---|---|---|
| 1 | home | yes | nth(1) | #homeView | renderHome (app.js:735) | yes | 默认 active |
| 2 | warehouse | yes | nth(2) | #warehouseView | renderWarehouse (app.js:970) | yes | |
| 3 | bag | yes | nth(3) | #bagView | renderBag (app.js:1276) | **no** | nth(3) 不在白名单 |
| 4 | wild | yes | nth(4) | #wildView | renderWild (app.js:1320) | yes | |
| 5 | pokedex | yes | nth(5) | #pokedexView | renderPokedex (app.js:2102) | **no** | nth(5) 不在白名单 |
| 6 | training | yes | nth(6) | #trainingView | renderTraining (app.js:2192) | yes | |
| 7 | wrongbook | yes | nth(7) | #wrongbookView | renderWrongbook (app.js:2439) | **no** | nth(7) 不在白名单 |
| 8 | daily | yes | nth(8) | #dailyView | renderDaily (app.js:2458) | **no** | nth(8) 不在白名单 |
| 9 | dungeon | yes | nth(9) | #dungeonView | renderDungeon (app.js:2464) | **no** | nth(9) 不在白名单 |
| 10 | chat | yes | nth(10) | #chatView | renderChat (app.js:2489) | **no** | nth(10) 不在白名单 |
| 11 | friends | yes | nth(11) | #friendsView | renderFriends (app.js:2658) | yes | |
| 12 | creatures-preview | yes | nth(12) | #creaturesPreviewView | renderCreaturesPreview (app.js:4754) | **no** | nth(12) 不在白名单 |
| 13 | knowledge-ladder | yes | nth(13) | #knowledgeLadderView | renderKnowledgeLadder (app.js:5815) | **no NG P0** | nth(13) 不在白名单——**NG 反馈不显示的就是这个** |
| 14 | admin | yes (#adminBtn) | nth(14) | #adminView | renderAdmin (app.js:2773) | **no** | mobile 顺带禁了 #adminBtn |
| 15 | shop | yes (#shopNavBtn) | nth(15) | #shopView | renderShop (app.js:4036) | **no** | nth(15) 不在白名单——v1.4.9 新加星辉商城同样进不去 |

> mobile 显示 = 「nav 入口在 ≤ 820px 是否 visible」。view 容器和 render 函数全部正常存在，所以**只要 nav 修了**或**走 `state.view = 'xxx'; renderViews()` 直跳**就能显示。

---

## 三、对照 view 容器 audit（无遗漏）

`index.html:45-74` 主区 `<section>` 一对一覆盖率 100%：

```
authView / bindingView / guardianView / homeView / warehouseView / bagView /
wildView / pokedexView / trainingView / wrongbookView / dailyView / dungeonView /
chatView / friendsView / shopView / creaturesPreviewView / knowledgeLadderView /
adminView / teacherView / teacher-studentView / homeroomView / principalView / bureauView
```

> v1.4.9 林墨已删除死副本 `<section id="leaderboardView">`（详见 index.html:62-67 注释）。

---

## 四、3 Agent mobile bug 汇总（v1.4.10）

| 编号 | Agent | bug | 位置 | 优先级 |
|---|---|---|---|---|
| M1 | 柯林 | mobile sidebar nav nth-child 白名单只放 5 个，10 view 入口在 mobile 永久不可见（含 NG P0 知识天梯 + 星辉商城 + 聊天） | styles.css:1979-1986 | **P0** |
| M2 | 许斌 | （待补：mobile view 内部布局回归） | — | — |
| M3 | 叶澜 | （待补：mobile CSS 回归 + 知识天梯 mobile 适配） | — | — |

> 注：M2 / M3 由许斌 / 叶澜 Agent 提交后追加。本文档 M1 是 mobile P0 真根因。

---

## 五、修复方案建议（不写业务代码，只列方案）

### 方案 A：抛弃 nth-child 白名单，改为「滚动横向 Tab + 长按更多」
- mobile bottom bar `overflow-x:auto; flex-wrap:nowrap`，全部 15 个 button 都可滚到
- 牺牲：底部 bar 需要左右滑

### 方案 B：保留 5 Tab + 加「···更多」抽屉
- 5 个固定主 Tab：home / warehouse / training / wild / friends（与现有一致）
- 第 6 个 Tab 是「···更多」，点开 sheet/drawer 列出 bag / pokedex / wrongbook / daily / dungeon / chat / creatures-preview / knowledge-ladder / shop / admin
- 改动：CSS 调白名单 + HTML 插一个 `<button data-mobile-more>` + JS 控 drawer 显隐

### 方案 C：data-attr 白名单替 nth-child
- HTML nav button 加 `data-mobile-primary="1"` / `data-mobile-secondary="1"`
- CSS 改成 `.sidebar nav button[data-mobile-primary] { display:grid; }`
- 优点：nav 顺序调整不会破白名单（现状 nth(11)/friends 一旦中间插 button 全错位）

**柯林推荐方案 B**：信息架构最清楚，开发量最小，符合 iOS Tab Bar / Material Bottom Nav 设计规范，5 Tab + 1 More 是工业标准。

---

## 六、NG 验收 checklist (mobile 真机 verify)

> 浏览器开发者工具 → 切换设备模拟器（iPhone 14 Pro / 390×844 或 Android 412×915）→ 强刷新 Ctrl+Shift+R 清 CSS 缓存

修复落码后，逐项 verify：

- [ ] home 默认显示，底部 Tab home 高亮
- [ ] 点 warehouse Tab → 仓库列表显示 + 精灵卡片 2 列网格 (≤ 767px) / 1 列 (≤ 480px)
- [ ] 点 training Tab → 学习地图显示
- [ ] 点 wild Tab → 野外捕捉地图显示
- [ ] 点 friends Tab → 好友列表显示
- [ ] 点 ··· 更多 Tab → 抽屉弹出（含 9 个二级入口）
- [ ] 抽屉 → bag → 背包页显示
- [ ] 抽屉 → pokedex → 图鉴显示
- [ ] 抽屉 → wrongbook → 错题本显示
- [ ] 抽屉 → daily → 每日任务显示
- [ ] 抽屉 → dungeon → 副本显示
- [ ] 抽屉 → chat → 聊天显示
- [ ] 抽屉 → creatures-preview → 新版图鉴显示
- [ ] **抽屉 → knowledge-ladder → 知识天梯显示**（NG P0 验收点）
- [ ] **抽屉 → shop → 星辉商城显示**（v1.4.9 验收点）
- [ ] admin 用户（mobile）抽屉显示「后台」入口（PC 是 #adminBtn .hide 由权限控）
- [ ] 答题态（`.question-card`）下底部 Tab 整体收起（styles.css:2153 已有规则）
- [ ] iOS Safari 底部 safe-area-inset-bottom 有 padding（styles.css:1946 已有 env() 兜底）
- [ ] 横屏 ≤ 480px 高度不溢出（styles.css:7045 已有 landscape rule）
- [ ] tab button hit area ≥ 44×44 px (WCAG 2.5.5)（styles.css:4708 已强制 min-height:44px）

---

## 七、关联文档 / 改动入口

- view 切换核心：`public/app.js:483-572` `renderViews()`
- nav 绑定：`public/app.js:281` 和 `app.js:503-508`
- mobile 断点 1：`public/styles.css:1936-1956` `.sidebar` 变 bottom Tab
- mobile 断点 2：`public/styles.css:1979-1986` **白名单 nth-child（要修的就是这里）**
- mobile 断点 3：`public/styles.css:6986-7049` v1.4.8 响应式重做
- v1.4.9 排行榜 P0 修复关联：`public/index.html:62-67` + `public/app.js:544-546`
- HANDOFF 文档：`HANDOFF_NEW_SESSION_v8.md`

---

## 八、坑入册建议（第 24 坑）

> v1.4.10 柯林：「nth-child 白名单 + 后续插 button」是隐形大坑。
> CSS 用 `:nth-child(N)` 锁位置，开发者后续在 HTML 任意位置插一个新 button，N 位置全错位、新 button 也永远进不了白名单。
> 教训：mobile / accessibility / role 白名单必须用 **data-attr 或 class 标记**，不能用 nth 位置锚。

建议入 MEMORY.md 「feedback_mobile_nth_child_whitelist.md」。
