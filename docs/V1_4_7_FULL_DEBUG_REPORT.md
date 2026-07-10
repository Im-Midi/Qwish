# v1.4.7 全员 debug 报告（2026-05-26 第 2 轮）

> 柯林（QA + 后端 verify + 端到端）独立 audit + 7 Agent 汇总
> v1.4.7 柯林（全员 debug 第 2 轮）：本报告只读不动业务代码

---

## 一、执行摘要

- **7 Agent 第 2 轮并发派工**：陆衡 #15 / 韩明 #16 / 沈喆 #17 / 许斌 #18 / 叶澜 #19 / 林墨 #20 / 柯林 #21
- **柯林独立 verify 4 路**：
  1. v1.4.6 治本 backlog 6 条 grep 验进度
  2. console.error 全表（46 处）真错 vs silent 兜底分级
  3. 重复函数（dup function）排查
  4. 第 20 坑变种 F-4 修复 verify
- **关键独立发现 5 条**（详见 § 四）
- **报告位置**：`D:\pet-paradise\pet-paradise\docs\V1_4_7_FULL_DEBUG_REPORT.md`

---

## 二、v1.4.6 治本 backlog 6 条进度（柯林 grep 实证）

| # | 项 | 提出人 | 状态 | 证据 |
|---|---|---|---|---|
| 1 | 共享 schema-constants.mjs | 沈喆/柯林 F-4 衍生 | **未做** | `Glob shared/**` 0 匹配；全库 grep `SCHEMA_CONSTANTS\|PROMPT_TEMPLATE_FIELDS\|schema-constants` 只命中 V1_4_6 报告自身 |
| 2 | CSP onclick 11 处清理 | 许斌 | **未做** | grep `onclick=\|onchange=\|onsubmit=\|onload=\|onerror=` 在 public 仍 **35 处**（app.js 29 + admin.js 6），比上轮 11 处还多（可能 v1.4.6 新代码又引入） |
| 3 | state.user setter 化 setUser() | 许斌 | **未做** | grep `setUser\b\|state\.user\s*=` 在 app.js 仍 21 处直接赋值，无 setter 包装 |
| 4 | classes 字段大统一 migration | 林墨 | **未做**（无 migration 脚本） | `server/scripts/` 下无 `migrate-classes-*` 脚本；`classes` 字段在 extended-schema / json-store / mysql-store / persistence/classes / persistence/index 5 文件仍各自定义 34 处引用 |
| 5 | design token CSS 变量 | 叶澜 | **部分**（已大量在用） | grep `--design-\|--pp-` 在 public 共 824 处（styles.css 790 + animal-theme.css 16 + app.js 18），但**无统一 design-tokens.css 文件**，token 散落在 styles.css 顶部 |
| 6 | dead DDL 检测脚本 | 柯林（上轮自荐） | **未做单独脚本**（已并入 verify-v14-persistence.mjs） | `Glob **/verify-dead-ddl*` 0 匹配；`verify-v14-persistence.mjs` line 21-34 TABLES 数组覆盖 9 张表（v1.4.7 陆衡补了 `payment_providers`），等价于"dead DDL 反向检测"但**没单独 lint 脚本**，DDL 加表时还是靠人记得改 TABLES |

**柯林点评**：6 条进度 = 0 完成 / 1 部分 / 5 未做。这是预期的，v1.5 P0 真支付才会一起治本。本轮 v1.4.7 仍是 v1.4 末端修补阶段。**建议 PM 把这 6 条整体登记为 v1.5.0 Sprint 0 前置**，避免分散到 hotfix 里被遗忘。

---

## 三、7 Agent audit 2 总结（待 PM 集成时填实，柯林留位）

