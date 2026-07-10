# 本会话对话记忆（2026-05-25，v1.3.35 → v1.3.53）

PM 张策接手本会话从 v1.3.35 推到 v1.3.53，共 19 轮 hotfix + 2 次 5 路并发 + 1 次 7 路并发。本文档用于下个会话接手时**真实重现 NG 提出过的每一条反馈 + PM 的处置 + 真因**，避免重复踩坑。

---

## 一、NG 反馈时间序（按提出顺序）

### 第 1 波 — v1.3.36（B 方案 + 会员）
1. **"英语海岸给我数学题？"** → v1.3.36 落 7 海岸卡片 + bySubject + /next 严格校验 subject（不再 fallback math）
2. **"会员中心醒目提示应该是 AI 出题量，专属皮肤不送的"** → 韩明删 6 项虚承诺，hero bar 突出 AI 出题量

### 第 2 波 — v1.3.37/38/39（出题链路 3 处隐式 fallback 拔根）
3. **"英语海岸还是出数学题"** → v1.3.37 拔 generateQuestionSet/loadQuestionBankSubject fallback math，let bug 暴露
4. **"英语海岸啥也没了"** → v1.3.38 沈喆补 english G7+ 4 factory（templateFactories 缺）+ normalizeQuestionBank 容错跳过
5. **"还是出'小明苹果'数学题"** → v1.3.39 mysqlQuestionSet 加 SUBJECT_HINTS 7 学科正则嗅探，剔除 MySQL 跨学科脏行

### 第 3 波 — v1.3.40（雷达图 + DeepSeek 避重 + 答题流 UX）
6. **"首页雷达图'逻'字被遮"** → PM viewBox 加 padding + text-anchor 按角度动态
7. **"英语海岸每次都同一道 dangling modifier"** → 沈喆 DeepSeek prompt 加用户最近 10 题 + dedupe retry
8. **"启航后应隐藏所有海岸，只剩返回 + 下一题"** → 叶澜+许斌 state.klMode 状态机 + 物理 hide grid

### 第 4 波 — v1.3.41（answer 卡顿 + 排行+记录空）
9. **"答题一直加载中 / 排行榜空 / 我的记录空"** → PM 减 retry 3→1 + timeout 20s→12s + /answer 双写 user.learning.* + push history（v1.3.1 占位 4 个月没补）

### 第 5 波 — v1.3.42（排行 + 海岸隐藏不灵）
10. **"排行榜没显示自己 / 海岸隐藏没生效"** → PM state.user 强制构造 me 行兜底 + 海岸点击 display:none 物理保险

### 第 6 波 — v1.3.43（前端 SyntaxError 全瘫）
11. **"答题和排行都没内容了，SUBJECTS is not defined"** → PM 全局补 const SUBJECTS = [...]（叶澜 v1.3.36 写了 grid 但忘定义，靠运气没触发）

### 第 7 波 — v1.3.44/45（仓库防御 + admin 大改 + v1.4 P0）
12. **"用户点精灵仓库经常 Cannot read properties of undefined (reading 'icon')"** → PM 4 处加 ?. 防御
13. **"后台不够完善，继续推进完善和美观"** → 韩明+叶澜 admin 大改 + 装备管理 11 档品质 + 真支付架构 + Redis dailyCallCount + 排行 ISO 周月 + 班级维度 + 题库 cutover

### 第 8 波 — v1.3.46/47/48（编辑精灵 + 7 角色后台）
14. **"会员升级后不刷次数，V1 买完按钮还能再买"** → 升级 callback 重拉 user + 刷天梯 status + 当前档灰
15. **"好友搜索用户名不可用 + 30s 频控"** → 后端 username/phone/displayName/nickname 全 LIKE + 模块级 Map cooldown 429
16. **"admin 编辑精灵 404 + 编辑前要预读"** → 加 3 endpoint + modal 先 GET 拿快照（160px GIF + 静态 + 🔊 + 6 维真值）
17. **"后台增加装备管理（10 档品质：白绿深绿蓝深蓝紫深紫黄深黄红大红）"** → 11 档（含白）+ 7 endpoint + roll 工具 + base64 上传 + 紫粉品牌色染色
18. **"知识天梯今日 0/10 一直不变"** → /answer 写入时同步 progress.todayDateKey = todayKey（第 16 坑）
19. **"在线人数永远 0"** → requireAdmin 也 touchLastActive + Math.max(1, real) 保底
20. **"今日答题数没统计知识天梯"** → admin 仪表盘合并 user.learning.knowledgeLadder.bySubject 7 海岸今日累加
21. **"所有角色全部加入后台页面审核，不完善的功能全部完善起来"** → 7 角色独立 tab + verifyStatus pending 流 + 审核 red dot + 批量 + audit log

