// server/store/extended-schema.mjs
//
// v1.4.0 全量数据表 schema 扩展（陆衡 / 2026-05-24）
//
// 背景：
//   NG 强调"所有数据层面的东西都建表存储"。v1.3.x 期间新增的若干 db.* 字段
//   还停留在 mysql-store.mjs 的 users.<JSON 列> 里裸 JSON 跟随，从未规范化建表，
//   导致：
//     - admin 查不出 membership / equipment 维度的聚合
//     - DATA_STORE=mysql 切换后这些数据全靠 users.profile / users.<json> 兜底，
//       SQL 不可索引，不可外键级联
//     - 班级（classes）连一行 mysql 都进不去（json-store 顶层数组）
//
// 本模块职责：
//   * 输出每张新表的 DDL（IF NOT EXISTS，幂等）
//   * 提供 ensureExtendedSchema(conn) 给 setup-mysql.mjs / store load 阶段调用
//   * 提供逐表 migrateXxx(conn, db) 给 migrate-db-json-mysql.mjs 调用
//
// 不在本模块管：
//   * questions / question_templates 等 v1.3.1 已迁的题库表（见 mysql-schema.sql）
//   * knowledge_ladder_questions（见 knowledge-ladder-mysql.mjs，v1.3.10 已建）
//
// 全部 InnoDB + utf8mb4。所有外键都 ON DELETE CASCADE 走用户/学校删除流。

// ============================================================
// 0. DDL 集合
// ============================================================

// 用户会员（V1=10|V2=20|V3=30 元；NG v1.3.2）
export const DDL_USER_MEMBERSHIPS = `CREATE TABLE IF NOT EXISTS user_memberships (
  user_id INT NOT NULL PRIMARY KEY,
  tier VARCHAR(8) NOT NULL DEFAULT 'free',
  expires_at DATETIME NULL,
  auto_renew TINYINT(1) NOT NULL DEFAULT 0,
  purchased_at DATETIME NULL,
  history JSON NOT NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_user_memberships_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_user_memberships_tier_expires (tier, expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`;

// 用户知识天梯进度（沈喆 v1.3.0；陆衡 v1.3.2 加日限）
export const DDL_USER_KNOWLEDGE_LADDER_PROGRESS = `CREATE TABLE IF NOT EXISTS user_knowledge_ladder_progress (
  user_id INT NOT NULL PRIMARY KEY,
  total_answered INT NOT NULL DEFAULT 0,
  correct_answered INT NOT NULL DEFAULT 0,
  today_answered INT NOT NULL DEFAULT 0,
  today_date_key DATE NULL,
  last_answered_at DATETIME(3) NULL,
  answered_question_ids JSON NOT NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_uklp_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_uklp_today (today_date_key, today_answered),
  INDEX idx_uklp_last_answered (last_answered_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`;

// 装备模板（陆衡 v1.3.0；db.equipmentItems[]）
export const DDL_EQUIPMENT_TEMPLATES = `CREATE TABLE IF NOT EXISTS equipment_items_templates (
  id INT NOT NULL PRIMARY KEY,
  name VARCHAR(64) NOT NULL,
  slot VARCHAR(16) NOT NULL,
  rarity VARCHAR(16) NOT NULL DEFAULT 'common',
  base_stats JSON NOT NULL,
  source VARCHAR(16) NOT NULL DEFAULT 'seed',
  created_at DATETIME NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  INDEX idx_eit_slot_rarity (slot, rarity),
  INDEX idx_eit_source (source)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`;

// 用户装备库存（db.users[].equipmentInventory[]）
//   id 用字符串 PK（用户端生成；既有 ladder 用 inv-<ts>-<rand>）
//   template_id 弱 FK：模板可能在线删除，做软引用不强制 FK
export const DDL_USER_EQUIPMENT_INVENTORY = `CREATE TABLE IF NOT EXISTS user_equipment_inventory (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  user_id INT NOT NULL,
  template_id INT NULL,
  name VARCHAR(64) NOT NULL,
  slot VARCHAR(16) NOT NULL,
  rarity VARCHAR(16) NOT NULL DEFAULT 'common',
  base_stats JSON NOT NULL,
  attached_to_pet_id VARCHAR(64) NULL,
  acquired_at DATETIME NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_uei_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_uei_user_slot (user_id, slot),
  INDEX idx_uei_user_pet (user_id, attached_to_pet_id),
  INDEX idx_uei_template (template_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`;

// 宠物装备槽快照（db.users[].pokemon[].equipment{helmet,...}）
//   主键 (pet_instance_id, slot) -- 一只宠物每个槽位最多一件
//   equipment_id 弱引用 user_equipment_inventory.id（同样不强 FK，避免迁移顺序耦合）
export const DDL_PET_EQUIPMENT_SLOTS = `CREATE TABLE IF NOT EXISTS pet_equipment_slots (
  user_id INT NOT NULL,
  pet_instance_id VARCHAR(64) NOT NULL,
  slot VARCHAR(16) NOT NULL,
  equipment_id VARCHAR(64) NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (pet_instance_id, slot),
  INDEX idx_pes_user (user_id),
  INDEX idx_pes_equipment (equipment_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`;

