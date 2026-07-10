# 精灵（creature）数据格式说明 — 迎接新精灵（v1.7.2）

> 给 NG / 设计团队：将来把 ~600 只新精灵（含进化、终极进化）加进 `server/data/creatures.json` 时，照本文件格式填。系统逻辑已就绪，能接住下列所有字段。**分类绝不出现"宝可梦"字样**（已全站清除，侵权）。

## 文件位置
`server/data/creatures.json`，结构：`{ version, _comment, creatures: [ ...每只一个对象... ] }`

## 单只精灵字段（完整格式）

```json
{
  "id": 1,                         // 唯一数字 ID（必填，连续）
  "name": "嫩芽虫",                // 内部名（必填）
  "displayName": "嫩芽虫",         // 展示名（必填，玩家可见）
  "category": "虫系精灵",          // 分类（可选；不填则前端按首个 type 自动生成"X系精灵"）。⚠️绝不能写"宝可梦"
  "types": ["bug", "grass"],       // 属性类型（1-2个，见下方类型表）
  "baseStats": {                   // 六维（必填，整数）
    "hp": 83, "attack": 36, "defense": 63,
    "specialAttack": 49, "specialDefense": 76, "speed": 62
  },
  "rarity": "common",              // 稀有度：common/uncommon/rare/epic/legendary
  "height": 0.4,                   // 身高（米，可选；NG 自编）
  "weight": 3.2,                   // 体重（千克，可选；NG 自编）
  "abilities": ["茂盛", "叶绿素"], // 特性（字符串数组，可选；NG 自编，原创名，勿用任天堂特性名）
  "description": "刚孵化的小毛虫，背着嫩芽四处探索。",  // 图鉴描述（原创）
  "spritePath": "/assets/creatures/1.png",  // 静态图路径（按 id）
  "evolution": null                // 进化链（见下，base 形态可为 null 或填整条链）
}
```

> 动态图与叫声按 id 自动找：`/assets/creatures/anim/{id}.gif`、`/assets/creatures/cry/{id}.ogg`（放对路径即生效，缺失静默兜底）。

## 进化链（evolution）填法

进化用**两个字段**（系统都认，建议都填）：

### evolution（扁平链数组）—— 整条链每只都填同一份
```json
"evolution": [
  { "id": 1,  "name": "嫩芽虫", "displayName": "嫩芽虫" },
  { "id": 41, "name": "嫩芽猴", "displayName": "嫩芽猴" },
  { "id": 95, "name": "森王猿", "displayName": "森王猿" }
]
```

### evolutionTree（嵌套树，根=基础形态）—— 整条链每只都填同一份
```json
"evolutionTree": {
  "id": 1, "name": "嫩芽虫", "displayName": "嫩芽虫", "requirement": {},
  "evolvesTo": [
    { "id": 41, "name": "嫩芽猴", "displayName": "嫩芽猴", "requirement": { "minLevel": 16 },
      "evolvesTo": [
        { "id": 95, "name": "森王猿", "displayName": "森王猿", "requirement": { "minLevel": 36 }, "evolvesTo": [] }
      ] }
  ]
}
```

- **二阶**：base→final，final 用 `minLevel: 16`。
- **三阶（含终极进化）**：base→mid(Lv16)→final(Lv36)，如上。
- **进化触发**：`requirement` 支持 `minLevel`(等级) / `item`(道具) / `minHappiness`(亲密度)。最常用 minLevel。
- **不进化的精灵**（传说/独立）：`evolution: null` 即可，系统视为"可直接捕捉、不再进化"。
- 链上每一只（base/mid/final）的 evolution 和 evolutionTree 内容**完全相同**（都是整条链的快照），系统靠 id 在链里定位当前形态。

## 类型（type）表（18 种，英文 key → 中文）
normal一般 / fire火 / water水 / grass草 / electric电 / ice冰 / fighting格斗 / poison毒 / ground地面 / flying飞行 / psychic超能 / bug虫 / rock岩石 / ghost幽灵 / dragon龙 / dark恶 / steel钢 / fairy妖精

## 系统已就绪（无需再改代码即可接住新精灵）
- 六维、类型、稀有度：图鉴/对战/战力/装备全链已读。
- 进化：天梯/训练升级触发进化（canPokemonEvolve），野外"进化形态需打赢才抓"。
- 身高/体重/特性：图鉴详情页已展示，缺失显示"—"不报错。
- 出题/副本/天梯：与精灵数据无关（按学科年级），新增精灵不影响。

## ⚠️ 红线
- 任何玩家可见处**不得出现"宝可梦/Pokémon/Pokemon"**（已全清，新增数据也勿引入）。
- 特性名、描述、精灵名用**原创**，勿照抄任天堂 IP（皮卡丘、喷火龙、茂盛/静电等原版特性名也建议改写）。