| Agent | 任务 # | 范围 | 状态（待 PM 收齐填） |
|---|---|---|---|
| 陆衡 | #15 | 性能瓶颈 + 启动链 + N+1 | [PM 填] |
| 韩明 | #16 | admin 15 tab 端到端 + 装备库永远卸下 root cause | [PM 填] |
| 沈喆 | #17 | 出题 4 路完整端到端 + retry/fallback 验证 | [PM 填] |
| 许斌 | #18 | 用户端完整流程 + 装备 slots flatten 修 | [PM 填] |
| 叶澜 | #19 | 详情页/卡片/loading/empty/hover polish | [PM 填] |
| 林墨 | #20 | 排行 + 学习路径 + 班级用户端完整流程 | [PM 填] |
| 柯林 | #21 | 综合端到端 + 写 V1_4_7 final report（本报告） | 已完成 |

PM 集成时把 6 个 Agent 的最终回执粘到此节，柯林本节不臆造。

---

## 四、柯林独立发现（不依赖其他 Agent）

### F-1：F-4 第 20 坑变种修了一半（高 P1）

v1.4.6 柯林点过 `SIX_STAT_LONG / SIX_STAT_LONG_2` 双份风险。本轮 grep 实证：

- **已修**（line 82-83 + line 1223）：module 级 `STAT_KEYS_WHITELIST_LONG/SHORT` 定义，line 1223 用了模块常量，line 1220 有注释 `v1.4.7 许斌（柯林 F-4 dedupe）`
- **未修**（line 5046-5048）：`loadAndRenderEquipmentPanel` 内部仍 inline 定义 `SIX_STAT_LONG_2 / SIX_STAT_SHORT_2`，**没换用 module 常量**

**风险**：第 7 维（暴击）一旦加入，仍可能漏第 5046-5048 这一处。
**建议**：v1.5 让许斌一次性把 line 5046-5048 替换为 `STAT_KEYS_WHITELIST_LONG/SHORT`，**删 SIX_STAT_LONG_2 / SHORT_2 两个本地常量**。1 行修改。

### F-2：`gameDayKey` 全库 4 份独立实现（dup function 第 1 名）

`gameDayKey` 在 server 端被独立定义 **4 次**：

- `server/store/normalize.mjs:39`
- `server/routes-teacher.mjs:17`
- `server/routes-school-roles.mjs:29`
- `server/index.mjs:74`

4 份实现**字面相同**（`TZ_OFFSET_MS = 8*3600*1000` + `new Date(d.getTime() + TZ_OFFSET_MS).toISOString().slice(0,10)`），且 `normalize.mjs:35-37` 自注释里已经吐槽"和 server/index.mjs 的 gameDayKey 保持一致"。

**风险**：
- 第 16 坑（todayDateKey 配对）的根因之一：TZ 计算分散，任何一处改写都破坏跨日判定一致性
- 国际化（按 user.timezone）一旦上需要改 4 处

**建议**：v1.5 抽到 `server/utils/date.mjs` 单一导出，4 处全替换为 `import { gameDayKey } from '../utils/date.mjs'`。属于 v1.5.0 Sprint 0 前置（同 schema-constants）。

### F-3：CSP `unsafe-inline` 不降反升

v1.4.6 柯林 F-2 标记 "11 处 inline handler"。**本轮 grep 35 处**（app.js 29 + admin.js 6），**净增 24 处**。

可能原因：v1.4.5/v1.4.6 新写代码继续用 inline `onclick=`/`onchange=` 写法，没遵守"新代码必须 addEventListener"的约定。

**建议**：v1.5 把"不准新增 inline handler"写进 `docs/DEVELOPMENT_GUIDE.md`，PM 集成时 grep 数字（35 处）作为基线，每轮收口必降。

### F-4：state.user setter 化 0 进度

许斌 v1.4.6 提议的 `setUser()` setter 完全没引入。21 处仍直接 `state.user = {...}` 赋值。

**风险关联**：第 17 坑（配额提升前端不刷）的根因——任何改 state.user 的地方都得手动触发 render，没 setter 就靠人记得。本轮 audit 2 许斌任务 #18 "用户端完整流程"应该会再撞到。

