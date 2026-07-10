# ADR v1.4 · 题库 JSON → MySQL 迁移（灰度方案）

- 日期：2026-05-24
- 决策人：PM 张策
- 撰写：Tech Lead 陆衡（A3）
- 触发：NG 反问"题库不是进数据库吗"
- 状态：Accepted（v1.3.5 双写 → v1.4.0 灰度 → v1.4.5 默认 MySQL → v2.0 删 JSON）

---

## 1. 背景

### 1.1 NG 的反问

> "题库不是进数据库吗？admin 后台 CRUD 还在改 JSON 文件？"

NG 的认知是合理的：v1.3 admin 后台已经上线题库 CRUD，但落盘还是
`server/data/question-bank/*.json`。一次 admin 改动 = 一次 git working tree 污染。
线上跑 PM2 时改 JSON 还得 `loadQuestionBank()` 热重载，并发改写有竞态。

### 1.2 当前痛点（v1.3 实测）

| # | 痛点 | 影响面 |
|---|---|---|
| 1 | admin CRUD 直接写 JSON 文件 | 单进程锁，多 admin 并发会丢写 |
| 2 | 7 学科 JSON 总计 ~3.2 MB，每次启动 readFileSync 全量 load | 冷启动慢；进程内常驻 |
| 3 | DeepSeek 自动出题落 JSON，git diff 上千行 | code review 噪音；回滚困难 |
| 4 | knowledgePoint 字段散落在 template 里，无 SQL 维度统计 | admin 仪表盘无法按"知识点覆盖率"切片 |
| 5 | 没有 `source` / `created_at` 元数据，新词来源混乱 | 无法区分人工录入 vs DeepSeek 生成 |
| 6 | learning-paths / knowledge-graph 与题库分离，对齐靠口头约定 | 改一处忘改另一处 |

### 1.3 现状盘点

**JSON 侧**（运行时默认）：
- `server/data/question-bank/{math,chinese,english,science,logic,history,geography}.json`
- 每文件结构：`{ subject, templates[], words[] }`
- `game-logic.mjs` 启动时 `loadQuestionBankSubject` → `readFileSync` → in-memory

**MySQL 侧**（已有但分裂）：
- `index.mjs:152` `mysqlQuestionSet` 走的是 `questions` 表（**预生成的成题**，不是题库）
- `index.mjs:172` `adminQuestionBankSummary` 走的是 `question_subjects` / `question_templates` / `question_materials`（v1.0 试水设计，目前没人写入）
- 即：**MySQL 已有"半套"题库 schema，但没有迁移路径，也没有被 admin 路由真正接入**

> **设计抉择**：本 ADR 采用 NG 给定的 `question_bank_*` 命名，与现有
> `question_subjects` 划清职责。新表是**题库源**（templates + words 元数据），
> 现有 `questions` 表保留作**成题缓存**（DeepSeek 生成的、已审核的具体题目）。
> v1.4 灰度期两套共存，v2.0 评估是否合并。

---

## 2. Schema 设计（4 张新表）

