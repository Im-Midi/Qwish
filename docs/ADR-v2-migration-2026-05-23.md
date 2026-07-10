# ADR: v2 全量迁移脚本（user.pokemon → user.creatures）

- 日期：2026-05-23
- 作者：韩明（Backend）
- 状态：已落码（dry-run 默认），待 NG 拍板触发实际迁移
- 关联任务：夜班 #2 / HANDOFF v4 backlog "v2 全量迁移脚本 admin 一键"

## 背景

v1.5 阶段双轨稳定：
- `user.pokemon[]`（v1 路径，原 normalizePet，字段 pokemonId/level/exp/friendship/nickname/active）
- `user.creatures[]`（v2 自创精灵路径，normalizeCreature，字段 creatureId/level/exp/friendship/nickname/active/equipment）

v2 已是稳定主线，但老用户的 16 个测试账号、新手球开出来的初代精灵全部躺在 `user.pokemon`。
v2 全量上线前需要一次性把 `user.pokemon` 全量迁移到 `user.creatures`，让所有用户无缝过渡。

## 决策

新增 admin API：

```
POST /api/admin/migrate-pokemon-to-creatures
Body: { "dryRun": true | false }   // 默认 true
```

服务端代码：`server/index.mjs` line 2069-2128（约 60 行，含注释）。

### 默认行为：dry-run

- `dryRun=true`（**默认**，必须显式传 `false` 才会真写库）：
  只遍历统计，不调用 mutateDb 的写路径。
  响应：`{ dryRun: true, usersAffected, petsMigrated, creaturesCreated: 0, durationMs, poolSize }`。

- `dryRun=false`（**显式**才执行）：
  实际写入 `user.creatures`，并 push 一条 audit 记录。
  响应：`{ dryRun: false, usersAffected, petsMigrated, creaturesCreated, durationMs, poolSize }`。

### 映射规则（pokemonId → creatureId）

**type 交集优先 + ID 取模兜底**：

1. 先按 `pokemon.types` 在 `creatures.json`（poolSize=110）里找第一个 `types` 有交集的 creature，
   匹配到就用它的 id。
2. 找不到（极少：纯 normal 系等）走兜底 `((pokemonId - 1) % 110) + 1`。

**为什么选这个 (vs 纯 ID 直映射 vs 纯随机)**：

| 方案 | 优点 | 缺点 | 选 |
|---|---|---|---|
| pokemonId 直接 → creatureId | 最简单 | pokemon.id 最大 5000+，creature 只有 110，超出范围全废 | 否 |
| 纯 type 随机 | 同类型语义连贯 | 非确定性，同一用户重跑结果不同 | 否 |
| **type 交集 + ID 取模兜底** | **确定性 + 语义连贯（草→草、火→火）** | type 同的取第一个，球员命名上少许失真 | **是** |

确定性很重要：万一第一次 dry-run 看完报告 NG 批准，第二次跑结果必须可重现。

### 字段对齐

```js
// from user.pokemon[i] (normalizePet)
{ instanceId, pokemonId, nickname, level, exp, friendship, obtainedAt, source, active, evolutionHistory }
// to user.creatures[i] (normalizeCreature)
{ instanceId: `migrated-${instanceId}`, creatureId: mapPokemonToCreatureId(pokemonId),
  nickname, level, exp, friendship, obtainedAt,
  source: 'migrated-from-pokemon', active, equipment: [] }
```

- `instanceId` 加 `migrated-` 前缀避免与 v2 已有的自创精灵冲撞，也保证脚本**幂等**：
  第二次重跑发现 instanceId 已存在就 skip。
- `equipment` 一律空数组（v1 没装备概念，迁移后用户重新装备）。
- `evolutionHistory` 字段在 creature 上不存在，丢弃（仍保留在 user.pokemon 里）。

### 不删除 user.pokemon

**保留全量历史**，便于：
- 回滚（见下文）
- 数据复核（NG 怀疑迁移有误时可对照原值）
- 图鉴等仍读 user.pokemon 的旧代码暂时不爆炸

v2 全量上线稳定 1 周后，再走单独一个 cleanup 路径删 `user.pokemon`（不在本 ADR 范围）。

## 并发安全

走 `mutateDb(async db => {...})` 单一原子事务：
- 所有用户在同一个 mutateDb 块内处理
- mutateDb 保证文件锁 + 写时序
- audit push 也在同一事务内（要么全成要么全失败）

## 使用方式（NG / admin 实操）

### 第一步：dry-run（必跑）

```bash
curl -X POST http://localhost:3000/api/admin/migrate-pokemon-to-creatures \
  -H "Content-Type: application/json" \
  -H "Cookie: <admin session cookie>" \
  -d '{"dryRun": true}'
```

预期响应（举例）：
```json
{ "dryRun": true, "usersAffected": 14, "petsMigrated": 47,
  "creaturesCreated": 0, "durationMs": 12, "poolSize": 110 }
```

### 第二步：审阅报告

- usersAffected 是否符合预期（线上活跃用户数）
- petsMigrated 是否合理（人均 3~5 只）
- 抽 1~2 个测试账号在数据库里手动跑一遍映射看 creatureId 命中是否 OK

### 第三步：执行真迁移

```bash
curl -X POST http://localhost:3000/api/admin/migrate-pokemon-to-creatures \
  -H "Content-Type: application/json" \
  -H "Cookie: <admin session cookie>" \
  -d '{"dryRun": false}'
```

预期：`creaturesCreated > 0`，audit 中出现 `v2-migration-pokemon-to-creatures` 记录。

## 回滚方案

万一迁移后发现问题：

**方案 A（最干净）**：从备份恢复 db.json。
我们建议**执行迁移前先 `cp db.json db.json.before-v2-migration.bak`**。

**方案 B（脚本回滚）**：还没写，但可以快速加一条
```
POST /api/admin/rollback-v2-migration
```
逻辑：遍历所有 user.creatures，删除 `source === 'migrated-from-pokemon'` 的条目。
因为我们用了 `instanceId: migrated-xxx` 前缀，可精确识别。

**方案 C（不动）**：因为 `user.pokemon` 没删，v1 路径仍然有效，
最坏情况下让 v2 路径暂时回滚到 v1 路径即可。

## 验收

NG 明天 8 点：
1. 重启 server 让新路由生效
2. 用 admin 账号在 admin 面板（或 curl）触发 dry-run
3. 看返回的 usersAffected / petsMigrated 数字是否合理
4. 不要执行 dryRun=false（保留给 NG 决策窗口）

## 后续 backlog

- [ ] admin 面板加一个"v2 迁移"按钮，点了先 dry-run 显示报告，再二次确认才发 dryRun=false
- [ ] 加 rollback API
- [ ] v2 全量上线后写 cleanup 路径删 user.pokemon
- [ ] 加更细的映射 review log（每个 pokemon → creature 的对应表导出 csv）

---

字数：约 1100 字。