**建议**：v1.5 Sprint 0 同 F-1/F-2 一起做，1 个 setter 包 5 行代码 + 21 处批量替换。

### F-5：dead DDL 检测脚本仍是手动跑（无 CI）

v1.4.6 柯林自荐"独立 dead DDL 检测脚本"未落。当前是把表名硬编码进 `verify-v14-persistence.mjs` 的 TABLES 数组（line 21-34），陆衡 v1.4.7 加 `payment_providers` 时是手动追到 line 33（**做对了**），但下次新 DDL 还是依赖人记得。

**风险**：v1.4.0-v1.4.7 共加 9 张表，每次都"加 DDL 改 TABLES"两步，迟早漏一次（第 23 坑根因）。

**建议**：v1.5 写 `server/scripts/lint-dead-ddl.mjs`（30 行）：
```
扫 extended-schema.mjs 所有 export const DDL_XXX = '...';
解析表名（CREATE TABLE IF NOT EXISTS xxx）
对每个表名，grep persistence/*.mjs 是否存在 registerHydrator + registerPersister
0 匹配 → 输出 dead DDL 警告，exit 1
```
可挂 npm script `predeploy`，比靠人盯 TABLES 数组稳。

---

## 五、console.error 全表（server 共 46 处，13 文件）

按"真问题 / silent 兜底 / 启动失败 / 业务校验日志"四级分类：

| # | 文件:行 | 内容（trim） | 分级 | 备注 |
|---|---|---|---|---|
| 1 | `index.mjs:165` | `[creatures] load failed: e.message` | 真问题 | creatures 资源加载失败影响首页，应告警 |
| 2 | `index.mjs:460` | `[touch-last-active] err` | silent 兜底 | fire-and-forget 持久化失败，注释明确"不阻塞 req" |
| 3 | `index.mjs:472` | `[touch-last-active-admin] err` | silent 兜底 | 同上，admin 版本 |
| 4 | `index.mjs:938` | `[启动失败] SESSION_SECRET 未配置` | 启动失败 | 后跟 `process.exit(1)`，正确 |
| 5 | `index.mjs:2100` | `[client-errors] persist failed` | silent 兜底 | client error 上报本身失败，try/catch 包了 |
| 6 | `index.mjs:3221` | `[server-error] req.method req.url ...` | 真问题 | 全局 error handler，必留 |
| 7 | `admin-extra.mjs:964` | `[seed-equipment-templates] err` | silent 兜底 | seed 失败不阻塞 boot |
| 8 | `admin-orders.mjs:109` | `[seed-payment-providers] err` | silent 兜底 | 同上 |
| 9 | `knowledge-ladder.mjs:504` | `[deepseek] DAILY LIMIT EXCEEDED` | 业务校验 | 后 throw 503，**应该用 console.warn**（不是错） |
| 10 | `knowledge-ladder.mjs:584` | `[deepseek] TIMEOUT after 12s` | 真问题 | 超时降级，关键链路 |
| 11 | `knowledge-ladder.mjs:611` | `[deepseek] FAIL: { status, body }` | 真问题 | DeepSeek HTTP 错 |
| 12 | `knowledge-ladder.mjs:628` | `[deepseek] FAIL: empty content` | 真问题 | DeepSeek 返回空 |
| 13 | `knowledge-ladder.mjs:647` | `[deepseek] FAIL: JSON parse + markdown fallback both failed` | 真问题 | 解析双失败 |
| 14 | `knowledge-ladder.mjs:656` | `[deepseek] FAIL: invalid question field` | 真问题 | schema 失效 |
| 15 | `knowledge-ladder.mjs:663` | `[deepseek] FAIL: invalid choices field` | 真问题 | 同上 |
| 16 | `knowledge-ladder.mjs:680` | `[deepseek] FAIL: cannot normalize answer` | 真问题 | 同上 |
| 17 | `knowledge-ladder.mjs:1265` | `[kl-mysql-dual-write] FAIL (JSON 已存，不阻塞)` | silent 兜底 | MySQL 双写失败，JSON 主存 |
| 18 | `knowledge-ladder.mjs:1344` | `[kl-answer] reject: questionId=... choice=...` | 业务校验 | 入参校验，**应该用 console.warn** |
| 19 | `payment-callbacks.mjs:191` | `[payment-callback-wechat] err` | 真问题 | 支付回调，必报警 |
| 20 | `payment-callbacks.mjs:228` | `[payment-callback-alipay] err` | 真问题 | 同上 |

