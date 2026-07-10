#!/usr/bin/env node
import 'dotenv/config';
import { collectEnvWarnings, collectProductionEnvErrors } from '../server/env-guard.mjs';

const env = { ...process.env, NODE_ENV: 'production' };
const warnings = collectEnvWarnings(env);
const errors = collectProductionEnvErrors(env);

if (warnings.length) {
  console.warn('Qwish production env warnings:');
  for (const item of warnings) console.warn(`- ${item}`);
}

if (errors.length) {
  console.error('Qwish production env check failed:');
  for (const item of errors) console.error(`- ${item}`);
  process.exit(1);
}

console.log('Qwish production env check passed.');
