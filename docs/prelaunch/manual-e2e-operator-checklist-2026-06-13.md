# Manual Happy Path Operator Checklist (2026-06-13)

Plan: `docs/E2E_TEST_PLAN.md`
Artifact manifest: `docs/E2E_ARTIFACT_MANIFEST.json`

## Run Info

- Operator: Codex
- URL: https://metal-ways-hunt.loca.lt
- Browser/device: Chrome / MacBook Air
- Start time:
- End time:
- Artifact directory: `docs/prelaunch/manual-e2e-artifacts-YYYY-MM-DD`
- Required artifact naming: `E2E-PP-HP-01` + `.png` / `.jpg` / `.jpeg` / `.mp4` / `.mov` for each Happy Path.
- Required artifact file type: real PNG/JPEG screenshot or MP4/MOV video with a valid file signature; image artifacts below 320x240, empty files, text placeholders, and duplicate artifact files reused across cases are rejected.

## Required Human Review

- [ ] Animation / visual effects reviewed: movement, capture, battle, gacha.
- [ ] Rewards reviewed: exp, coins, item quantities, quota changes.
- [ ] Gameplay feel reviewed: layout, interaction latency, copy, no confusing dead ends.
- [ ] Launch readiness attestation reviewed: zodiac capture rule, zero GIF runtime, WebP Sheet + CSS Steps animation, MacBook Air shop/gacha fit, image links, animation artifacts, reward/quota math.
- [ ] Each Happy Path has a `caseReviews` entry with `passed=true`, `artifactReviewed=true`, the reviewed artifact sha256, and a concrete operator note.

## Launch Readiness Coverage Matrix

Each `manual-e2e-launch-readiness.json` field must be backed by at least one matching Happy Path artifact and operator note:

| Field | Type | Happy Path coverage | Evidence note |
|-------|------|---------------------|---------------|
| `zodiacWildCaptureBlocked` | check | `E2E-PP-HP-06`, `E2E-PP-HP-07` | Wild encounter/catch review confirms the 12 zodiac pets never appear as catchable wild targets. |
| `wildCaptureUsesUnifiedRules` | check | `E2E-PP-HP-06`, `E2E-PP-HP-08` | Wild catch and quota behavior use the unified post-v1 rules with no legacy v1 branch. |
| `zeroGifRuntimeConfirmed` | check | `E2E-PP-HP-02`, `E2E-PP-HP-06`, `E2E-PP-HP-11` | Onboarding, battle/catch, and pokedex animation review show WebP sheet/CSS step runtime with no GIF dependency. |
| `webpSheetCssStepsConfirmed` | check | `E2E-PP-HP-02`, `E2E-PP-HP-06`, `E2E-PP-HP-11` | Motion uses snapped WebP sheet frames instead of fake rotating-layer WebP or GIF playback. |
| `shopGachaMacBookAirFitConfirmed` | check | `E2E-PP-HP-14` | MacBook Air 1440x800 run confirms shop and gacha primary controls, images, and disclosures remain visible. |
| `gachaUiQualityReviewed` | check | `E2E-PP-HP-14` | Gacha screen visual hierarchy, draw controls, result reveal, and probability copy are readable and not confusing. |
| `assetLinksRendered` | check | `E2E-PP-HP-02`, `E2E-PP-HP-09`, `E2E-PP-HP-11`, `E2E-PP-HP-14` | Starter, warehouse, pokedex, shop, and gacha assets render from valid local links without broken images. |
| `animationVisualQualityReviewed` | check | `E2E-PP-HP-02`, `E2E-PP-HP-06`, `E2E-PP-HP-11`, `E2E-PP-HP-14` | Movement, capture, battle, pokedex, and gacha animation quality has no ghosting, black-line artifact, blur, or jitter. |
| `rewardQuotaMathReviewed` | check | `E2E-PP-HP-03`, `E2E-PP-HP-05`, `E2E-PP-HP-07`, `E2E-PP-HP-08`, `E2E-PP-HP-12`, `E2E-PP-HP-13` | Exp, coins, item rewards, daily quota, streak, and weekend multiplier numbers match the expected product rules. |
| `brokenImages` | defect | `E2E-PP-HP-02`, `E2E-PP-HP-09`, `E2E-PP-HP-11`, `E2E-PP-HP-14` | Must remain false after checking starter, warehouse, pokedex, shop, and gacha images. |
| `oversizedShopOrGachaLayout` | defect | `E2E-PP-HP-14` | Must remain false after MacBook Air 1440x800 shop/gacha review. |
| `gachaUiConfusing` | defect | `E2E-PP-HP-14` | Must remain false after checking draw entry, probability text, result state, and post-draw recovery. |
| `gifRuntimeDependency` | defect | `E2E-PP-HP-02`, `E2E-PP-HP-06`, `E2E-PP-HP-11` | Must remain false after confirming no runtime GIF use in visible pet animation paths. |
| `zodiacWildCaptureAllowed` | defect | `E2E-PP-HP-06`, `E2E-PP-HP-07` | Must remain false after wild encounter/catch review. |
| `animationGhostingOrBlackLine` | defect | `E2E-PP-HP-02`, `E2E-PP-HP-06`, `E2E-PP-HP-09`, `E2E-PP-HP-11`, `E2E-PP-HP-14` | Must remain false after checking sprite eyes/edges, catch effects, battle effects, and gacha reveal frames. |
| `rewardOrQuotaMismatch` | defect | `E2E-PP-HP-03`, `E2E-PP-HP-05`, `E2E-PP-HP-07`, `E2E-PP-HP-08`, `E2E-PP-HP-12`, `E2E-PP-HP-13` | Must remain false after reward and quota math review. |