```sql
-- ============================================
-- 1. 学科表（math/chinese/english/science/logic/history/geography）
-- ============================================
CREATE TABLE question_bank_subjects (
  id INT PRIMARY KEY AUTO_INCREMENT,
  code VARCHAR(32) NOT NULL UNIQUE,        -- 'math', 'chinese', ...
  name_zh VARCHAR(64) NOT NULL,
  sort_order INT DEFAULT 0,
  is_enabled BOOLEAN DEFAULT TRUE,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- ============================================
-- 2. 题型模板（对应 JSON 的 templates[]）
-- ============================================
CREATE TABLE question_bank_templates (
  id INT PRIMARY KEY AUTO_INCREMENT,
  subject_id INT NOT NULL,
  template_id VARCHAR(128) NOT NULL,       -- 'add-g1-ten'
  kind VARCHAR(64) NOT NULL,               -- 'math-add'
  min_grade INT NOT NULL,
  difficulty VARCHAR(16),                  -- 'easy'|'medium'|'hard'
  knowledge_point VARCHAR(128),            -- 'math.arithmetic.add.within-10'
  is_enabled BOOLEAN DEFAULT TRUE,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_subject_template (subject_id, template_id),
  INDEX idx_kind (kind),
  INDEX idx_knowledge_point (knowledge_point),
  FOREIGN KEY (subject_id) REFERENCES question_bank_subjects(id)
);

-- ============================================
-- 3. 素材池（对应 JSON 的 words[]，动态 schema 走 JSON 列）
-- ============================================
CREATE TABLE question_bank_words (
  id INT PRIMARY KEY AUTO_INCREMENT,
  subject_id INT NOT NULL,
  kind VARCHAR(64),                        -- NULL 表示通用（老学科）
  payload JSON NOT NULL,                   -- 整个 word 对象
  source VARCHAR(32) DEFAULT 'manual',     -- 'manual'|'deepseek'|'import'
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_subject_kind (subject_id, kind),
  FOREIGN KEY (subject_id) REFERENCES question_bank_subjects(id)
);

-- ============================================
-- 4. 知识图谱（对应 knowledge-graph.json）
-- ============================================
CREATE TABLE knowledge_graph_points (
  id INT PRIMARY KEY AUTO_INCREMENT,
  point_id VARCHAR(128) NOT NULL UNIQUE,   -- 'math.arithmetic.add.within-10'
  subject_code VARCHAR(32),
  chapter VARCHAR(64),
  title VARCHAR(128),
  min_grade INT,
  prerequisites JSON,                      -- ["math.counting.within-20"]
  sort_order INT DEFAULT 0
);
```

### 2.1 为什么 words.payload 用 JSON 列而不是拆字段

- 7 学科 word schema 完全不一致：math `{ kind, op, a, b }`、history `{ kind, event, year, distractors[] }`、english `{ kind, word, translation }` ……
- 拆字段 = 上百列稀疏 NULL，且每加一个学科要 ALTER TABLE
- MySQL 8 JSON 列支持 `JSON_EXTRACT` / 函数索引，admin 仪表盘按需建虚拟列即可
- 对应 ADR-P2 knowledge-graph 的"扁平 vs 树状"权衡，本表选择 schema-on-read

### 2.2 与现有 questions 表的关系

| 维度 | question_bank_words（本 ADR 新） | questions（v1.0 已有） |
|---|---|---|
| 性质 | **题库源**（模板 + 素材） | **成题缓存**（已审核的具体 prompt） |
| 来源 | admin 手录 / JSON 迁移 / DeepSeek 素材 | DeepSeek 出题 + 沈喆审核入库 |
| 出题路径 | generateQuestionSet 现场拼装 | mysqlQuestionSet 直接抽取 |
| 删除时机 | v2.0 替代 JSON | 维持现状 |

---

## 3. 迁移策略（4 阶段灰度）

### 阶段 1 · v1.3.5（双写期，1 周）

- admin CRUD 路由**双写**：JSON + MySQL 都写
- 读路径**仍走 JSON**（零风险）
- 一次性脚本 `migrate-question-bank-to-mysql.mjs` 把存量灌入 MySQL
- 退出条件：MySQL 行数 == JSON 行数，连续 3 天双写成功率 100%

### 阶段 2 · v1.4.0（灰度切换，2 周）

- `DATA_STORE=mysql` 时**优先读 MySQL**，失败兜底 JSON
- admin CRUD **只写 MySQL**（JSON 不再写）
- 增加 metric：`question_bank.mysql_hit_rate` / `question_bank.json_fallback_count`
- 退出条件：mysql_hit_rate ≥ 99%，json_fallback_count 7 天 < 10

### 阶段 3 · v1.4.5（移除 JSON 兜底，1 周）

- 读路径**只走 MySQL**
- JSON 文件保留作"灾备快照"（只读）
- DBA 加 daily backup
- 退出条件：稳定运行 1 周无 incident

### 阶段 4 · v2.0（删 JSON）

- 删除 `server/data/question-bank/*.json`
- 删除 `game-logic.mjs` 的 readFileSync 路径
- 同步评估 `questions` 表是否合并入 `question_bank_words`

---

## 4. 性能考虑

### 4.1 Read 路径