// 班级（韩明 v1.3.1；db.classes[]）
//   head_teacher_id 弱引用 users.id（教师离职不级联）
export const DDL_CLASSES = `CREATE TABLE IF NOT EXISTS classes (
  id INT NOT NULL PRIMARY KEY,
  name VARCHAR(60) NOT NULL,
  school_id INT NULL,
  grade TINYINT NULL,
  head_teacher_id INT NULL,
  student_ids JSON NOT NULL,
  created_at DATETIME NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_classes_school FOREIGN KEY (school_id) REFERENCES schools(id) ON DELETE SET NULL,
  INDEX idx_classes_school_grade (school_id, grade),
  INDEX idx_classes_head_teacher (head_teacher_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`;

// v1.4.0 沈喆：DeepSeek prompt 模板（v1.3.51 起 admin 可编辑）
//   背景：v1.3.51 起把 prompt 模板挪到 db.promptTemplates 数组，admin 后台可编辑。
//   v1.3.55 root cause（NG 实测"prompt 编辑器看不到内容"）：mysql-store.mjs loadDb 不持久化
//   promptTemplates，mutateDb 写入是临时内存，saveMysqlDb 不落 SQL → 重启即丢。
//   本表为权威源，hydrator 灌回 db.promptTemplates，persister UPSERT 写回。
//   id 用字符串 PK（兼容 seed 的 `default-<scenario>-<subj|all>-<bucket|all>` 与运行时 `pt-<ts>-<rand>`）
//   history JSON 兜底（最多 30 条版本快照）；is_global=1 对应 subject=null && ageBucket=null。
export const DDL_PROMPT_TEMPLATES = `CREATE TABLE IF NOT EXISTS prompt_templates (
  id VARCHAR(96) NOT NULL PRIMARY KEY,
  scenario VARCHAR(32) NOT NULL,
  subject VARCHAR(32) NULL,
  age_bucket VARCHAR(32) NULL,
  template MEDIUMTEXT NOT NULL,
  description VARCHAR(256) NULL,
  version INT NOT NULL DEFAULT 1,
  is_global TINYINT(1) NOT NULL DEFAULT 0,
  history JSON NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  INDEX idx_pt_scenario_subj_age (scenario, subject, age_bucket),
  INDEX idx_pt_global (is_global)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`;

// v1.4.1 陆衡：订单真表（membership 购买 / 装备购买 / 退款审核）
//   背景：v1.3.2 起 db.orders[] 一直只在内存里 push，无 DDL 无 hydrator 无 persister —— 第 23 坑 dead DDL 极致版。
//   NG 现场反馈"前台购买会员，弹出审核中，后台没有要审核的内容"：membership.mjs push 到 db.orders[]，
//   server 重启或 admin GET /api/admin/orders 时读 mysql-store 重 hydrate 出来的 db.orders（空），→ 后台永远 0。
//   本表为权威源，hydrator 灌回 db.orders[]，persister UPSERT 写回；status pending|paid|refunded|failed。
//   id 为业务订单号（membership 实战形如 ORD-20260525-ABCDE，扩到 40 字符兼容更长的 provider 拼接）。
//   amount 单位为分（CNY）；meta JSON 兜 tier/months/planName 等非通用字段。
//   外键级联：用户删除一并清掉历史订单（与 user_memberships 一致）。
export const DDL_ORDERS = `CREATE TABLE IF NOT EXISTS orders (
  id VARCHAR(40) NOT NULL PRIMARY KEY,
  user_id INT NOT NULL,
  product_type VARCHAR(16) NOT NULL,
  product_id VARCHAR(64) NOT NULL,
  amount INT NOT NULL DEFAULT 0,
  currency VARCHAR(8) NOT NULL DEFAULT 'CNY',
  payment_provider VARCHAR(16) NOT NULL DEFAULT 'wechat',
  provider_order_id VARCHAR(128) NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'pending',
  meta JSON NULL,
  refund_reason VARCHAR(255) NULL,
  paid_at DATETIME NULL,
  refunded_at DATETIME NULL,
  created_at DATETIME NOT NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  INDEX idx_orders_user_status (user_id, status),
  INDEX idx_orders_status_created (status, created_at),
  INDEX idx_orders_product (product_type, product_id),
  UNIQUE KEY uq_orders_provider_order_id (provider_order_id),
  CONSTRAINT fk_orders_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`;

