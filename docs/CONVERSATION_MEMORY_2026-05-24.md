# 对话记忆 - 2026-05-24（v1.0.1 优化批 + 资产工作流文档化）

> 维护：张策（PM）
> 用途：本次会话的关键节点 + 决策 + 产出 + 给下一个 Claude 的复盘
> 上一份记忆：HANDOFF_NEW_SESSION_v5.md（v1.0 ship-ready 状态）

---

## 0. 一句话总结

NG 选 **v1.0.1 优化再上**（B 路线），团队并行修完性能尾巴 + a11y + 5 个跳过 P1；NG 中途追加资产工作流文档化指令；产出 4 份文档 + 工程主体改动。

---

## 1. NG 给的指令（按时间顺序）

| 时间 | 指令原文 | PM 解读 |
|---|---|---|
| 起点 | "你是 PM,有世界顶尖的 7 人项目团队,先阅读文档" | 接手 + 读 HANDOFF v5 |
| 选项后 | 选 **B. v1.0.1 优化再上** | 不直接 ship，先做优化 |
| 中途追加 | "1 写好开发文档,必坑文档,宠物图和声音文档,还有和我对话的记忆文档；2 New_pet 三个子目录有新东西就上线，把这件事写进开发文档和对话记忆" | 4 份文档 + 资产自动化流程入档 |

---

## 2. 关键决策

### D1: 选 v1.0.1 路线（B）
- **背景**：v1.0 96/100 Go，但有性能 P0×2 + a11y P1×13 + 跳过 P1×5 等
- **决策**：先做 v1.0.1，再 ship
- **影响**：上线时机推迟 1 个开发日，质量提升明显