- 启动时一次 `SELECT * FROM question_bank_words WHERE subject_id=?` 灌入进程内 Map
- LRU 缓存 5 分钟，admin 改动后通过 `/api/admin/question-bank/refresh` 主动失效
- 预估：7 学科 × 平均 800 words = 5600 行 × ~500 B/row = 2.8 MB，单连接 < 200 ms

### 4.2 Write 路径

- admin CRUD QPS 极低（< 1/s），单 INSERT/UPDATE 足够
- DeepSeek 批量灌入用 `INSERT ... VALUES (?), (?), ...` 分批 100 条
- `payload` JSON 列写入 MySQL 8 原生支持，无需序列化拼接

### 4.3 索引选择

- `(subject_id, kind)` 复合索引覆盖 generateQuestionSet 最常用查询
- `knowledge_point` 单列索引覆盖 focusKnowledgePoint 推荐
- 不在 JSON 列上建函数索引（v1.4 先观察实际查询模式）

---

## 5. 回滚方案

### 5.1 阶段 1/2 回滚（最快）

- 改 env `DATA_STORE=json` → 重启 → 立刻回到 JSON 模式
- JSON 文件全程未删，数据零丢失

### 5.2 阶段 3 回滚（需导出）

```bash
# 反向脚本：MySQL → JSON
node server/scripts/export-question-bank-from-mysql.mjs   # v1.4.5 配套交付
```

- 输出位置覆盖 `server/data/question-bank/*.json`
- 然后 `DATA_STORE=json` 重启

### 5.3 阶段 4 回滚（最贵）

- v2.0 已删 JSON 文件，回滚需从 daily backup 恢复 MySQL → 跑导出脚本
- RTO 估算：30 min

---

## 6. v1.4 交付清单

| # | 文件 | 状态 | 备注 |
|---|---|---|---|
| 1 | docs/ADR-v1.4-question-bank-mysql-migration-2026-05-24.md | ✅ 本文档 | |
| 2 | server/store/mysql-question-bank.mjs | ✅ 落码 | 纯 module，未接入 |
| 3 | server/scripts/migrate-question-bank-to-mysql.mjs | ✅ 落码 | NG 手动跑 |
| 4 | game-logic.mjs 接入双读 | ⏸ v1.4.0 | 不在本 ADR 范围 |
| 5 | admin CRUD 双写 | ⏸ v1.3.5 | 不在本 ADR 范围 |
| 6 | export-question-bank-from-mysql.mjs | ⏸ v1.4.5 | 回滚脚本 |

---

## 7. 给 NG 的"如何启动 MySQL 模式"快速指南

```powershell
# 1. 建表（MySQL 8.0+）
mysql -u root -p pet_paradise_dev < server/store/mysql-question-bank.sql
#    （如无 .sql 文件，直接复制本 ADR § 2 的 4 段 CREATE TABLE 跑一遍）

# 2. 配 env（PowerShell）
$env:DATA_STORE = "mysql"
$env:MYSQL_HOST = "127.0.0.1"
$env:MYSQL_USER = "pet_paradise"
$env:MYSQL_PASSWORD = "pet_paradise_dev"
$env:MYSQL_DATABASE = "pet_paradise_dev"

# 3. 跑迁移脚本
node server/scripts/migrate-question-bank-to-mysql.mjs
#    输出示例：
#    [migrate] math: 12 templates, 845 words inserted
#    [migrate] chinese: 18 templates, 1203 words inserted
#    ...
#    [migrate] knowledge graph: 47 points inserted
#    [migrate] done in 4.2s
```

完成后，**v1.4 灰度前仍以 JSON 为准**，本次只是把 MySQL 灌满，
为下一阶段 admin 双写做准备。

---

## 8. 决策依据

- NG 的反问点出真实痛点，不是"为迁而迁"
- 4 阶段灰度对应"零风险 → 双写 → 优先读 → 单源"标准路径
- JSON 列 + payload 模式参考已有 inventoryItems/pokedex 设计
- knowledge_graph_points 表为 ADR-P2 v1.2 全量回填铺路

> 沈喆 audit § 9.1 弱点 #6"题库无持久化层"在 v1.4 闭环。