Create this file in the formal artifact directory after the human run:

`docs/prelaunch/manual-e2e-artifacts-YYYY-MM-DD/manual-e2e-launch-readiness.json`

```json
{
  "ok": true,
  "reviewer": "<测试人>",
  "url": "<正式或预发 URL>",
  "browser": "<浏览器 / 设备>",
  "reviewedAt": "2026-06-13T04:10:27.637Z",
  "checks": {
    "zodiacWildCaptureBlocked": true,
    "wildCaptureUsesUnifiedRules": true,
    "zeroGifRuntimeConfirmed": true,
    "webpSheetCssStepsConfirmed": true,
    "shopGachaMacBookAirFitConfirmed": true,
    "gachaUiQualityReviewed": true,
    "assetLinksRendered": true,
    "animationVisualQualityReviewed": true,
    "rewardQuotaMathReviewed": true
  },
  "defects": {
    "brokenImages": false,
    "oversizedShopOrGachaLayout": false,
    "gachaUiConfusing": false,
    "gifRuntimeDependency": false,
    "zodiacWildCaptureAllowed": false,
    "animationGhostingOrBlackLine": false,
    "rewardOrQuotaMismatch": false
  },
  "caseReviews": {
    "E2E-PP-HP-01": {
      "passed": true,
      "artifactReviewed": true,
      "artifactSha256": "<sha256 of the reviewed artifact>",
      "operatorNote": "<what was observed in this Happy Path>"
    },
    "E2E-PP-HP-02": {
      "passed": true,
      "artifactReviewed": true,
      "artifactSha256": "<sha256 of the reviewed artifact>",
      "operatorNote": "<what was observed in this Happy Path>"
    },
    "E2E-PP-HP-03": {
      "passed": true,
      "artifactReviewed": true,
      "artifactSha256": "<sha256 of the reviewed artifact>",
      "operatorNote": "<what was observed in this Happy Path>"
    },
    "E2E-PP-HP-04": {
      "passed": true,
      "artifactReviewed": true,
      "artifactSha256": "<sha256 of the reviewed artifact>",
      "operatorNote": "<what was observed in this Happy Path>"
    },
    "E2E-PP-HP-05": {
      "passed": true,
      "artifactReviewed": true,
      "artifactSha256": "<sha256 of the reviewed artifact>",
      "operatorNote": "<what was observed in this Happy Path>"
    },
    "E2E-PP-HP-06": {
      "passed": true,
      "artifactReviewed": true,
      "artifactSha256": "<sha256 of the reviewed artifact>",
      "operatorNote": "<what was observed in this Happy Path>"
    },
    "E2E-PP-HP-07": {
      "passed": true,
      "artifactReviewed": true,
      "artifactSha256": "<sha256 of the reviewed artifact>",
      "operatorNote": "<what was observed in this Happy Path>"
    },
    "E2E-PP-HP-08": {
      "passed": true,
      "artifactReviewed": true,
      "artifactSha256": "<sha256 of the reviewed artifact>",
      "operatorNote": "<what was observed in this Happy Path>"
    },
    "E2E-PP-HP-09": {
      "passed": true,
      "artifactReviewed": true,
      "artifactSha256": "<sha256 of the reviewed artifact>",
      "operatorNote": "<what was observed in this Happy Path>"
    },
    "E2E-PP-HP-10": {
      "passed": true,
      "artifactReviewed": true,
      "artifactSha256": "<sha256 of the reviewed artifact>",
      "operatorNote": "<what was observed in this Happy Path>"
    },
    "E2E-PP-HP-11": {
      "passed": true,
      "artifactReviewed": true,
      "artifactSha256": "<sha256 of the reviewed artifact>",
      "operatorNote": "<what was observed in this Happy Path>"
    },
    "E2E-PP-HP-12": {
      "passed": true,
      "artifactReviewed": true,
      "artifactSha256": "<sha256 of the reviewed artifact>",
      "operatorNote": "<what was observed in this Happy Path>"
    },
    "E2E-PP-HP-13": {
      "passed": true,
      "artifactReviewed": true,
      "artifactSha256": "<sha256 of the reviewed artifact>",
      "operatorNote": "<what was observed in this Happy Path>"
    },
    "E2E-PP-HP-14": {
      "passed": true,
      "artifactReviewed": true,
      "artifactSha256": "<sha256 of the reviewed artifact>",
      "operatorNote": "<what was observed in this Happy Path>"
    },
    "E2E-PP-HP-15": {
      "passed": true,
      "artifactReviewed": true,
      "artifactSha256": "<sha256 of the reviewed artifact>",
      "operatorNote": "<what was observed in this Happy Path>"
    }
  }
}
```

