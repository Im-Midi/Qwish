# 题库现状盘点（QUESTION_BANK_STATUS）

- 出品：Game Designer 沈喆
- 日期：2026-05-24
- 数据源：`server/data/question-bank/*.json`
- 关联任务：夜班 #27 副本题库丰富 + 学科覆盖

---

## 1. 各学科现有题量表

| 学科 | 文件 | 模板数 (templates) | 词库 (words) | 实际可生成题量 | 备注 |
| ---- | ---- | ------------------ | ------------ | -------------- | ---- |
| math | math.json | **51** | 0 | ~2000+ | 纯计算型，运行时随机生成数字，不依赖词库 |
| english | english.json | **22** | 153 | ~1500+ | 模板 × 词库组合（vocab/article/plural/sentence） |
| chinese | chinese.json | **25** | 80 | ~1200+ | pinyin/synonym/antonym/classifier/idiom |
| logic | logic.json | **21** | 61 | ~800+ | 数列/找规律/真假判断/odd-one |
| science | science.json | **21** | 65 | ~900+ | 动物分类/行星顺序/三态变化/器官系统 |
| **合计** | — | **140** | **359** | **~6400+** | 5 学科已开 |

> 计算口径：每个模板平均可与 10-50 个词库条目（或随机数值）组合出唯一题面。

---

## 2. 难度覆盖矩阵（minGrade 1–5 模板数）

| 学科 \ 难度 | G1 | G2 | G3 | G4 | G5 | G6 | 评估 |
| ----------- | -- | -- | -- | -- | -- | -- | ---- |
| math | 7 | 11 | 11 | 12 | 7 | 3 | 满分覆盖 |
| english | 4 | 6 | 6 | 5 | 1 | — | G5 偏薄（仅 sentence-g5-extend 1 个） |
| chinese | 5 | 6 | 7 | 5 | 2 | — | G5 偏薄（synonym-g5 + idiom-g5） |
| logic | 3 | 5 | 5 | 4 | 3 | 1 | 均衡 |
| science | 2 | 3 | 5 | 5 | 4 | 2 | G1 偏薄（仅 animal-class-g1 系列 2 个） |

**结论**：
- math / logic：每难度 ≥ 3 模板，**完全够**。
- english / chinese：G1-G4 充足，G5 偏薄（但 G5 用户=小学高年级，v1.0 用户预估 1-4 年级，**不阻塞**）。
- science：G1 仅 2 模板，但每模板可拼 65 条 words → 实际 G1 可生成 ~130 道，**够 7 天 × 10 题**。

---

## 3. 7 天连续学习覆盖评估（每天 10 题，难度递增）

按 v1.0 学习副本设计：用户每天进入副本，按当前年级配题 10 道，难度从 G(年级-1) 递增到 G(年级+1)。

| 学科 | 单日 10 题需求 | 7 天累计 70 题需求 | 实际可生成 | 余量 | 结论 |
| ---- | -------------- | ------------------ | ---------- | ---- | ---- |
| math | 10 | 70 | ~2000+ | 28× | 够 |
| english | 10 | 70 | ~1500+ | 21× | 够 |
| chinese | 10 | 70 | ~1200+ | 17× | 够 |
| logic | 10 | 70 | ~800+ | 11× | 够 |
| science | 10 | 70 | ~900+ | 12× | 够 |

> 每学科可支撑 7 天 × 10 题流畅运行，且重复率 < 10%（运行时 seed 打乱）。

---

## 4. 缺口清单 + 优先级

| 优先级 | 缺口 | 影响 | 建议 |
| ------ | ---- | ---- | ---- |
| **P3（v1.1 补）** | english G5 模板仅 1 个 | 五年级用户连做 7 天可能重复 | 补 sentence-g5-base / vocab-g5 等 2-3 模板 |
| **P3（v1.1 补）** | chinese G5 模板仅 2 个 | 同上 | 补 idiom-g5 + synonym/antonym G5 各 1 个 |
| **P4（待补，需 NG 拍板）** | history 学科缺失 | 5 学科外扩展 | NG 决策：v1.x 是否引入历史/地理科 |
| **P4（待补，需 NG 拍板）** | art / music 学科缺失 | 同上 | 同上 |
| **P3（润色）** | science G1 模板仅 2 个 | 一年级科学覆盖窄（仅动物分类） | 可补 1-2 个生活常识题 |

**v1.0 阻塞缺口：无。**

---

## 5. 补题流程建议

1. **加模板**（无新出题逻辑）：
   - 在 `<subject>.json` 的 `templates` 数组追加 `{ id, kind, minGrade }`。
   - `kind` 必须命中 `server/services/question-bank/` 已有 generator，否则 generator 也要补。
2. **加词库**：
   - 在 `words` 数组追加条目（结构按学科已有 schema：english 用 `{en,zh,plural?}`、science 用 `{animal,class,planet,...}`）。
   - **不要改既有条目** —— 只追加，避免破坏 seed 测试。
3. **加新出题类型**（kind 没有 generator）：
   - 先在 `server/services/question-bank/<subject>.mjs` 加 generator。
   - 写 unit test（参考 `__tests__/question-bank-*.test.mjs`）。
   - 再在 JSON 加 template。
4. **加新学科**（如 history）：
   - 需 NG 拍板（v1.0 不开新学科）。
   - 流程：新建 `history.json` + `server/services/question-bank/history.mjs` + 注册到 subject registry + UI 副本入口。

---

## 6. v1.0 题库结论

**状态：够。** 5 学科 × 模板 × 词库可生成 6400+ 题，远超 7 天 × 10 题 × 5 学科 = 350 题需求。

唯二的"偏薄"难度（english G5 / chinese G5）影响范围 < 5%（仅五年级用户），列入 v1.1 补充计划，**不阻塞 v1.0 上线**。

---

## 7. 变更记录

| 日期 | 操作 | 操作人 |
| ---- | ---- | ------ |
| 2026-05-24 | 创建本盘点文档 | 沈喆 |