### D2: 资产暂存路径迁移
- **旧**：`public/assets/creatures/{gif,mp3}/`
- **新**：`D:\pet-paradise\pet-paradise\New_pet\{creatures,gif,sound}\`
- **原因**：
  1. **安全**：`public/` 下的目录会被 `express.static` 公开访问，暂存素材不应对外
  2. **一致**：PNG 已经在 `New_pet/creatures/`，GIF/sound 跟上保持一致
  3. **更准的命名**：`mp3/` 改 `sound/`，因为里面其实是 ogg/wav/mp3 混合
- **后续**：NG 上线前手动删旧暂存 `public/assets/creatures/{gif,mp3}/`

### D3: CSP 收紧排 v1.1，不进 v1.0.1
- **背景**：当前 CSP 含 `unsafe-inline`，理想是去掉
- **调研**：11 处 inline event handler（9 个 onerror img fallback + 2 个 onclick）深度集成
- **决策**：v1.0.1 不收 CSP，重构排 v1.1
- **后续**：v1.1 任务列表加"重构 onerror → 全局错误处理 + data-id"

### D4: review 文档已修的不重写
- **背景**：Bug 18 / Bug 20 在 SECOND_REVIEW 文档里被列为待修，工程师 verify 发现早被上一轮顺手修了
- **决策**：不重写，只 verify + 在报告里明确标注
- **教训化**：加进 LESSONS_LEARNED 第 7 坑

---

## 3. 工程产出

### 文件改动（v1.0.1 主体）
| 文件 | 改动 | 负责人 |
|---|---|---|
| `public/sw.js` | 15 行 → 95 行 stale-while-revalidate | 许斌 |
| `public/app.js` | a11y 9 处 + 5 P1 中 2 处 + GIF lazy 12 处 | 叶澜+许斌 |
| `public/styles.css` | hit area + focus-visible 统一 + a11y v1.5 区块 | 叶澜 |
| `public/index.html` | sidebar aria-label 去重 3 处 | 叶澜 |
| `server/index.mjs` | Bug 17 normalize 注释（顶部） | 陆衡 |

### 文档产出（本会话 4 份）
1. **DEVELOPMENT_GUIDE.md**（新建，~3000 字）— 入口级开发文档，给新 Claude/工程师
2. **LESSONS_LEARNED_WINDOWS_DEV.md**（更新）— 追加第 7、8 坑（verify 已修 + public 暴露）
3. **CREATURE_ASSETS.md**（更新）— 暂存路径迁到 New_pet/，工作流改写
4. **CONVERSATION_MEMORY_2026-05-24.md**（本文件，新建）— 本次会话记忆

### auto memory 更新
- `feedback_asset_dual_path.md` — 暂存路径改为 `New_pet/{creatures,gif,sound}/`
- 新增 `feedback_verify_before_rewrite.md` — review 列的 bug 动手前先 verify
- 新增 `project_pet_paradise_v101.md` — v1.0.1 优化批状态

---

## 4. 现场扫描结果（2026-05-24）

| 暂存目录 | 状态 |
|---|---|
| `New_pet/creatures/` | 120 PNG 全在（1-100 纯数字 + pet_101~120 带描述），**全部已上线到正式路径** |
| `New_pet/gif/` | 空（NG 刚建好目录，待投放） |
| `New_pet/sound/` | 空（NG 刚建好目录，待投放） |
| `public/assets/creatures/anim/` | 仅 101.gif（其它 109 待补） |
| `public/assets/creatures/cry/` | 仅 101.ogg（其它 119 待补） |
| `public/assets/creatures/gif/`（弃用旧暂存）| 101.gif（**NG 上线前手动删**） |
| `public/assets/creatures/mp3/`（弃用旧暂存）| 101.ogg + 101.wav（**NG 上线前手动删**） |

**结论**：本次会话无新资产需要上线，但工作流已文档化，下次 NG 一丢进 New_pet/gif/ 或 sound/，PM 自动扫描就能发现并上线。

---

## 5. NG 上线前待办清单（v1.0.1 → ship）

按顺序：
1. **重启 server**（server/index.mjs 改了 Bug 17 注释 + 性能 cache header）
2. **手动删** Windows 资源管理器里的：
   - `public/vendor/three.core.min.js`（dead asset 384 KB）
   - `public/animal-theme.css.bak-before-ui-redesign`
   - `public/styles.css.bak-before-ui-redesign`
   - `public/assets/creatures/gif/`（旧暂存）
   - `public/assets/creatures/mp3/`（旧暂存）
3. **强刷浏览器**（sw.js 改了，会自动清旧 cache）
4. **跑 E2E Happy Path 15 个**（见 [E2E_TEST_PLAN.md](E2E_TEST_PLAN.md)）
5. **跑 `npm test`**
6. **柯林产 V1_0_1 Go-NoGo 报告**
7. **NG 拍 ship 板**

---

## 6. 下一个 Claude 接手提示

读完 HANDOFF_v5 + DEVELOPMENT_GUIDE + 本文件 = 完整掌握 v1.0.1 状态。

**第一句话建议**：
```
NG 你好，我是新 Claude PM 张策。已读 HANDOFF_v5 + DEVELOPMENT_GUIDE + CONVERSATION_MEMORY_2026-05-24，掌握 v1.0.1 优化批进度。

刚才团队完成了：sw.js stale-while-revalidate + 10 条 a11y P1 + 5 个跳过 P1 + GIF lazy。CSP 收紧排 v1.1。

请告诉我下一步：A. 跑 E2E 走 v1.0.1 验收？B. 拉新需求？C. v1.1 排期？
```

---

## 7. 给 PM 自己的工作复盘

### 做得好的
- 派 3 个 Agent 并行（合并 a11y + 5 P1 + GIF lazy 到一个 Agent 避免冲突）
- Agent prompt 内复述了 4 大 Windows 坑
- 中途 NG 追加指令立刻响应，没拖到最后
- 文档同步到位（4 份）

### 可以更好
- 派 Agent 前可以先做 5 分钟轻调研，避免让 Agent 重复 verify
- 文档可以更早 update（不要等 NG 提"记得写文档"）
- Agent 报告太长时可以让它再总结一遍核心 3 行

---

**END** — PM 张策于 2026-05-24