## Happy Path Cases

### E2E-PP-HP-01 新用户注册直接进首页（不绑定）

- Required artifact basename: `E2E-PP-HP-01`

#### Plan Checkpoints

**前置**

- 手机号 13800000001 不存在于 DB
- 浏览器为 Chrome 124，无任何 cookie

**步骤**

1. 访问 `/register`
2. 输入手机号 13800000001 / 密码 `Test123!` / 确认密码 `Test123!`
3. 选年龄 9 / 年级 3
4. 点【注册】
5. 等接口 201 返回

**期望**

- 路由跳到 `/home`
- 首页右上角显示账号（脱敏 138****0001）
- onboardingPrimary 按钮可见（红点）
- 不出现绑定弹窗
- DB 中 `users.bind_status = null`

**回归断言**

- 注册不应顺带写入 user_pets（task #41）
- localStorage 中 `pp_session` 存在且 user_id 与 DB 对得上


#### Operator Sign-Off

- [ ] Pass
- [ ] Fail
- Screenshot(s):
- Video clip(s):
- Reward / quota observations:
- Animation / feel notes:
- Launch readiness caseReview note:
- Artifact sha256:
- Bug link(s):

### E2E-PP-HP-02 onboardingPrimary 开新手球

- Required artifact basename: `E2E-PP-HP-02`

#### Plan Checkpoints

**前置**

- 已完成 HP-01，停留首页
- onboardingPrimary 按钮可见

**步骤**

