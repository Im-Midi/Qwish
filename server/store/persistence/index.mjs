// server/store/persistence/index.mjs
// v1.4.0 陆衡：persistence barrel —— import 全部新表 hydrator/persister 模块
//
// 怎么用：
//   server/index.mjs 启动时 import 'server/store/persistence/index.mjs' 触发 register*。
//   每个 ./<name>.mjs 模块顶层 import 时调 registerHydrator / registerPersister /
//   registerSchemaInit（PM 张策在 mysql-store.mjs 加好的 v1.4 钩子）。
//
// 第 21 坑（文件互斥）：5 路真并发期间，部分模块可能还没建（Agent 进度差），
// ERR_MODULE_NOT_FOUND 静默 warn 即可，不能阻塞 boot。其它 import 错误 console.error。
//
// 第 11 坑（fallback）：MySQL 缺表 / 缺列时 hydrator/persister 自己 try/catch 走
// degrade。barrel 这一层只负责把模块拉进来。
const MODULES = [
  'memberships',                  // 陆衡（本批落）
  'prompt-templates',             // 沈喆
  'equipment',                    // 韩明
  'classes',                      // 林墨
  'knowledge-ladder-progress',    // 林墨
  'orders',                       // 陆衡 v1.4.1
  // v1.4.6 陆衡（全员 debug）：payment_providers 真表 — 第 23 坑第 3 次复发治本
  // dead DDL 真相：v1.3.45 韩明落 store/payment-providers.mjs 接通 admin 路由，
  // 但 hydrator/persister/DDL 全缺，admin PATCH 真凭证（mchKey/privateKey）重启即丢。
  'payment-providers',
  // v1.4.27 陆衡（NG P0 Bug 反馈模块）：user_feedbacks 真表 — 第 23 坑第 4 次预防治本
  // 会员中心反馈入口 v1.4.22 派工未真落，本轮 ship；db.userFeedbacks[] 走真表权威。
  'user-feedback',
  // v1.4.28 陆衡（NG 反馈黑名单）：feedback_blacklist 真表 — 拉黑用户拒发反馈
  'feedback-blacklist',
  // v1.5.0 陆衡（NG 代理系统）：7 张新表全部 hydrator/persister
  // dead DDL 第 5 次预防：DDL + hydrator + persister + register 4 件齐才算真持久化
  'agents',                 // 代理（user_id 唯一）
  'cities',                 // 4 级行政区划 + agent 1:1 锁
  'invite-codes',           // 每用户 1 个 6 位邀请码
  'invite-bindings',        // 谁邀请谁（一级直推）
  'user-wallet',            // 钱包 4 段
  'commission-history',     // 分佣流水（invite/city 双 source）
  'withdraw-requests',      // 提现申请（1% 微信手续费）
  // v1.7.2 陆衡（dead DDL 第 23 坑预防）：3 个新字段补真持久化（DDL+hydrator+persister+register 4 件齐）
  'class-join-requests',    // 申请入班记录 db.classJoinRequests[]
  'app-config',             // db.config 标量 KV（含 deepseekDailyLimit 每日上限）
  'prompt-template-backups',// prompt 模板备份快照 db.promptTemplateBackups[]
  // v1.7.x 韩明（NG 教育局/校长归属持久化）：education_bureaus 真表（dead DDL 第 23 坑预防）
  'education-bureaus',       // db.educationBureaus[] + nextBureauId
];

for (const name of MODULES) {
  try {
    await import(`./${name}.mjs`);
  } catch (e) {
    if (e && (e.code === 'ERR_MODULE_NOT_FOUND' || /Cannot find module/.test(String(e.message || '')))) {
      console.warn(`[persistence barrel] ${name}.mjs not loaded (module missing — likely WIP)`);
    } else {
      console.error(`[persistence barrel] ${name}.mjs load failed:`, e && e.message ? e.message : e);
    }
  }
}