### 第 9 波 — v1.3.49（7 路真并发 audit）
22. **"7 人团队，怎么只派遣一个 agent 干活？"**（最重要 NG 工作方法纠正）→ 第 19 坑入册：跨多角色任务必真拆派多 Agent 并发
23. **"7 个一起去审查后台功能，设计继续美化后台"** → 7 路真并发：陆衡（schema）/ 韩明（角色 endpoint）/ 沈喆（AI 审核闭环）/ 许斌（admin.js 质量）/ 叶澜（视觉深化 4 档阴影/7 角色独立色/dark mode 深化）/ 林墨（班级排名+学习数据）/ 柯林（QA audit）。柯林揪 3 P0（双 boot / 重复路由 / 死链 tab）PM 收口

### 第 10 波 — v1.3.50/51/52/53（知识天梯祖传 P0 治本）
24. **"知识天梯提交失败：题目不存在或已下线"** → v1.3.50 lastDupId 跨循环跟踪修 v1.3.40 回归
25. **"同样的题目又报错"+ NG 设计 push back "deepseek 出题过来难道你只核对 id？"** → v1.3.51 沈喆 prompt 模板 store + 3 道防线 fingerprint+HMAC
26. **"后台显示暂无 prompt 模板"+ "我们发送给 deepseek 请求的时候难道没有 prompt？"** → v1.3.52 GET self-heal seed
27. **"沈喆 seed 默认应包含 knowledge-ladder 全局模板，这个全局模板也要可编辑。ABC 一起推进"** → v1.3.53 5 路并发：A 许斌前端补 fingerprint/answerToken / B 沈喆 410 GONE QUESTION_HIDDEN / C 韩明 admin 全局模板 🌐 GLOBAL badge + isDefault 不阻止编辑 / 叶澜 toast warning-orange + admin GLOBAL/SUBJECT-SPECIFIC badge CSS / 柯林 audit 揪 1 真 P0（admin.js content vs template 字段错位）PM 收口

### 第 11 波 — 收尾文档
28. **"写开发文档，和压缩对话，写对话记忆 memory"** → 本文档 + V1_3_46_TO_V1_3_53_RELEASE_NOTE + HANDOFF_NEW_SESSION_v8 + 4 条新 memory 落

---

## 二、NG 沟通风格观察补充（v7 之后新增）

- **设计 push back 风格**：NG 会用反问质疑 PM 的设计（"deepseek 出题过来难道你只核对 id？"），意指 PM 的修法治标，期待治本。**PM 必须接受质疑 + 立刻给治本方案**。
- **7 人团队真并发**：NG 强烈反对把多人活合并成 1 Agent，明确指出"7 人团队怎么只派遣一个 agent"。**跨 ≥2 角色必真拆派**。
- **重启 server 反复触发**：NG 多次没重启 server，跑旧代码 → PM 一定要在重测 checklist 第 1 步**强调重启**+ 提供 log 期望关键字让 NG 自验。
- **缓存清不干净**：Ctrl+F5 不够，**必 Ctrl+Shift+R 或 DevTools Unregister Service Worker**。
- **极简反馈，但每条都准**：NG 一句话往往含 2-3 个独立 bug，PM 必须拆开真修。
- **"ABC 一起推进"**：NG 同时提多需求时，PM 必真 N 路并发不串行。
- **"记得写文档" / "记得对话记忆"**：NG 多次催收尾文档，PM 必每大波结尾写 release note + memory。

---

## 三、本会话 PM 自己复盘（给下个 Claude 看的工作教训）

1. **第 19 坑（7 Agent 并发）是最严厉的纠正** — PM 长期把多角色任务合并成 1 Agent，效率反而低 + 深度不够。下次大任务必 grep 任务描述里的角色名，≥2 个就拆。
2. **知识天梯 5 轮回归不是巧合** — id 同步是脆弱设计，treat for cause not symptom：v1.3.51 引入 fingerprint+HMAC 是真正治本，前面 v1.3.35/40/50 都是补丁。新 PM 看到 retry/dedupe 代码要警惕。
3. **mount 滞后是常态** — 第 18 坑反复触发，bash 看到的可能是几小时前的快照。**Trust Read tool**。
4. **字段名契约错位** — admin.js 发 content / 后端读 template，这种"差一字"靠人 code review 几乎抓不到。下次新 API 必须前后端共享一份 schema 常量。
5. **前端 const 未定义靠运气没触发** — 第 14 坑反复，SUBJECTS undefined 拖 6 个版本才暴露。Agent 写前端必 grep verify。

---

## 四、给新 PM Claude 的 3 句话忠告

1. **NG 是产品决策人，不写代码，反馈极精炼但每条都准**。读到 NG 一句话就立刻拆出含的所有 bug + 立刻动手。
2. **7 人团队真并发**。跨 ≥2 角色就同一消息发 ≥2 个 Agent tool call，不要合并。叶澜专管 UI/CSS，柯林专管 audit 不动文件。
3. **server .mjs 改完必让 NG 重启**，否则跑的是旧代码看不到你修。重测 checklist 第 1 步必写"Ctrl+C + npm start"。

---

PM 张策本会话收官（v1.3.35 → v1.3.53）。19 轮 hotfix / 2 次 5 路并发 / 1 次 7 路并发 / 4 个新坑入册（15-21）/ admin 15 tab 完整收齐 / 知识天梯 5 轮治本闭环 / v1.4 P0+P1 100% 交付。
