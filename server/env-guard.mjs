const PLACEHOLDER_SESSION_SECRETS = new Set([
  'change-me-for-local-dev',
  'test-secret',
  'ci-test-secret-32-chars-do-not-use-prod',
]);

const DANGEROUS_PRODUCTION_FLAGS = [
  'PET_PARADISE_ALLOW_FIRST_ADMIN',
  'PET_PARADISE_DISABLE_RATELIMIT',
  'PET_PARADISE_DISABLE_CSRF',
  'PET_PARADISE_DISABLE_MODE_GATING',
  'PET_PARADISE_DISABLE_STORE_LOCK',
  'PAYMENT_STUB_AUTO_PAID',
  'KNOWLEDGE_LADDER_FORCE_OPEN',
];

export function isTruthyEnv(value) {
  return ['1', 'true', 'yes', 'on'].includes(String(value ?? '').trim().toLowerCase());
}

function isProduction(env) {
  return String(env.NODE_ENV || '').trim().toLowerCase() === 'production';
}

function sessionSecretErrors(env) {
  const secret = String(env.SESSION_SECRET || '');
  if (!secret) return ['SESSION_SECRET 未设置'];
  if (PLACEHOLDER_SESSION_SECRETS.has(secret)) return ['SESSION_SECRET 仍是开发/测试占位值'];
  if (secret.length < 32) return ['SESSION_SECRET 长度必须 >= 32'];
  return [];
}

function adminPasswordErrors(env) {
  const password = String(env.PET_PARADISE_ADMIN_PASSWORD || '');
  if (!password) return ['PET_PARADISE_ADMIN_PASSWORD 未设置'];
  const hasUpper = /[A-Z]/.test(password);
  const hasLower = /[a-z]/.test(password);
  const hasDigit = /\d/.test(password);
  const hasSymbol = /[^A-Za-z0-9]/.test(password);
  if (password.length < 12 || !hasUpper || !hasLower || !hasDigit || !hasSymbol) {
    return ['PET_PARADISE_ADMIN_PASSWORD 必须 >= 12 位且包含大小写字母、数字和符号'];
  }
  return [];
}

export function collectEnvWarnings(env = process.env) {
  const warnings = [];

  if (!env.SESSION_SECRET) {
    warnings.push('SESSION_SECRET 未设置；服务端会拒绝启动。');
  } else if (PLACEHOLDER_SESSION_SECRETS.has(String(env.SESSION_SECRET))) {
    warnings.push('SESSION_SECRET 仍是开发/测试占位值。');
  } else if (String(env.SESSION_SECRET).length < 32) {
    warnings.push('SESSION_SECRET 长度不足 32，生产必须替换为强随机串。');
  }

  if (env.DATA_STORE === 'mysql') {
    const missing = ['MYSQL_HOST', 'MYSQL_USER', 'MYSQL_PASSWORD', 'MYSQL_DATABASE'].filter(k => !env[k]);
    if (missing.length) warnings.push(`DATA_STORE=mysql 但缺少：${missing.join(', ')}`);
    warnings.push('DATA_STORE=mysql 生产使用前必须先跑 MySQL smoke 和备份恢复演练。');
  }

  if (!env.PET_PARADISE_ADMIN_PASSWORD) {
    warnings.push('PET_PARADISE_ADMIN_PASSWORD 未设置；seed-admin 无法稳定创建管理员。');
  }

  return warnings;
}

export function collectProductionEnvErrors(env = process.env) {
  if (!isProduction(env)) return [];

  const errors = [
    ...sessionSecretErrors(env),
    ...adminPasswordErrors(env),
  ];

  for (const key of DANGEROUS_PRODUCTION_FLAGS) {
    if (isTruthyEnv(env[key])) errors.push(`生产环境禁止设置 ${key}=1/true`);
  }

  if (env.DATA_STORE === 'mysql') {
    const missing = ['MYSQL_HOST', 'MYSQL_USER', 'MYSQL_PASSWORD', 'MYSQL_DATABASE'].filter(k => !env[k]);
    if (missing.length) errors.push(`DATA_STORE=mysql 但缺少：${missing.join(', ')}`);
    if (env.MYSQL_PASSWORD === 'pet_paradise_dev') errors.push('生产环境 MYSQL_PASSWORD 不能使用 pet_paradise_dev');
  }

  return errors;
}

export function validateRuntimeEnv({ env = process.env, logger = console } = {}) {
  const warnings = collectEnvWarnings(env);
  const errors = collectProductionEnvErrors(env);

  if (warnings.length) {
    logger.warn('\n==================== Qwish env warnings ====================');
    for (const w of warnings) logger.warn('[env-warn]', w);
    logger.warn('===========================================================\n');
  }

  if (errors.length) {
    const err = new Error('生产环境配置不安全，拒绝启动');
    err.code = 'ENV_PRODUCTION_UNSAFE';
    err.errors = errors;
    throw err;
  }

  return { warnings, errors };
}
