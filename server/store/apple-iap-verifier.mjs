import { readFile } from 'node:fs/promises';
import path from 'node:path';
import {
  Environment,
  SignedDataVerifier,
  VerificationStatus,
} from '@apple/app-store-server-library';

const DEFAULT_BUNDLE_ID = 'com.qwish.petparadise';
const BUNDLED_ROOT_CERTIFICATES = [
  new URL('../config/apple-root-certificates/AppleRootCA-G2.cer', import.meta.url),
  new URL('../config/apple-root-certificates/AppleRootCA-G3.cer', import.meta.url),
];

let bundledRootsPromise = null;
const verifierCache = new Map();

function positiveInteger(value) {
  const normalized = String(value || '').trim();
  if (!/^\d+$/.test(normalized)) return null;
  const number = Number(normalized);
  return Number.isSafeInteger(number) && number > 0 ? number : null;
}

function normalizedEnvironment(value) {
  const normalized = String(value || 'auto').trim().toLowerCase();
  return ['auto', 'sandbox', 'production', 'xcode'].includes(normalized) ? normalized : null;
}

function configurationError(message) {
  return Object.assign(new Error(message), {
    status: 500,
    code: 'APPLE_IAP_CONFIGURATION_ERROR',
  });
}

function verificationError(message, status = 400, attempts = []) {
  return Object.assign(new Error(message), {
    status,
    code: status === 503 ? 'APPLE_IAP_VERIFICATION_UNAVAILABLE' : 'APPLE_IAP_JWS_INVALID',
    attempts,
  });
}

export function appleIapVerificationConfig(env = process.env) {
  const environment = normalizedEnvironment(env.IAP_ENVIRONMENT);
  const bundleId = String(env.IAP_BUNDLE_ID || DEFAULT_BUNDLE_ID).trim();
  const appAppleId = positiveInteger(env.IAP_APP_APPLE_ID);
  const xcodeRootCertificatePath = String(env.IAP_XCODE_ROOT_CA_PATH || '').trim();
  const enableOnlineChecks = String(env.IAP_ENABLE_ONLINE_CHECKS || 'true').trim().toLowerCase() !== 'false';
  const errors = [];

  if (!environment) errors.push('IAP_ENVIRONMENT must be auto, sandbox, production, or xcode');
  if (!bundleId) errors.push('IAP_BUNDLE_ID is required');
  if ((environment === 'auto' || environment === 'production') && !appAppleId) {
    errors.push('IAP_APP_APPLE_ID must be a positive integer for production verification');
  }
  if (environment === 'xcode' && !xcodeRootCertificatePath) {
    errors.push('IAP_XCODE_ROOT_CA_PATH is required for Xcode StoreKit testing');
  }
  if (environment === 'xcode' && env.NODE_ENV === 'production') {
    errors.push('IAP_ENVIRONMENT=xcode is not allowed in production');
  }

  return {
    ok: errors.length === 0,
    environment,
    bundleId,
    appAppleId,
    xcodeRootCertificatePath,
    enableOnlineChecks,
    rootCertificateSource: environment === 'xcode' ? 'xcode-configured' : 'apple-bundled-g2-g3',
    errors,
  };
}

async function loadRootCertificates(config) {
  if (config.environment === 'xcode') {
    return [await readFile(path.resolve(config.xcodeRootCertificatePath))];
  }
  if (!bundledRootsPromise) {
    bundledRootsPromise = Promise.all(BUNDLED_ROOT_CERTIFICATES.map(file => readFile(file)));
  }
  return bundledRootsPromise;
}

function environmentCandidates(config) {
  if (config.environment === 'auto') return [Environment.PRODUCTION, Environment.SANDBOX];
  if (config.environment === 'production') return [Environment.PRODUCTION];
  if (config.environment === 'sandbox') return [Environment.SANDBOX];
  return [Environment.XCODE];
}

async function verifierFor(config, environment) {
  const roots = await loadRootCertificates(config);
  const enableOnlineChecks = environment === Environment.XCODE ? false : config.enableOnlineChecks;
  const cacheKey = [
    environment,
    config.bundleId,
    config.appAppleId || '',
    enableOnlineChecks,
    config.rootCertificateSource,
    config.xcodeRootCertificatePath,
  ].join('|');
  if (!verifierCache.has(cacheKey)) {
    verifierCache.set(cacheKey, new SignedDataVerifier(
      roots,
      enableOnlineChecks,
      environment,
      config.bundleId,
      environment === Environment.PRODUCTION ? config.appAppleId : undefined,
    ));
  }
  return verifierCache.get(cacheKey);
}

async function verifySignedData(signedData, methodName, options = {}) {
  const config = options.config || appleIapVerificationConfig(options.env || process.env);
  if (!config.ok) throw configurationError(config.errors.join('; '));
  const signed = String(signedData || '').trim();
  if (!signed || signed.split('.').length !== 3) {
    throw verificationError('signed payload must be an Apple JWS');
  }

  const attempts = [];
  let retryableOnly = true;
  for (const environment of environmentCandidates(config)) {
    try {
      const verifier = await verifierFor(config, environment);
      const decoded = await verifier[methodName](signed);
      return {
        decoded,
        environment: String(decoded.environment || decoded.data?.environment || environment),
        bundleId: config.bundleId,
        verificationMode: 'apple-signed-jws',
      };
    } catch (error) {
      attempts.push({ environment, verificationStatus: error?.status ?? null });
      if (error?.status !== VerificationStatus.RETRYABLE_VERIFICATION_FAILURE) retryableOnly = false;
    }
  }

  if (retryableOnly && attempts.length) {
    throw verificationError('Apple transaction verification is temporarily unavailable', 503, attempts);
  }
  throw verificationError('Apple signed data verification failed', 400, attempts);
}

export async function verifyAppleSignedTransaction(signedTransactionInfo, options = {}) {
  const verified = await verifySignedData(signedTransactionInfo, 'verifyAndDecodeTransaction', options);
  return { ...verified, transaction: verified.decoded };
}

export async function verifyAppleSignedNotification(signedPayload, options = {}) {
  const verified = await verifySignedData(signedPayload, 'verifyAndDecodeNotification', options);
  return { ...verified, notification: verified.decoded };
}

export const __internal = {
  positiveInteger,
  normalizedEnvironment,
  environmentCandidates,
};
