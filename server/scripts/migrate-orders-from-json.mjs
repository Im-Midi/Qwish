// server/scripts/migrate-orders-from-json.mjs
// v1.4.1 陆衡：把 server/data/db.json 的历史 orders[] 灌进 MySQL orders 表
// 用法：node server/scripts/migrate-orders-from-json.mjs
// 幂等（ON DUPLICATE KEY UPDATE）

import 'dotenv/config';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DB_JSON_PATH = path.join(__dirname, '..', 'data', 'db.json');
const PROVIDER_ORDER_ID_MAX_LENGTH = 128;

function providerOrderIdForSql(value, orderId) {
  if (!value) return null;
  const normalized = String(value).trim();
  if (!normalized) return null;
  if (normalized.length > PROVIDER_ORDER_ID_MAX_LENGTH) {
    throw new Error(`[migrate-orders] providerOrderId exceeds ${PROVIDER_ORDER_ID_MAX_LENGTH} characters for order ${orderId}`);
  }
  return normalized;
}

async function main() {
  let dbJson;
  try {
    const txt = await fs.readFile(DB_JSON_PATH, 'utf-8');
    dbJson = JSON.parse(txt);
  } catch (e) {
    console.log(`[migrate-orders] db.json 不存在或不可读：${e.message}（跳过）`);
    return;
  }
  const orders = Array.isArray(dbJson.orders) ? dbJson.orders : [];
  if (!orders.length) { console.log(`[migrate-orders] db.json 无 orders 历史，跳过`); return; }

  const conn = await mysql.createConnection({
    host: process.env.MYSQL_HOST || '127.0.0.1',
    port: Number(process.env.MYSQL_PORT || 3306),
    user: process.env.MYSQL_USER || 'pet_paradise',
    password: process.env.MYSQL_PASSWORD || 'pet_paradise_dev',
    database: process.env.MYSQL_DATABASE || 'pet_paradise_dev',
  });
  try {
    let n = 0;
    for (const o of orders) {
      if (!o || !o.id) continue;
      await conn.execute(
        `INSERT INTO orders (id, user_id, product_type, product_id, amount, currency, payment_provider,
                            provider_order_id, status, meta, refund_reason, paid_at, refunded_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, CAST(? AS JSON), ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           status=VALUES(status), meta=VALUES(meta), paid_at=VALUES(paid_at), refunded_at=VALUES(refunded_at)`,
        [
          String(o.id), Number(o.userId), String(o.productType || 'membership'),
          String(o.productId || ''), Number(o.amount || 0), String(o.currency || 'CNY'),
          String(o.paymentProvider || 'wechat'), providerOrderIdForSql(o.providerOrderId, o.id),
          String(o.status || 'pending'), JSON.stringify(o.meta || {}),
          o.refundReason || null,
          o.paidAt ? new Date(o.paidAt) : null,
          o.refundedAt ? new Date(o.refundedAt) : null,
          o.createdAt ? new Date(o.createdAt) : new Date(),
        ]
      );
      n++;
    }
    console.log(`[migrate-orders] migrated ${n} orders from db.json → MySQL orders table`);
  } finally { await conn.end(); }
}

main().catch(e => { console.error(e); process.exit(1); });
