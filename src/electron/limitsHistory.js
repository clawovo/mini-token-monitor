'use strict';

// Local 14-day quota history for the desktop widget. Every fresh limits
// snapshot lands here as one sample per account per hour; the file lives in the
// widget's userData directory and never leaves the machine. Consumers get the
// pruned series plus a depletion estimate derived from the newest 24h of
// samples — a linear reading of remaining percent over time, deliberately
// without fancier curve fitting, because quota resets and bursts make anything
// stronger lie.

const fs = require('node:fs');
const path = require('node:path');
const { estimateDepletion } = require('../shared/limitsHistoryEstimate');

const DAY_MS = 24 * 60 * 60 * 1000;
const RETENTION_DAYS = 14;
const RETENTION_MS = RETENTION_DAYS * DAY_MS;
const HOUR_MS = 60 * 60 * 1000;
const SAVE_DEBOUNCE_MS = 1500;
const MAX_SAMPLES_PER_ACCOUNT = Math.ceil((RETENTION_MS / HOUR_MS) * 2);

const runtime = {
  file: null,
  data: null,
  saveTimer: null
};

function emptyDocument() {
  return { version: 1, providers: {} };
}

function historyFilePath(userDataDir) {
  return path.join(userDataDir, 'limits-history.json');
}

function ensureLoaded(userDataDir) {
  if (!runtime.file) {
    runtime.file = historyFilePath(userDataDir);
    try {
      const parsed = JSON.parse(fs.readFileSync(runtime.file, 'utf8'));
      runtime.data = parsed && typeof parsed === 'object' ? parsed : emptyDocument();
      if (!runtime.data.providers || typeof runtime.data.providers !== 'object') runtime.data = emptyDocument();
    } catch (_) {
      runtime.data = emptyDocument();
    }
  }
  return runtime.data;
}

function flushPendingSave() {
  if (!runtime.saveTimer) return;
  clearTimeout(runtime.saveTimer);
  runtime.saveTimer = null;
  try {
    const tmp = runtime.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(runtime.data));
    fs.renameSync(tmp, runtime.file);
  } catch (_) { /* A failed history write is never worth surfacing. */ }
}

function scheduleSave() {
  if (runtime.saveTimer) return;
  runtime.saveTimer = setTimeout(flushPendingSave, SAVE_DEBOUNCE_MS);
  if (typeof runtime.saveTimer.unref === 'function') runtime.saveTimer.unref();
}

function resetForTest() {
  if (runtime.saveTimer) {
    clearTimeout(runtime.saveTimer);
    runtime.saveTimer = null;
  }
  runtime.file = null;
  runtime.data = null;
}

function primaryRemainingPercent(provider) {
  const windows = Array.isArray(provider?.windows) ? provider.windows : [];
  for (const window of windows) {
    const percent = Number(window?.remainingPercent);
    if (Number.isFinite(percent)) return percent;
  }
  return null;
}

function accountKeyFor(provider) {
  // Providers without an account identity (a single unnamed account) all share
  // the default slot; the provider id itself is not an account.
  return String(
    provider?.accountKey
    || provider?.key
    || provider?.email
    || 'default'
  ).trim() || 'default';
}

function accountLabelFor(provider, accountKey) {
  const label = String(provider?.displayName || provider?.name || '').trim();
  return label || accountKey;
}

// One sample per account per wall-clock hour: a refresh that fires twice in the
// same hour replaces the earlier reading instead of doubling the series.
function recordLimitsSample(summary, options = {}) {
  const userDataDir = options.userDataDir;
  if (!userDataDir || !summary || !Array.isArray(summary.providers)) return;
  const data = ensureLoaded(userDataDir);
  const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
  const hourBucket = Math.floor(nowMs / HOUR_MS);
  let changed = false;
  for (const provider of summary.providers) {
    const providerId = String(provider?.provider || '').trim().toLowerCase();
    if (!providerId) continue;
    const percent = primaryRemainingPercent(provider);
    if (percent === null) continue;
    const status = String(provider?.status || '').trim().toLowerCase();
    if (status && status !== 'ok') continue;
    const accountKey = accountKeyFor(provider);
    const providerStore = data.providers[providerId] || (data.providers[providerId] = {});
    const accountStore = providerStore[accountKey] || (providerStore[accountKey] = { label: accountLabelFor(provider, accountKey), samples: [] });
    const samples = Array.isArray(accountStore.samples) ? accountStore.samples : [];
    const last = samples[samples.length - 1];
    if (last && last.hour === hourBucket) {
      if (last.remainingPercent !== percent) {
        last.remainingPercent = percent;
        last.t = nowMs;
        changed = true;
      }
      continue;
    }
    samples.push({ hour: hourBucket, t: nowMs, remainingPercent: percent });
    while (samples.length > MAX_SAMPLES_PER_ACCOUNT) samples.shift();
    accountStore.samples = samples;
    accountStore.label = accountLabelFor(provider, accountKey);
    changed = true;
  }
  if (changed) prune(data, nowMs);
  if (changed) scheduleSave();
}

function prune(data, nowMs) {
  const cutoff = nowMs - RETENTION_MS;
  for (const [providerId, accounts] of Object.entries(data.providers)) {
    for (const [accountKey, account] of Object.entries(accounts)) {
      const samples = Array.isArray(account?.samples) ? account.samples : [];
      const kept = samples.filter((sample) => Number(sample?.t) >= cutoff);
      if (kept.length === 0) delete accounts[accountKey];
      else if (kept.length !== samples.length) account.samples = kept;
    }
    if (Object.keys(accounts).length === 0) delete data.providers[providerId];
  }
}

function readLimitsHistory(userDataDir, nowMs = Date.now()) {
  flushPendingSave();
  const data = ensureLoaded(userDataDir);
  prune(data, nowMs);
  const out = { updatedAt: nowMs, retentionDays: RETENTION_DAYS, providers: {} };
  for (const [providerId, accounts] of Object.entries(data.providers)) {
    const outAccounts = {};
    for (const [accountKey, account] of Object.entries(accounts)) {
      outAccounts[accountKey] = {
        label: account.label || accountKey,
        samples: (account.samples || []).map((sample) => ({ t: Number(sample.t), remainingPercent: Number(sample.remainingPercent) }))
      };
    }
    if (Object.keys(outAccounts).length) out.providers[providerId] = outAccounts;
  }
  return out;
}

module.exports = {
  recordLimitsSample,
  readLimitsHistory,
  estimateDepletion,
  historyFilePath,
  flushPendingSave,
  resetForTest,
  RETENTION_DAYS
};
