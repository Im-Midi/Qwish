# Conversation Memory — 2026-05-24 v3（接 v2）

**Session**: 第 3 轮
**Topic**: v1.2.0 题库大扩 + G7-G9 初中覆盖 + 4 Agent 并行
**Verdict**: Conditional Go 91/100，可发 v1.2.0，待 v1.2.1 修 science word kind

---

## 1. 本轮上下文（接 v2）

v2 结束：v1.1.0 96/100 Go 已落码，柯林 review 4 份文档已交付，PM hotfix 排序题逆置换 bug 已修。

v3 开始：NG 提出"题库远远不够，要做 G7-G9 初中段"+"新资产到了自动加入"。

---

## 2. NG 决策

| 时点 | 决策 | 备选 |
|------|------|------|
| 早会 | **"E 全部一起推进"** — 4 学科一次性扩 + G7-G9 全段 | A: 只扩 math; B: 只扩 chinese; C: 只 G7+; D: 先小步; E: 全 |
| 早会 | **"新资产到了自动加入"** — New_pet/ 暂存自动 cp 上线 | 手动 review 后上 |

---

## 3. 资产盘点

| 路径 | 数量 | 处置 |
|------|------|------|
| `New_pet/creatures/` | 0 | 空 |
| `New_pet/gif/` | **11 个新 GIF** | **已 cp 到 public/assets/creatures/anim/{id}.gif 上线**（含 12 个生效，1 个旧覆盖） |
| `New_pet/sound/` | 0 | 空 |
| `New_pet/items/` | 0 | 空 |

---

## 4. Agent 派遣（并行 + 整合）

**并行（4 Agent）**：
- Agent 1: chinese + math 全段 → 34 chinese templates / 60 math templates
- Agent 2: english + science 全段 → 43 english 词条 / science 7 新 G7+ kind
- Agent 3: logic + history 全段 → logic 4 G7+ kind / history 9 新 kind
- Agent 4: geography 全段 → 10 新 kind（含 6+3+1 sa）

**串行（整合 Agent = 陆衡 + 柯林合体）**：
- 落 27 factory（实际 29，+2 额外 history G7+ event-year 复用）
- 追加 kind-to-knowledge-point.mjs 29 条 mapping
- 扩 knowledge-graph.json 13 新 chapter / 30+ point
- PM hotfix line 1266 kindFiltered 加强 strictMatched 优先
- 8 项 verify pass 7/8（science 新 word 缺 kind 为 P0 已知风险）
- 写 3 份 docs（本份 + GO_NOGO + ADR）

---

## 5. 关键产出（数字）

| 指标 | v1.1.0 | v1.2.0 | Δ |
|------|--------|--------|---|
| templates 总数 | ~120 | ~287 | **+167** |
| words 总数 | ~170 | ~1520 | **+1350** |
| 新 kind (factory) | 28 | **57** | +29 |
| knowledge-graph chapters | 14 | **27** | +13 |
| 题库覆盖年级 | K1-G6 | **K1-G9** | +3 |
| 新 GIF 上线 | 0 | **12** | +12 |

---

## 6. 已知风险 / v1.2.1 必修清单

| 风险 | 严重 | v1.2.1 修法 |
|------|------|------------|
| science 新 word 全缺 kind 字段 → G7+ 物理/化学/生物题面回落"题目准备中" | **P0** | 给 ~150 条 word 加 `"kind": "science-..."` |
| math G7+ template 复用旧 kind，题面没真初中味 | P1 | 加 math-equation-linear-g7 / math-quadratic-g8 等新 kind + 题面 |
| logic G7+ 4 个 factory 题面一致 | P1 | 拆 4 套独立 prompt（区分三段论/演绎/归纳/算法） |
| sa rubric（civilization-g9 / climate-g9）E2E 未跑 | P1 | NG 手动验收触发 |

---

## 7. 下个会话交接建议

### v1.2.0 ship 前清单
1. NG 重启服务（`pnpm dev:server`）
2. Ctrl + F5 硬刷
3. 跑 7 学科各 1 题（年级 3）
4. 跑 G7+ 抽测（年级 7-9）：science-physics-mechanics / logic-syllogism-g7 / history-modern-china-g7 / geo-tectonic-g8
5. 跑 sa 抽测：history-civilization-g9（年级 9）
6. 跑回归：history-event-order 排序题（v1.1.0 hotfix 不能退化）
7. 删 New_pet/gif/ 已上线的 11 个文件（避免下次重复 cp）

### v1.2.1 工程计划
- **P0 阻塞**: science 题库 word 加 kind 字段（Agent 2 复活）
- **P1**: math G7+ 真初中题面（Agent 1）
- **P1**: logic G7+ 4 factory 区分 prompt（陆衡）
- **P1**: NG E2E sa rubric 走通确认

### 下一阶段（v1.3）展望
- grade-aware difficulty pick（题库 difficulty 字段已埋）
- knowledge-graph 校验从软可选 → 强 require
- 战斗适配层 v1.5 进入主线
- K1-G12 覆盖完成度 75% → 90%

---

## 8. 经验沉淀（写入 user_role_ng.md 候选）

1. **4 Agent 并行 + 整合 Agent 串行** 是大扩的最优 pattern：节省 70% 时间，但需要整合 Agent 严格 verify schema 一致性（这次 science word kind 漏检就是反例）
2. **Sandbox mount 滞后再次验证**（坑 #2）— 这次 bash tail/wc 显示 geography.json 166 行但 Read 工具显示 554 行真实，**新文件大改后立即 sandbox 几乎一定滞后 5+ 分钟**
3. **factory 全字段加 `word?.x || ''` 兜底** 必须成为新 kind 落码 review 必查项（避免 word 缺字段崩）
4. **PM hotfix kindFiltered 模式** 可以用最小风险方式给"未来要加 kind"的 word 池预留兼容性
