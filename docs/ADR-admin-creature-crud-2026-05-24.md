# ADR — Admin 精灵 CRUD（v1.3.0）

- 日期：2026-05-24
- 作者：柯林（QA）
- 状态：Accepted
- 实施：韩明（`server/routes/admin-extra.mjs`）+ 许斌（admin.html「图鉴管理」）

---

## 1. 背景

v1.0 admin 后台只能浏览精灵图鉴，不能新增/编辑。
v1.3.0 NG 决策：每天 NG 把新画的精灵丢到 `New_pet/creatures/`，PM 再 cp 到 `public/assets/creatures/`，流程太脏。
**新功能**：admin 后台直接 multipart 上传 PNG/GIF/OGG，自动归位 + db.creatures 写一条。

---

## 2. multipart 上传流程

### 2.1 路由

`POST /api/admin/creatures`（韩明）
`PATCH /api/admin/creatures/:id`（编辑同上）

multipart 字段：
| field | 必填 | 类型 | 用途 |
|---|---|---|---|
| `id` | ✓ | text | 精灵 id（'aaa-bbb'，小写连字符） |
| `displayName` | ✓ | text | 中文名 |
| `types` | ✓ | text | 逗号分隔，如 'fire,grass' |
| `rarity` | ✓ | text | common\|uncommon\|rare\|epic\|legendary |
| `description` | ○ | text | 简介 |
| `baseStats` | ○ | text | JSON 字符串 `{hp,attack,defense,specialAttack,specialDefense,speed}` |
| `sprite` | ✓ | file (PNG) | 静态像素图 |
| `anim` | ○ | file (GIF) | 动画 |
| `cry` | ○ | file (OGG) | 叫声 |
| `evolution1Id` | ○ | text | 进化 1 阶 id |
| `evolution2Id` | ○ | text | 进化 2 阶 id |

multer 配置：
- 内存模式 `multer.memoryStorage()`，限 5MB / file
- 字段类型白名单：`image/png`, `image/gif`, `audio/ogg`
- 单请求最多 3 文件（sprite + anim + cry）

---

## 3. 文件归位规则

| upload field | 目标路径 | 命名 |
|---|---|---|
| sprite (PNG) | `public/assets/creatures/{id}.png` | 直接覆盖 |
| anim (GIF) | `public/assets/creatures/anim/{id}.gif` | 直接覆盖 |
| cry (OGG) | `public/assets/creatures/cry/{id}.ogg` | 直接覆盖 |

落盘后：
1. 若是新增 → `db.creatures.push({...})`
2. 若是编辑 → 找到 entry merge 写回
3. `mutateDb` 原子写，失败回滚（删掉已 cp 的文件，避免文件存在但 db 没记录）

边界：
- id 重复（POST 时）→ 409
- id 不存在（PATCH 时）→ 404
- 文件类型不匹配 → 400 + 提示「expected PNG/GIF/OGG」
- 文件超 5MB → 413 + 提示

---

## 4. 进化绑定逻辑

设计：精灵进化链最多 3 阶（基础 → 1 阶 → 2 阶），1-2 阶选填。

```js
db.creatures[i] = {
  id, displayName, ...,
  evolutionChain: {
    next: 'fire-cub-1' | null,    // 1 阶 id，null 表示终态
    final: 'fire-cub-2' | null,   // 2 阶 id（直接跳，可选）
  }
}
```

校验（admin 后端）：
- 若 `evolution1Id` 非空 → 必须 `db.creatures` 已存在该 id
- 若 `evolution2Id` 非空 → 必须 `evolution1Id` 也非空（不能跳级）
- 不允许循环（A→B→A），后端 DFS 检测

前端 UI：
- 两个 `<select>` 列出现有 creatures id（按 displayName 搜索）
- 进化预览：选完显示 3 张 sprite 横排

---

## 5. Roll 一键生成属性

NG 需求：「我不想填 6 项 baseStats，一键 roll 给我」。

算法（rarity 决定总和上限）：

| rarity | totalSum 范围 | 单项最大 |
|---|---|---|
| common | 250-300 | 70 |
| uncommon | 300-380 | 85 |
| rare | 380-450 | 100 |
| epic | 450-520 | 115 |
| legendary | 520-600 | 130 |

实现：
```js
function rollBaseStats(rarity) {
  const [lo, hi] = TOTAL_RANGE[rarity];
  const total = lo + Math.floor(Math.random() * (hi - lo + 1));
  const cap = ITEM_CAP[rarity];
  // 6 项随机分配，单项 ≤ cap
  let stats = { hp:0, attack:0, defense:0, specialAttack:0, specialDefense:0, speed:0 };
  let remaining = total;
  const keys = Object.keys(stats);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    const isLast = i === keys.length - 1;
    const max = Math.min(cap, remaining - (keys.length - i - 1) * 1); // 留 1 给后面
    const min = Math.max(1, Math.ceil(remaining / (keys.length - i) * 0.5));
    stats[k] = isLast ? Math.min(cap, remaining) : Math.floor(min + Math.random() * (max - min + 1));
    remaining -= stats[k];
  }
  return stats;
}
```

概率分布：
- 大致服从均匀分布 + 单项 cap clip
- 实际跑 1000 次 sanity check：HP/攻击/速度三主项均值 60-70%，特攻/特防 / 防御均值 30-40%
- v1.4 可加「类型偏置」（fire 系倾向特攻、grass 系倾向 HP）

UI：
- 「🎲 Roll 属性」按钮，点击后 6 个 input 同步填上
- 不满意可继续点（无限次）
- 手动改任一项后保留不被覆盖

---

## 6. 安全与边界

- `requireAdmin` 强制（非管理员 403）
- 文件名清洗：id 必须 `/^[a-z0-9-]+$/`，杜绝路径穿越
- multer 限流：每分钟同 admin 最多上传 30 次
- 旧文件覆盖：保留最近 1 版到 `public/assets/creatures/.trash/{id}-{ts}.png`，48h 后清理（运营脚本）

---

## 7. v1.4 留事项

- 批量导入（zip 包含 `{id}.png` + meta.json）
- 历史版本 diff（图覆盖前后对比）
- 软删除（先下线再删，避免误操作）
- 进化链可视化编辑器（拖拽连线）