// v1.4.6 陆衡（全员 debug）：支付提供商配置真表 —— 第 23 坑 dead DDL 第 3 次复发治本
//   背景：v1.3.45 韩明的 store/payment-providers.mjs 一直靠 ensureProvidersSeeded(db) 给 db.paymentProviders 内存
//   兜底 seed 3 个 provider（wechat/alipay/apple-iap），没有任何 hydrator/persister。
//   后果：admin 在 /api/admin/payment-providers PATCH 写入的真凭证（mchKey/privateKey/sharedSecret）只活在
//   内存里，重启即丢；v1.4.1 orders 真表上线后，payment-callbacks.mjs 真接 SDK 时取不到配置 → 真支付全断。
//   本表为权威源；hydrator 灌回 db.paymentProviders，persister UPSERT 写回；3 个 PROVIDER_IDS 是 enum。
//   config 列存 JSON（mchId/mchKey/appId/sharedSecret 等敏感字段裸 JSON 跟随，无独立列），
//   admin 路径已做 mask 显示 + isMaskedPlaceholder 跳过覆盖（store/payment-providers.mjs line 92-96）。
export const DDL_PAYMENT_PROVIDERS = `CREATE TABLE IF NOT EXISTS payment_providers (
  id VARCHAR(32) NOT NULL PRIMARY KEY,
  type VARCHAR(32) NOT NULL,
  display_name VARCHAR(60) NOT NULL,
  enabled TINYINT(1) NOT NULL DEFAULT 0,
  sandbox_mode TINYINT(1) NOT NULL DEFAULT 1,
  config JSON NOT NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  INDEX idx_pp_enabled (enabled)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`;

// v1.4.28 陆衡（NG 反馈黑名单）：拒绝反馈的用户名单
export const DDL_FEEDBACK_BLACKLIST = `CREATE TABLE IF NOT EXISTS feedback_blacklist (
  user_id INT NOT NULL PRIMARY KEY,
  reason VARCHAR(200) NOT NULL DEFAULT '',
  blocked_by_admin_id INT NULL,
  blocked_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_fbl_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_fbl_blocked_at (blocked_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`;

// v1.4.27 陆衡（NG P0 Bug 反馈模块）：user_feedbacks 真表
//   背景：NG 在会员中心要"反馈入口邮件式给管理员"。v1.4.22 派工时未真落 —— 表/hydrator/persister 全缺，
//   反馈写入只活在 db.userFeedbacks 内存里，server 重启即丢，admin 后台拉到空数组 → 第 23 坑 dead DDL 第 4 次预防治本。
//   本表为权威源；hydrator 灌回 db.userFeedbacks[]，persister UPSERT 写回。
//   status: unread（用户提交默认） / read（admin 已阅） / replied（admin 已回复）。
//   admin_reply / admin_user_id / replied_at 三件套同步设置；CASCADE on user delete。
export const DDL_USER_FEEDBACKS = `CREATE TABLE IF NOT EXISTS user_feedbacks (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  content TEXT NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'unread' COMMENT 'unread/read/replied',
  admin_reply TEXT NULL,
  admin_user_id INT NULL COMMENT 'admin who replied',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  replied_at DATETIME(3) NULL,
  CONSTRAINT fk_user_feedbacks_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_user_feedbacks_user_created (user_id, created_at),
  INDEX idx_user_feedbacks_status (status, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`;

// ============================================================
// v1.5.0 陆衡（NG 代理系统）：7 张新表
// ============================================================
//   背景：NG v1.5.0 决策
//     - 代理头衔自动按 region 行政级别（省/市/区/县）生成：xx市代理 / xx区代理 / xx县代理
//     - 1 region 独家锁定 1 代理（cities.agent_id PK + unique）
//     - 代理费线下签约（admin mark-paid）；分佣 50% 净额（admin 可单独调）
//     - 邀请返现默认 5%（admin 可单独覆盖）
//     - 双层分佣防重复：城市池 = 订单净额 × 城市率；
//       邀请返现 = min(订单 × 邀请率, 城市池)；
//       城市代理实得 = 城市池 - 邀请返现
//     - 4 级行政（省/市/区/县），用户可不选县
//     - 提现微信扣 1% 手续费
//     - 代理本人消费不分佣
//     - 一级直推（禁多级）
//     - 代理到期 1 年默认，admin 可续期
//   全部 InnoDB + utf8mb4；用户删除 CASCADE。