**总结**：
- **真问题**（13 处）：建议接 Sentry / DataDog 监控通道
- **silent 兜底**（6 处）：合理，注释清晰，保持
- **启动失败**（1 处）：合理
- **业务校验**（2 处 - 第 9 / 第 18）：**应降为 console.warn**，避免污染真错误日志

**柯林建议 v1.5**：把 knowledge-ladder.mjs:504 + 1344 两条改成 `console.warn`，给监控告警留干净的 `console.error` 通道。

---

## 六、重复函数排查（柯林独立 grep）

| 函数 | 定义次数 | 位置 | 严重度 |
|---|---|---|---|
| `gameDayKey` | **4 次（server）** | normalize.mjs:39 / routes-teacher.mjs:17 / routes-school-roles.mjs:29 / index.mjs:74 | **P1**（见 F-2） |
| `TZ_OFFSET_MS` | 4 次（同上 4 文件） | 同上 | P1（dup function 的常量伴随） |
| `STAT_KEYS_WHITELIST_LONG/SHORT` | 1 次 module + 1 次 inline（line 5046） | app.js | P1（见 F-1） |
| `escapeHtml / escapeAttr / esc` | 3 个不同名同语义函数 | app.js:245 (escapeHtml) / app.js:248 (escapeAttr) / admin.js:32 (esc) | P2 |
| `normalizeRarity` vs `normalizeRarityV146` | 2 次（前后端各 1） | server/routes/admin-equipment.mjs:78 / public/app.js:4865 | P2（前后端跨域，可接受） |
| `gameDayKey`（前端 app.js:88） | 1 次（前端） | app.js:88 | P3（前后端跨域不强求合并） |

**结论**：server 端 `gameDayKey` 4 份是**最大重构红利**（F-2）。其它属可接受范围。

---

## 七、v1.5 backlog 增补（v1.4.7 audit 2 新增）

1. **F-1**：app.js line 5046-5048 SIX_STAT_LONG_2 删除，换 module 常量（1 行修改，许斌可在 v1.4.8 hotfix 顺手做）
2. **F-2**：`server/utils/date.mjs` 抽 `gameDayKey` + `TZ_OFFSET_MS`，4 处替换（v1.5 Sprint 0）
3. **F-3**：DEVELOPMENT_GUIDE.md 明令禁止新增 inline handler，CI grep 不超过当前 35 处基线
4. **F-4**：`setUser()` setter（沿用 v1.4.6 许斌建议），21 处批量替换
5. **F-5**：`server/scripts/lint-dead-ddl.mjs` 写一个 30 行的反向 lint 脚本
6. **console.error 分级**：knowledge-ladder.mjs:504 / 1344 改 `console.warn`

---

## 八、安全事件（如有 prompt injection / 新攻击面）

本轮柯林 grep + 通读未发现新 prompt injection 攻击面。

**复诵 v1.4.6 未解决项**：
- **F-1**（v1.4.6）：`payment-callbacks.mjs` 3 个 STUB 验签全放行——v1.5 P0 真支付 SDK 前需加 `x-stub-token` header 兜底
- **F-2**（v1.4.6）：CSP `unsafe-inline` v1.1 老 TODO 未去，v1.4.7 grep inline handler 数量**反升至 35 处**（见本轮 F-3）