1. 点首页【新手大礼包】按钮
2. 看新手球开球动画（约 3s）
3. 等动画结束，弹"恭喜获得"卡片
4. 点【确认】

**期望**

- 获得 1 只幼宠（lv 1-3，type 在 18 种中随机）
- 获得道具：经验糖 ×5、捕获球 ×3、回复药 ×2
- 仓库列出新精灵，自动设为 active
- onboardingPrimary 按钮消失（once-only）

**回归断言**

- 同账号再次进首页，按钮不再出现（task #27）
- 切到其他账号再切回，按钮也不复活（task #27 跨账号修复）


#### Operator Sign-Off

- [ ] Pass
- [ ] Fail
- Screenshot(s):
- Video clip(s):
- Reward / quota observations:
- Animation / feel notes:
- Launch readiness caseReview note:
- Artifact sha256:
- Bug link(s):

### E2E-PP-HP-03 学习训练 10 题 → 升级

- Required artifact basename: `E2E-PP-HP-03`

#### Plan Checkpoints

**前置**

- HP-02 完成，仓库有 1 active 幼宠
- 精灵当前 exp = 0, lv = 1

**步骤**

1. 首页点【学习训练】
2. 选科目"语文"、难度"简单"
3. 逐题作答，全部选正确选项
4. 完成第 10 题，看结算

**期望**

- 精灵 exp +100（10×10），触发升级
- 升级动画播放（约 1.2s）
- 结算页奖励：经验糖 ×3 + 金币 ×50
- 仓库 active 精灵 lv = 2

**回归断言**

- 退到首页后再回学习页，进度不会回填（task #34）
- 学习记录写入 `learning_sessions` 表，duration_ms > 0


#### Operator Sign-Off

- [ ] Pass
- [ ] Fail
- Screenshot(s):
- Video clip(s):
- Reward / quota observations:
- Animation / feel notes:
- Launch readiness caseReview note:
- Artifact sha256:
- Bug link(s):

### E2E-PP-HP-04 答错题 → 错题本复习

- Required artifact basename: `E2E-PP-HP-04`

#### Plan Checkpoints

**前置**

- 已完成 HP-03（保证学习功能可用）

**步骤**

1. 进学习训练，故意答错 3 题
2. 完成 10 题后回首页
3. 点【错题本】
4. 选第一道错题，重做
5. 答对，提交

**期望**

- 错题本列表显示 3 条错题
- 重做正确后该错题标记为"已掌握"
- 重做答对不重复给奖励（无 exp）

**回归断言**

- 错题本不写入 learning_sessions 主表（避免污染统计）
- 已掌握错题不再出现在"待复习"筛选


#### Operator Sign-Off

- [ ] Pass
- [ ] Fail
- Screenshot(s):
- Video clip(s):
- Reward / quota observations:
- Animation / feel notes:
- Launch readiness caseReview note:
- Artifact sha256:
- Bug link(s):

### E2E-PP-HP-05 学习副本"语文书院"自动滚动 + 通关

- Required artifact basename: `E2E-PP-HP-05`

#### Plan Checkpoints

**前置**

- active 精灵 lv ≥ 3
- 副本"语文书院"未通关

**步骤**

1. 首页点【学习副本】
2. 选"语文书院"
3. 等副本场景加载（背景+精灵立绘）
4. 观察是否自动滚到题目区
5. 完成全部 5 题（全对）

**期望**

- 副本页打开 800ms 内自动 scrollTo 题目区域（task #45 修复）
- 题目区 viewport 完整可见
- 通关奖励：经验糖 ×10、稀有捕获球 ×2、金币 ×200
- 副本状态变为 "cleared"

**回归断言**

- 通关后再进入仍可重玩，但不再发奖励
- 通关数据写入 `dungeon_clears` 表


#### Operator Sign-Off

- [ ] Pass
- [ ] Fail
- Screenshot(s):
- Video clip(s):
- Reward / quota observations:
- Animation / feel notes:
- Launch readiness caseReview note:
- Artifact sha256:
- Bug link(s):