// 1. agents 代理（user_id 唯一索引）
//   v1.5.0 陆衡（代理系统）：title 自动按 region 行政级别生成（"北京市代理"等，不用金银铜）。
//   city_id 弱引用 cities.id（cities.agent_id 才是真权威 1:1 锁，本字段做反查加速）。
//   licensed_at + licensed_until 在 admin mark-paid 时一次性设置；默认 1 年期；可续期。
//   status='active' 必须 licensed_until > NOW()，由 cron 改 'expired'；admin 手动 'paused'/'disabled'。
export const DDL_AGENTS = `CREATE TABLE IF NOT EXISTS agents (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL UNIQUE,
  title VARCHAR(60) NOT NULL DEFAULT '',
  city_id INT NULL,
  city_commission_rate DECIMAL(5,2) NOT NULL DEFAULT 50.00,
  license_fee_paid_cny DECIMAL(10,2) NOT NULL DEFAULT 0,
  licensed_at DATETIME NULL,
  licensed_until DATETIME NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'active',
  contracted_by_admin_id INT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_agents_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_agents_city (city_id),
  INDEX idx_agents_licensed_until (licensed_until),
  INDEX idx_agents_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`;

// 2. cities 4 级行政区划 + agent 独家锁
//   v1.5.0 陆衡（代理系统）：林墨 china-regions.json 一次性 seed 全国行政区划。
//   region_code 走 GB/T 2260-2007 国家标准（如 110000 北京市 / 110101 东城区）。
//   level 1=省/直辖市 / 2=市 / 3=区 / 4=县。parent_code 链路：4→3→2→1，省级 parent_code=NULL。
//   agent_id 弱引用 agents.id（agents.user_id 是真权威），1 region 独家。
//   注：不加 FK agent_id → agents.id，避免 agent 删除时级联清空 agent_id 字段，让 admin 手动 reset。
export const DDL_CITIES = `CREATE TABLE IF NOT EXISTS cities (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  region_code VARCHAR(20) NOT NULL UNIQUE,
  name VARCHAR(60) NOT NULL,
  level TINYINT NOT NULL,
  parent_code VARCHAR(20) NULL,
  agent_id INT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_cities_parent (parent_code),
  INDEX idx_cities_level (level),
  INDEX idx_cities_agent (agent_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`;

// 3. invite_codes 每用户 1 个 6 位邀请码（user_id 唯一）
//   v1.5.0 陆衡（代理系统）：用户首次访问 /invite 自动生成 6 位 base36 邀请码（code 唯一）。
//   invite_commission_rate 默认 5%；admin 可单独覆盖（"明星 KOL 8%"等）。
//   一级直推：被邀请人注册时写 invite_bindings 行（invitee_user_id PK）防多重绑定。
export const DDL_INVITE_CODES = `CREATE TABLE IF NOT EXISTS invite_codes (
  user_id INT NOT NULL PRIMARY KEY,
  code VARCHAR(8) NOT NULL UNIQUE,
  invite_commission_rate DECIMAL(5,2) NOT NULL DEFAULT 5.00,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_invite_codes_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`;

// 4. invite_bindings 谁邀请谁（被邀请人 PK 防多重绑定，一级直推）
//   v1.5.0 陆衡（代理系统）：注册时使用 invite_code 触发；后端校验 invitee != inviter；
//   inviter_user_id 必须有 invite_codes 行。
//   PK invitee_user_id 保证一个用户只能被绑定一次（防止多级链 / 防止刷邀请）。
export const DDL_INVITE_BINDINGS = `CREATE TABLE IF NOT EXISTS invite_bindings (
  invitee_user_id INT NOT NULL PRIMARY KEY,
  inviter_user_id INT NOT NULL,
  bound_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_inv_bind_invitee FOREIGN KEY (invitee_user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_inv_bind_inviter (inviter_user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`;

// 5. user_wallet 钱包
//   v1.5.0 陆衡（代理系统）：每个用户最多 1 行；user_id PK。
//   - balance_cny：可消费（购买会员/装备抵扣）可提现。
//   - pending_cny：7 天保护期（订单完成后先入 pending，7 天后由 cron 转入 balance）。
//   - withdrawn_cny：累计已成功提现额（统计用）；spent_cny：累计已消费抵扣（统计用）。
//   写法：commission settle / withdraw approve / membership purchase 三处真改，靠 mutateDb mutex 单进程串行。
//   注：不加任何 amount > 0 CHECK 约束，避免迁移期负数兜底差异。
export const DDL_USER_WALLET = `CREATE TABLE IF NOT EXISTS user_wallet (
  user_id INT NOT NULL PRIMARY KEY,
  balance_cny DECIMAL(12,2) NOT NULL DEFAULT 0,
  pending_cny DECIMAL(12,2) NOT NULL DEFAULT 0,
  withdrawn_cny DECIMAL(12,2) NOT NULL DEFAULT 0,
  spent_cny DECIMAL(12,2) NOT NULL DEFAULT 0,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_user_wallet FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`;