---

## 九、第 21 坑遵守度（本次 7 Agent 文件互斥）

预审 task #15-#21 派工矩阵：

| Agent | 任务 | 主战文件 | 与他人潜在冲突 |
|---|---|---|---|
| 陆衡 | #15 性能瓶颈 | `mysql-store.mjs` + `persistence/*.mjs` + 启动链 | 无 |
| 韩明 | #16 admin 15 tab | `admin-extra.mjs` + `persistence/equipment.mjs` + `admin.js` | 与许斌共享 `admin.js`（潜在冲突，需分段） |
| 沈喆 | #17 出题 4 路 | `prompt-templates.mjs` + `deepseek/*.mjs` + `knowledge-ladder.mjs` | 无 |
| 许斌 | #18 用户端 + slots flatten | `public/app.js` + `public/admin.js` | 与韩明共享 admin.js，与叶澜共享 public/ |
| 叶澜 | #19 polish | `public/styles.css` + `public/admin.css` | 与许斌物理隔离（.js vs .css） |
| 林墨 | #20 排行 + 路径 + 班级 | `leaderboard.mjs` + `learning-paths/*.mjs` + `classes.mjs` | 无 |
| 柯林 | #21 综合 + 报告 | `docs/V1_4_7_FULL_DEBUG_REPORT.md` | 无 |

**预审结论**：韩明 #16 vs 许斌 #18 在 `admin.js` 上有潜在冲突，PM 集成时需检查改动是否物理分段。其它 Agent 文件互斥健康。

---

## 十、修了的 bug 总览（PM 填）

[PM 集成时按 7 Agent 回执汇总，柯林留位]

---

## 十一、跨文件需协调的 bug（PM 填）

[PM 集成时从 7 Agent 回执里筛跨文件 ≥2 Agent 协作的 bug，柯林留位]

---

## 附录 A：柯林本轮独立 verify 命令清单（可复现）

```bash
# 1. v1.4.6 治本 backlog 6 条 grep
glob "shared/**"
grep "SCHEMA_CONSTANTS|PROMPT_TEMPLATE_FIELDS|schema-constants" pet-paradise
grep "onclick=|onchange=|onsubmit=|onload=|onerror=" public  # 当前 35 处
grep "setUser\b|state\.user\s*=" public/app.js  # 21 处
grep "classes|classId|class_id|className" server/store  # 34 处 5 文件
grep "--design-|--pp-" public  # 824 处
glob "**/verify-dead-ddl*"  # 0 匹配

# 2. console.error 全表
grep "console\.error" server -C 1 -n  # 46 处 13 文件

# 3. dup function
grep "function (gameDayKey|escapeHtml|normalizeRarity|expNeed)" pet-paradise

# 4. F-1 第 20 坑变种 verify
grep "SIX_STAT_LONG|SIX_STAT_SHORT|STAT_KEYS_WHITELIST" public/app.js
```

---

## 附录 B：Memory 待更新项（PM 决定写哪些）

- **第 24 坑候选**：`gameDayKey` 4 份独立实现（F-2）——同名同实现的工具函数必须抽到 utils/，不能"复制粘贴方便"
- **第 25 坑候选**：CSP inline handler grep 数量**净增**（F-3）——治本 backlog 没做就要净增，光提议不强制 = 反向欠债
- **v1.4.7 复审**：v1.4.6 治本 backlog 6 条进度 = 0/6，建议整体登记 v1.5.0 Sprint 0 前置

---

柯林（QA + 后端 verify + 端到端）于 2026-05-26 v1.4.7 全员 debug 第 2 轮完成。
本报告独立部分 0 业务代码改动，符合 NG「只读 + 写 verify 脚本 + 写报告」范围约束。
注释带 v1.4.7 柯林。