### E2E-PP-HP-06 野外初心草地 → PK 赢 → 捕捉

- Required artifact basename: `E2E-PP-HP-06`

#### Plan Checkpoints

**前置**

- active 精灵 lv ≥ 5
- 捕获球 ≥ 1

**步骤**

1. 首页点【野外】→"初心草地"
2. 点【寻找精灵】
3. 遇到 lv 3-8 野生精灵
4. 点【PK】进战斗
5. 选攻击招式直到野生精灵血量 < 30%
6. 点【捕捉】，投捕获球

**期望**

- 战斗场景渲染（v1.5 适配层），BGM < 500ms 启动
- PK 胜利后出现【捕捉】按钮
- 捕捉成功率约 60%（lv 差 ≤ 3 时）
- 捕到精灵进仓库，剩余捕获球 -1

**回归断言**

- 战斗不卡死、不出现"undefined skill"报错
- 失败次数计数器不会因为 PK 胜利而清零


#### Operator Sign-Off

- [ ] Pass
- [ ] Fail
- Screenshot(s):
- Video clip(s):
- Reward / quota observations:
- Animation / feel notes:
- Launch readiness caseReview note:
- Artifact sha256:
- Bug link(s):

### E2E-PP-HP-07 古代遗迹 → 寻找已进化 → 失败 → 剩余次数

- Required artifact basename: `E2E-PP-HP-07`

#### Plan Checkpoints

**前置**

- active 精灵 lv ≥ 50
- 古代遗迹解锁
- 当日寻找/PK 次数均为 3

**步骤**

1. 进【野外】→"古代遗迹"
2. 点【寻找已进化】
3. 遇到 lv 50-65 进化型精灵
4. 点【PK】
5. 故意打到自家精灵 0 HP

**期望**

- 战斗失败弹窗
- 剩余次数显示：寻找 2/3、PK 2/3
- 自家精灵 HP 回到 1（不死亡机制）

**回归断言**

- 失败不扣道具（除主动使用）
- 次数计数走 `daily_quota.encounter` 与 `daily_quota.pk`


#### Operator Sign-Off

- [ ] Pass
- [ ] Fail
- Screenshot(s):
- Video clip(s):
- Reward / quota observations:
- Animation / feel notes:
- Launch readiness caseReview note:
- Artifact sha256:
- Bug link(s):

### E2E-PP-HP-08 失败 3 次 → 三按钮全锁

- Required artifact basename: `E2E-PP-HP-08`

#### Plan Checkpoints

**前置**

- HP-07 已用 1 次失败
- 再连续失败 2 次

**步骤**

1. 第 2 次寻找已进化 → PK → 失败
2. 第 3 次寻找已进化 → PK → 失败
3. 检查按钮区

**期望**

- 【寻找已进化】【PK】【再战】3 按钮置灰
- Tooltip："今日次数已用完，明日 00:00 重置"
- 调用 API 直接 403 `quota_exhausted`

**回归断言**

- 跨日（mock 时间 +1 天）按钮恢复可用
- 锁定状态不影响"野外初心草地"低级关卡


#### Operator Sign-Off

- [ ] Pass
- [ ] Fail
- Screenshot(s):
- Video clip(s):
- Reward / quota observations:
- Animation / feel notes:
- Launch readiness caseReview note:
- Artifact sha256:
- Bug link(s):

### E2E-PP-HP-09 仓库切换 active → 学习用新 active

- Required artifact basename: `E2E-PP-HP-09`

#### Plan Checkpoints

**前置**

- 仓库 ≥ 2 只精灵
- 当前 active 为精灵 A

**步骤**

1. 进【仓库】
2. 选精灵 B，点【设为出战】
3. 回首页，看 active 卡片
4. 进【学习训练】完成 1 题

**期望**

- 首页 active 切换为 B（立绘+名字）
- 学习训练加经验加到 B 上，不再加到 A
- DB `users.active_pet_id` = B.id