// 6. commission_history 分佣流水（含双层 source 区分）
//   v1.5.0 陆衡（代理系统）：每笔订单可能产生 0/1/2 行：
//     - 邀请返现：source='invite', beneficiary=inviter
//     - 城市分佣：source='city',   beneficiary=city_agent_user_id
//   净额公式（林墨实现）：
//     net = order_amount - payment_fee（支付通道手续费）
//     city_pool = net × city_commission_rate
//     invite_payout = min(order_amount × invite_commission_rate, city_pool)
//     city_payout   = city_pool - invite_payout
//   status: pending（订单完成 → 7 天保护）/ settled（7 天后由 cron → wallet）/ refunded（用户退款 → 反扣）。
//   notes 兜底记 "合并自买" / "城市池扣邀请返现 X 元" 等账本说明。
//   代理本人消费不分佣：林墨 settle 前判断 payer_user_id != beneficiary_user_id。
export const DDL_COMMISSION_HISTORY = `CREATE TABLE IF NOT EXISTS commission_history (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  beneficiary_user_id INT NOT NULL,
  source VARCHAR(16) NOT NULL,
  order_id VARCHAR(64) NOT NULL,
  payer_user_id INT NOT NULL,
  order_amount_cny DECIMAL(10,2) NOT NULL,
  net_amount_cny DECIMAL(10,2) NOT NULL,
  rate_percent DECIMAL(5,2) NOT NULL,
  commission_cny DECIMAL(10,2) NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'pending',
  settled_at DATETIME NULL,
  refunded_at DATETIME NULL,
  notes VARCHAR(200) NOT NULL DEFAULT '',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX idx_ch_beneficiary (beneficiary_user_id),
  INDEX idx_ch_order (order_id),
  INDEX idx_ch_status_created (status, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`;

// 7. withdraw_requests 提现申请（含 1% 微信手续费）
//   v1.5.0 陆衡（代理系统）：
//     wechat_fee_cny = round(amount × 1%, 2)（微信商家提现固定费率）
//     actual_payout_cny = amount - wechat_fee
//   status: requested → approved（admin 审）→ paid（admin 线下打款回写）/ rejected。
//   只允许 wallet.balance_cny >= amount 时 submit；submit 时同时锁定 balance（减掉）；
//   rejected 时反退。NG 决定不做"自动到账"，全部线下打款 + admin mark-paid。
export const DDL_WITHDRAW_REQUESTS = `CREATE TABLE IF NOT EXISTS withdraw_requests (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  amount_cny DECIMAL(10,2) NOT NULL,
  wechat_fee_cny DECIMAL(10,2) NOT NULL,
  actual_payout_cny DECIMAL(10,2) NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'requested',
  reject_reason VARCHAR(200) NULL,
  requested_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  paid_at DATETIME NULL,
  paid_by_admin_id INT NULL,
  CONSTRAINT fk_wr_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_wr_user_status (user_id, status),
  INDEX idx_wr_status_requested (status, requested_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`;

// v1.7.x 韩明（NG 多角色 — 教育局/校长归属持久化）：education_bureaus 真表 —— 第 23 坑 dead DDL 预防
//   背景：db.educationBureaus[] 整张表 + schools.principalUserId / schools.bureauId 三件
//   一直只在 json-store.mjs 顶层兜底，DATA_STORE=mysql 模式下完全不落库，重启即丢。
//   本表为权威源；hydrator 灌回 db.educationBureaus[] + nextBureauId，persister UPSERT 写回 + KEEP-set 反删。
//   字段对齐 json-store.mjs 里 bureau 对象：id / name / city / officerIds[] / schoolIds[] / createdAt。
//   officer_ids / school_ids 用 JSON 列（弱引用 users.id / schools.id，不强 FK 避免删除级联清空）。
export const DDL_EDUCATION_BUREAUS = `CREATE TABLE IF NOT EXISTS education_bureaus (
  id INT NOT NULL PRIMARY KEY,
  name VARCHAR(120) NOT NULL DEFAULT '',
  city VARCHAR(60) NOT NULL DEFAULT '',
  officer_ids JSON NOT NULL,
  school_ids JSON NOT NULL,
  created_at DATETIME NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  INDEX idx_education_bureaus_city (city)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`;

// 全部 DDL，外部 schema_setup 顺序执行（顺序：先父再子）
export const ALL_DDL = [
  DDL_USER_MEMBERSHIPS,
  DDL_USER_KNOWLEDGE_LADDER_PROGRESS,
  DDL_EQUIPMENT_TEMPLATES,
  DDL_USER_EQUIPMENT_INVENTORY,
  DDL_PET_EQUIPMENT_SLOTS,
  DDL_CLASSES,
  DDL_PROMPT_TEMPLATES,    // v1.4.0 沈喆
  DDL_ORDERS,              // v1.4.1 陆衡
  DDL_PAYMENT_PROVIDERS,   // v1.4.6 陆衡（全员 debug） — 第 23 坑第 3 次复发治本
  DDL_USER_FEEDBACKS,      // v1.4.27 陆衡（NG P0 Bug 反馈模块）
  DDL_FEEDBACK_BLACKLIST,  // v1.4.28 陆衡（NG 反馈黑名单）
  // v1.5.0 陆衡（NG 代理系统）：7 张新表
  DDL_AGENTS,              // v1.5.0 代理（user_id 唯一）
  DDL_CITIES,              // v1.5.0 4 级行政区划 + agent 1:1 锁
  DDL_INVITE_CODES,        // v1.5.0 每用户 1 个 6 位邀请码
  DDL_INVITE_BINDINGS,     // v1.5.0 谁邀请谁（一级直推 PK 防多重）
  DDL_USER_WALLET,         // v1.5.0 钱包（balance/pending/withdrawn/spent 4 段）
  DDL_COMMISSION_HISTORY,  // v1.5.0 分佣流水（invite/city 双 source）
  DDL_WITHDRAW_REQUESTS,   // v1.5.0 提现申请（1% 微信手续费）
  DDL_EDUCATION_BUREAUS,   // v1.7.x 韩明（NG 教育局/校长归属持久化）
];

