'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const {
  recordLimitsSample,
  readLimitsHistory,
  estimateDepletion,
  historyFilePath,
  flushPendingSave,
  resetForTest
} = require('../../src/electron/limitsHistory');

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'limits-history-'));
}

const HOUR = 60 * 60 * 1000;

test('one sample per account per hour, per account and provider', () => {
  const dir = tmpDir();
  resetForTest();
  const now = Date.now();
  // Aligned to hour boundaries so the bucketing is deterministic regardless of
  // the wall clock this test runs against.
  const hourStart = now - (now % HOUR);
  for (let i = 0; i < 5; i += 1) {
    recordLimitsSample({
      providers: [
        { provider: 'claude', status: 'ok', email: 'a@x.com', windows: [{ remainingPercent: 80 - i * 5 }] },
        { provider: 'claude', status: 'ok', email: 'b@x.com', windows: [{ remainingPercent: 50 }] },
        { provider: 'codex', status: 'ok', windows: [{ remainingPercent: 90 }] }
      ]
    }, { userDataDir: dir, nowMs: hourStart + i * HOUR + 10 * 60 * 1000 });
  }
  // A second sample in the same hour replaces the first instead of doubling.
  recordLimitsSample({
    providers: [{ provider: 'claude', status: 'ok', email: 'a@x.com', windows: [{ remainingPercent: 77 }] }]
  }, { userDataDir: dir, nowMs: hourStart + 4 * HOUR + 20 * 60 * 1000 });
  const history = readLimitsHistory(dir, hourStart + 5 * HOUR);
  const claude = history.providers.claude;
  assert.equal(claude['a@x.com'].samples.length, 5);
  assert.equal(claude['a@x.com'].samples[4].remainingPercent, 77);
  assert.equal(claude['b@x.com'].samples.length, 5);
  assert.equal(claude['b@x.com'].samples[0].remainingPercent, 50);
  assert.equal(history.providers.codex.default.samples[0].remainingPercent, 90);
  flushPendingSave();
  assert.ok(fs.existsSync(historyFilePath(dir)));
});

test('samples older than the retention window are pruned', () => {
  const dir = tmpDir();
  resetForTest();
  const now = Date.now();
  for (let i = 0; i < 5; i += 1) {
    recordLimitsSample({
      providers: [{ provider: 'kimi', status: 'ok', windows: [{ remainingPercent: i * 10 }] }]
    }, { userDataDir: dir, nowMs: now - (4 - i) * 5 * 24 * HOUR });
  }
  // 5-day spacing: the two samples older than the 14-day window are gone.
  const history = readLimitsHistory(dir, now);
  assert.equal(history.providers.kimi.default.samples.length, 3);
  assert.equal(history.providers.kimi.default.samples[0].remainingPercent, 20);
  assert.equal(history.retentionDays, 14);
});

test('error and non-ok providers are never sampled', () => {
  const dir = tmpDir();
  resetForTest();
  recordLimitsSample({
    providers: [
      { provider: 'claude', status: 'error', windows: [{ remainingPercent: 10 }] },
      { provider: 'codex', windows: [{ remainingPercent: 20 }] }
    ]
  }, { userDataDir: dir, nowMs: Date.now() });
  const history = readLimitsHistory(dir);
  assert.deepEqual(Object.keys(history.providers), ['codex']);
});

test('the depletion estimate reads rate and ETA off a falling series', () => {
  const now = Date.now();
  const falling = [0, 1, 2, 3].map((i) => ({ t: now - (3 - i) * HOUR, remainingPercent: 80 - i * 10 }));
  const estimate = estimateDepletion(falling, now);
  assert.ok(estimate);
  assert.equal(estimate.remainingPercent, 50);
  assert.ok(estimate.ratePerHour < -5 && estimate.ratePerHour > -15);
  assert.ok(estimate.etaMs > 2 * HOUR && estimate.etaMs < 8 * HOUR);
  // A rising series is a reset, not a forecast.
  const rising = falling.map((sample, i) => ({ ...sample, remainingPercent: 40 + i * 10 }));
  assert.equal(estimateDepletion(rising, now), null);
  // Too few samples or too short a span says nothing.
  assert.equal(estimateDepletion(falling.slice(0, 2), now), null);
  assert.equal(estimateDepletion([{ t: now, remainingPercent: 10 }, { t: now + 1, remainingPercent: 5 }], now), null);
  // Fully consumed quota reports immediately.
  const empty = [0, 1, 2].map((i) => ({ t: now - (2 - i) * HOUR, remainingPercent: Math.max(0, 10 - i * 10) }));
  const depleted = estimateDepletion(empty, now);
  assert.ok(depleted);
  assert.equal(depleted.remainingPercent, 0);
});