**回归断言**

- 战斗场景重新进入，使用的是 B 的招式
- 旧 active A 不会保留 buff/debuff 状态


#### Operator Sign-Off

- [ ] Pass
- [ ] Fail
- Screenshot(s):
- Video clip(s):
- Reward / quota observations:
- Animation / feel notes:
- Launch readiness caseReview note:
- Artifact sha256:
- Bug link(s):

### E2E-PP-HP-10 sidebar 改用户名 + 重名 409

- Required artifact basename: `E2E-PP-HP-10`

#### Plan Checkpoints

**前置**

- 已登录用户 qa_bound_001
- 系统中存在用户名"小明"（别人占用）

**步骤**

1. 点 sidebar 齿轮图标
2. 进【账号设置】
3. 改用户名为"柯林测试"，点保存
4. 再改为"小明"，点保存

**期望**

- 第一次保存：200 OK，sidebar 显示新名
- 第二次保存：409 `username_taken`，红字 toast"用户名已被占用"
- 输入框保留用户输入，不清空

**回归断言**

- 用户名校验后端为最终防线（前端只做长度/字符校验）
- 同一用户改回自己旧名也允许（不抛 409）


#### Operator Sign-Off

- [ ] Pass
- [ ] Fail
- Screenshot(s):
- Video clip(s):
- Reward / quota observations:
- Animation / feel notes:
- Launch readiness caseReview note:
- Artifact sha256:
- Bug link(s):

### E2E-PP-HP-11 图鉴 438 原创精灵 + 18 type 分组

- Required artifact basename: `E2E-PP-HP-11`

#### Plan Checkpoints

**前置**

- 用户已捕获 ≥ 1 精灵
- 图鉴页未访问过

**步骤**

1. 首页【图鉴】
2. 滚屏看 438 个精灵格子
3. 顶部点 type 筛选"火"
4. 切回"全部"
5. 点任意一只已捕获精灵进详情

**期望**

- 438 格子全部渲染，未捕获显示剪影
- 18 种 type 全部出现在筛选 tab
- 详情页：WebP sprite sheet / animation manifest 动画播放 + 叫声播放（点【听叫声】）

**回归断言**

- 渲染时间 < 200ms（见性能场景 PERF-01）
- 未捕获精灵详情只能看 type/lv 范围，不能看招式


#### Operator Sign-Off

- [ ] Pass
- [ ] Fail
- Screenshot(s):
- Video clip(s):
- Reward / quota observations:
- Animation / feel notes:
- Launch readiness caseReview note:
- Artifact sha256:
- Bug link(s):

### E2E-PP-HP-12 每日签到 + 连胜阶梯

- Required artifact basename: `E2E-PP-HP-12`

#### Plan Checkpoints

**前置**

- mock 时间从 2026-05-24 00:00:01 开始，每日步进
- 用户从未签到

**步骤**

1. Day 1 进首页 → 自动弹签到 → 领奖
2. Day 2-6 每日重复
3. Day 7 第七日大奖
4. 切到战斗，连胜 3 / 7 / 14 / 30 场

**期望**

- 签到奖励梯度：糖 5/8/10/15/20/25/50
- 连胜 3 场：金币 ×100
- 连胜 7 场：稀有蛋 ×1
- 连胜 14 场：进化石 ×1
- 连胜 30 场：进化石 ×3（原"限定皮肤券"v1.3.36 删除，皮肤承诺不再出现于产品）

**回归断言**

- 跨日断签不重置连胜（连胜按战斗算，不按日历）
- 签到奖励一日只能领一次


#### Operator Sign-Off

- [ ] Pass
- [ ] Fail
- Screenshot(s):
- Video clip(s):
- Reward / quota observations:
- Animation / feel notes:
- Launch readiness caseReview note:
- Artifact sha256:
- Bug link(s):

### E2E-PP-HP-13 周末双倍 banner

- Required artifact basename: `E2E-PP-HP-13`

#### Plan Checkpoints

**前置**