// ============================================================
// 1. 列扩展辅助
// ============================================================

async function ensureColumn(conn, table, column, definition) {
  const [rows] = await conn.query(
    `SELECT COUNT(*) AS count FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND COLUMN_NAME=?`,
    [table, column]
  );
  if (Number(rows?.[0]?.count || 0) === 0) {
    await conn.query(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

async function ensureIndex(conn, table, indexName, columnsExpr) {
  const [rows] = await conn.query(
    `SELECT COUNT(*) AS count FROM INFORMATION_SCHEMA.STATISTICS
       WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND INDEX_NAME=?`,
    [table, indexName]
  );
  if (Number(rows?.[0]?.count || 0) === 0) {
    await conn.query(`ALTER TABLE ${table} ADD INDEX ${indexName} (${columnsExpr})`);
  }
}

async function ensureUniqueIndex(conn, table, indexName, columnsExpr) {
  const [rows] = await conn.query(
    `SELECT COUNT(*) AS count FROM INFORMATION_SCHEMA.STATISTICS
       WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND INDEX_NAME=?`,
    [table, indexName]
  );
  if (Number(rows?.[0]?.count || 0) === 0) {
    await conn.query(`ALTER TABLE ${table} ADD UNIQUE INDEX ${indexName} (${columnsExpr})`);
  }
}

async function ensureVarcharMinLength(conn, table, column, minLength) {
  const [rows] = await conn.query(
    `SELECT CHARACTER_MAXIMUM_LENGTH AS maxLength, IS_NULLABLE AS isNullable
       FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND COLUMN_NAME=?`,
    [table, column]
  );
  const currentLength = Number(rows?.[0]?.maxLength || 0);
  if (currentLength > 0 && currentLength < minLength) {
    const nullable = rows?.[0]?.isNullable === 'NO' ? 'NOT NULL' : 'NULL';
    await conn.query(`ALTER TABLE ${table} MODIFY COLUMN ${column} VARCHAR(${minLength}) ${nullable}`);
  }
}

// ============================================================
// 2. 主入口：建全部新表 + 给 users 加 last_active_at
// ============================================================

export async function ensureExtendedSchema(conn) {
  if (!conn || typeof conn.query !== 'function') {
    throw new Error('ensureExtendedSchema: invalid mysql conn');
  }
  for (const ddl of ALL_DDL) {
    await conn.query(ddl);
  }
  // users.last_active_at（许斌 v1.3.1）—— 老库可能没这个列，加索引
  await ensureColumn(conn, 'users', 'last_active_at', 'DATETIME(3) NULL');
  await ensureIndex(conn, 'users', 'idx_users_last_active_at', 'last_active_at');

  // 陆衡 v1.3.49（admin 审查）：admin 按 role 过滤 + 按 disabled 过滤是最常见组合。
  // 加复合索引（mysql-schema.sql 只单独存在 idx_users_role 和 idx_users_disabled，
  // 复合 query 还是要全表扫）。verifyStatus/classId 现存 meta JSON 列里，
  // 没法直接加 BTREE 索引，建议 v1.5 拆出独立列再加索引。
  await ensureIndex(conn, 'users', 'idx_users_role_disabled', 'role, disabled');
  await ensureIndex(conn, 'users', 'idx_users_school_role', 'school_id, role');
  // 班级聚合常按 (school_id, grade) 二维分桶，叠加 head_teacher_id 单查询的索引已经在 DDL_CLASSES 里。

  // 支付防重放：渠道真实交易单号只能兑现一次。MySQL UNIQUE 允许多个 NULL。
  await ensureVarcharMinLength(conn, 'orders', 'provider_order_id', 128);
  await ensureUniqueIndex(conn, 'orders', 'uq_orders_provider_order_id', 'provider_order_id');

  // v1.7.x 韩明（NG 教育局/校长归属持久化）：schools 加 principal_user_id / bureau_id 两列。
  //   两件一直只在 json-store.mjs 兜底，mysql 模式不落库 → 校长任命 + 学校归属教育局重启即丢。
  //   弱引用 users.id / education_bureaus.id（不强 FK：校长离职 / 教育局重组不级联清空学校行）。
  await ensureColumn(conn, 'schools', 'principal_user_id', 'INT NULL');
  await ensureColumn(conn, 'schools', 'bureau_id', 'INT NULL');
  await ensureIndex(conn, 'schools', 'idx_schools_bureau', 'bureau_id');
}

// ============================================================
// 3. 迁移函数（migrate-db-json-mysql.mjs 调用）
//    每个函数都先 DELETE 再 INSERT，幂等。
// ============================================================

function optionalDate(value) {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

export async function migrateMemberships(conn, db) {
  await conn.query('DELETE FROM user_memberships');
  let count = 0;
  for (const u of db.users || []) {
    const m = u.membership;
    if (!m || typeof m !== 'object') continue;
    await conn.execute(
      `INSERT INTO user_memberships (user_id, tier, expires_at, auto_renew, purchased_at, history)
       VALUES (?, ?, ?, ?, ?, CAST(? AS JSON))`,
      [
        Number(u.id),
        String(m.tier || 'free').slice(0, 8),
        optionalDate(m.expiresAt),
        m.autoRenew ? 1 : 0,
        optionalDate(m.purchasedAt),
        JSON.stringify(Array.isArray(m.history) ? m.history : []),
      ]
    );
    count++;
  }
  return count;
}

export async function migrateKnowledgeLadderProgress(conn, db) {
  await conn.query('DELETE FROM user_knowledge_ladder_progress');
  let count = 0;
  for (const u of db.users || []) {
    const kl = u.knowledgeLadder;
    if (!kl || typeof kl !== 'object') continue;
    await conn.execute(
      `INSERT INTO user_knowledge_ladder_progress
         (user_id, total_answered, correct_answered, today_answered, today_date_key,
          last_answered_at, answered_question_ids)
       VALUES (?, ?, ?, ?, ?, ?, CAST(? AS JSON))`,
      [
        Number(u.id),
        Number(kl.totalAnswered || 0),
        Number(kl.correctAnswered || 0),
        Number(kl.todayAnswered || 0),
        kl.todayDateKey || null,
        optionalDate(kl.lastAnsweredAt),
        JSON.stringify(Array.isArray(kl.answeredQuestionIds) ? kl.answeredQuestionIds : []),
      ]
    );
    count++;
  }
  return count;
}

export async function migrateEquipmentTemplates(conn, db) {
  await conn.query('DELETE FROM equipment_items_templates');
  let count = 0;
  for (const t of db.equipmentItems || []) {
    if (!Number.isFinite(Number(t.id))) continue;
    await conn.execute(
      `INSERT INTO equipment_items_templates
         (id, name, slot, rarity, base_stats, source, created_at)
       VALUES (?, ?, ?, ?, CAST(? AS JSON), ?, ?)`,
      [
        Number(t.id),
        String(t.name || '').slice(0, 64),
        String(t.slot || '').slice(0, 16),
        String(t.rarity || 'common').slice(0, 16),
        JSON.stringify(t.baseStats || {}),
        String(t.source || 'seed').slice(0, 16),
        optionalDate(t.createdAt),
      ]
    );
    count++;
  }
  return count;
}

export async function migrateUserEquipmentInventory(conn, db) {
  await conn.query('DELETE FROM user_equipment_inventory');
  let count = 0;
  for (const u of db.users || []) {
    const inv = Array.isArray(u.equipmentInventory) ? u.equipmentInventory : [];
    for (const item of inv) {
      const id = String(item.id || '').trim();
      if (!id) continue;
      await conn.execute(
        `INSERT INTO user_equipment_inventory
           (id, user_id, template_id, name, slot, rarity, base_stats, attached_to_pet_id, acquired_at)
         VALUES (?, ?, ?, ?, ?, ?, CAST(? AS JSON), ?, ?)`,
        [
          id,
          Number(u.id),
          Number.isFinite(Number(item.templateId)) ? Number(item.templateId) : null,
          String(item.name || '').slice(0, 64),
          String(item.slot || '').slice(0, 16),
          String(item.rarity || 'common').slice(0, 16),
          JSON.stringify(item.baseStats || {}),
          item.attachedToPetId ? String(item.attachedToPetId).slice(0, 64) : null,
          optionalDate(item.acquiredAt),
        ]
      );
      count++;
    }
  }
  return count;
}

export async function migratePetEquipmentSlots(conn, db) {
  await conn.query('DELETE FROM pet_equipment_slots');
  let count = 0;
  for (const u of db.users || []) {
    for (const pet of u.pokemon || []) {
      const eq = pet?.equipment;
      if (!eq || typeof eq !== 'object') continue;
      const petId = pet.instanceId;
      if (!petId) continue;
      for (const [slot, equipmentId] of Object.entries(eq)) {
        // 即使 equipmentId 为 null，也记录槽位（前端 9 槽都要展示）
        await conn.execute(
          `INSERT INTO pet_equipment_slots (user_id, pet_instance_id, slot, equipment_id)
           VALUES (?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE equipment_id=VALUES(equipment_id), user_id=VALUES(user_id)`,
          [
            Number(u.id),
            String(petId).slice(0, 64),
            String(slot).slice(0, 16),
            equipmentId ? String(equipmentId).slice(0, 64) : null,
          ]
        );
        count++;
      }
    }
  }
  return count;
}

export async function migrateClasses(conn, db) {
  await conn.query('DELETE FROM classes');
  let count = 0;
  for (const c of db.classes || []) {
    if (!Number.isFinite(Number(c.id))) continue;
    await conn.execute(
      `INSERT INTO classes
         (id, name, school_id, grade, head_teacher_id, student_ids, created_at)
       VALUES (?, ?, ?, ?, ?, CAST(? AS JSON), ?)`,
      [
        Number(c.id),
        String(c.name || '').slice(0, 60),
        Number.isFinite(Number(c.schoolId)) ? Number(c.schoolId) : null,
        Number.isFinite(Number(c.grade)) ? Number(c.grade) : null,
        Number.isFinite(Number(c.headTeacherId || c.homeroomTeacherId))
          ? Number(c.headTeacherId || c.homeroomTeacherId)
          : null,
        JSON.stringify(Array.isArray(c.studentIds) ? c.studentIds : []),
        optionalDate(c.createdAt),
      ]
    );
    count++;
  }
  return count;
}

export async function migrateEducationBureaus(conn, db) {
  // v1.7.x 韩明（NG 教育局/校长归属持久化）：db.educationBureaus[] → education_bureaus 表。
  //   字段对齐 json-store.mjs bureau 对象：id / name / city / officerIds[] / schoolIds[] / createdAt。
  await conn.query('DELETE FROM education_bureaus');
  let count = 0;
  for (const b of db.educationBureaus || []) {
    if (!Number.isFinite(Number(b.id))) continue;
    await conn.execute(
      `INSERT INTO education_bureaus (id, name, city, officer_ids, school_ids, created_at)
       VALUES (?, ?, ?, CAST(? AS JSON), CAST(? AS JSON), ?)`,
      [
        Number(b.id),
        String(b.name || '').slice(0, 120),
        String(b.city || '').slice(0, 60),
        JSON.stringify(Array.isArray(b.officerIds) ? b.officerIds : []),
        JSON.stringify(Array.isArray(b.schoolIds) ? b.schoolIds : []),
        optionalDate(b.createdAt),
      ]
    );
    count++;
  }
  return count;
}

export async function migrateSchoolPrincipalBureau(conn, db) {
  // v1.7.x 韩明（NG 教育局/校长归属持久化）：把 db.schools[].principalUserId / bureauId
  //   回填到 schools 表已存在行（不创建新行；schools 行由 reconcileSchools/迁移主流程负责）。
  let count = 0;
  for (const s of db.schools || []) {
    if (!Number.isFinite(Number(s.id))) continue;
    const principal = Number.isFinite(Number(s.principalUserId)) ? Number(s.principalUserId) : null;
    const bureau = Number.isFinite(Number(s.bureauId)) ? Number(s.bureauId) : null;
    if (principal == null && bureau == null) continue;
    await conn.execute(
      `UPDATE schools SET principal_user_id=?, bureau_id=? WHERE id=?`,
      [principal, bureau, Number(s.id)]
    );
    count++;
  }
  return count;
}

export async function migrateUsersLastActive(conn, db) {
  // 更新已存在的 users 行，不创建新行
  let count = 0;
  for (const u of db.users || []) {
    const ts = optionalDate(u.lastActiveAt);
    if (!ts) continue;
    await conn.execute(`UPDATE users SET last_active_at=? WHERE id=?`, [ts, Number(u.id)]);
    count++;
  }
  return count;
}

// ============================================================
// 4. 一键迁全部
// ============================================================
export async function migrateAllExtended(conn, db) {
  return {
    memberships: await migrateMemberships(conn, db),
    knowledgeLadderProgress: await migrateKnowledgeLadderProgress(conn, db),
    equipmentTemplates: await migrateEquipmentTemplates(conn, db),
    userEquipmentInventory: await migrateUserEquipmentInventory(conn, db),
    petEquipmentSlots: await migratePetEquipmentSlots(conn, db),
    classes: await migrateClasses(conn, db),
    educationBureaus: await migrateEducationBureaus(conn, db),
    schoolPrincipalBureau: await migrateSchoolPrincipalBureau(conn, db),
    usersLastActive: await migrateUsersLastActive(conn, db),
  };
}