- mock 时间为 2026-05-23 周六 10:00
- 用户已登录

**步骤**

1. 进首页
2. 等 banner 出现
3. 等 5s 后观察

**期望**

- 顶部出现"周末双倍经验"banner
- 5s 后自动收起（不阻塞操作）
- 学习训练经验值 ×2

**回归断言**

- 周一进入首页不显示 banner
- 切换账号后 banner 不复活（task #59 修复）


#### Operator Sign-Off

- [ ] Pass
- [ ] Fail
- Screenshot(s):
- Video clip(s):
- Reward / quota observations:
- Animation / feel notes:
- Launch readiness caseReview note:
- Artifact sha256:
- Bug link(s):

### E2E-PP-HP-14 view 切换保持 PC 布局

- Required artifact basename: `E2E-PP-HP-14`

#### Plan Checkpoints

**前置**

- Chrome 桌面端 1920×1080，并补测 MacBook Air 1440×800 参考视口
- 已登录

**步骤**

1. 首页点【学习副本】→ 看布局
2. 返回首页 → 看布局
3. 点【野外】→ 看布局
4. 返回首页
5. 进入【商城】→ 看购买按钮、商品图片、价格/规则说明是否完整可见
6. 进入【抽卡】→ 看抽卡按钮、概率说明、卡池/结果区是否完整可见

**期望**

- 三个 view 切换无错位
- 首页始终保持 PC 三栏布局（sidebar / main / aside）
- 不出现移动端样式
- MacBook Air 1440×800 下商城和抽卡首屏关键操作不被裁切、不横向溢出
- 商城和抽卡图片全部渲染，不出现断链、空白或被过度放大的模糊图

**回归断言**

- window resize 到 768px 再回 1920px，布局正确恢复
- view 切换无白屏闪烁（< 100ms）
- `shop-gacha-layout-diagnostics` 的 MacBook Air 截图和人工 HP-14 artifact 结论一致


#### Operator Sign-Off

- [ ] Pass
- [ ] Fail
- Screenshot(s):
- Video clip(s):
- Reward / quota observations:
- Animation / feel notes:
- Launch readiness caseReview note:
- Artifact sha256:
- Bug link(s):

### E2E-PP-HP-15 注销 → 重登 → state 恢复

- Required artifact basename: `E2E-PP-HP-15`

#### Plan Checkpoints

**前置**

- 已登录用户 qa_bound_001，有完整 state

**步骤**

1. sidebar【注销】
2. 跳到 /login
3. 输入手机号+密码登录
4. 检查首页、仓库、学习进度

**期望**

- 注销后 localStorage 清干净
- 重登后 active 精灵、仓库、学习记录全部恢复
- 不残留旧 session（task #56）

**回归断言**

- 跨账号切换：A 注销 → B 登录，B 看不到 A 的任何数据
- 注销不应清掉本地缓存的全局配置（如音量）


#### Operator Sign-Off

- [ ] Pass
- [ ] Fail
- Screenshot(s):
- Video clip(s):
- Reward / quota observations:
- Animation / feel notes:
- Launch readiness caseReview note:
- Artifact sha256:
- Bug link(s):

## Evidence Command After The Manual Run

Run this only after all 15 Happy Path cases above are truly pass and the three human review boxes are checked:

```bash
npm run prelaunch:manual-e2e-evidence -- \
  --operator "<测试人>" \
  --url "<正式或预发 URL>" \
  --browser "<浏览器 / 设备>" \
  --all-pass \
  --animation-reviewed \
  --rewards-reviewed \
  --feel-reviewed \
  --artifact-dir docs/prelaunch/manual-e2e-artifacts-YYYY-MM-DD \
  --require-artifacts \
  --notes "artifacts: docs/prelaunch/manual-e2e-artifacts-YYYY-MM-DD/; launch readiness: manual-e2e-launch-readiness.json" \
  --report docs/prelaunch/manual-e2e-evidence-YYYY-MM-DD.json \
  --json
```

