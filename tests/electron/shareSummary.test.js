'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const {
  LIMIT_ACCOUNT_LIMIT,
  SPARKLINE_DAYS,
  TOOL_LIMIT,
  buildShareCaption,
  buildShareSummary,
  normalizeLimits,
  normalizeSparkline,
  normalizeValueRows
} = require('../../src/electron/renderer/shareSummary');

function row(name, value, extra = {}) {
  return { key: name, name, value, color: '#123456', ...extra };
}

test('tool rows are sorted, truncated and shared against the headline total', () => {
  const tools = normalizeValueRows([
    row('Codex', 30),
    row('Claude Code', 50),
    row('Zero', 0),
    row('Hermes', 10),
    row('OpenCode', 5),
    row('Cursor', 3),
    row('Cline', 2)
  ], 100, TOOL_LIMIT);

  assert.deepEqual(tools.map((tool) => tool.name), ['Claude Code', 'Codex', 'Hermes', 'OpenCode', 'Cursor']);
  assert.equal(tools[0].share, 0.5);
  assert.equal(tools[1].share, 0.3);
  // Two rows fell outside the cap, so the visible shares intentionally sum under 1.
  assert.ok(Math.abs(tools.reduce((sum, tool) => sum + tool.share, 0) - 0.98) < 1e-9);
  assert.equal(tools.length, TOOL_LIMIT);
});

test('rows fall back to their own sum when the period total is missing', () => {
  const tools = normalizeValueRows([row('A', 2), row('B', 6)], 0, TOOL_LIMIT);
  assert.equal(tools[0].name, 'B');
  assert.equal(tools[0].share, 0.75);
  assert.equal(tools[1].share, 0.25);
});

test('limit rows keep meterable windows, cap accounts and flip to used', () => {
  const limits = normalizeLimits([
    {
      providerId: 'codex',
      name: 'Codex',
      color: '#49a3b0',
      windows: [
        { kind: 'session', label: 'Session', remainingPercent: 64 },
        { kind: 'weekly', label: 'Weekly', remainingPercent: 42 },
        { kind: 'monthly', label: 'Monthly' }
      ]
    },
    { providerId: 'claude', name: 'Claude', windows: [{ kind: 'session', remainingPercent: 10, showMeter: true }] },
    { providerId: 'cursor', name: 'Cursor', windows: [{ kind: 'billing', metric: 'credits', remaining: 12.5, currency: 'USD' }] },
    { providerId: 'grok', name: 'Grok', windows: [{ kind: 'weekly', showMeter: false }] },
    { providerId: 'kimi', name: 'Kimi', windows: [{ kind: 'session', remainingPercent: 90 }] }
  ], false);

  assert.equal(limits.length, LIMIT_ACCOUNT_LIMIT);
  assert.deepEqual(limits.map((limit) => limit.providerId), ['codex', 'claude', 'cursor']);
  assert.equal(limits[0].windows.length, 2);
  assert.equal(limits[0].windows[0].percent, 64);
  assert.equal(limits[2].windows[0].credits.amount, 12.5);
  assert.equal(limits[2].windows[0].credits.currency, 'USD');

  const used = normalizeLimits([
    { providerId: 'codex', name: 'Codex', windows: [{ kind: 'session', remainingPercent: 64 }] }
  ], true);
  assert.equal(used[0].windows[0].percent, 36);
});

test('an expired plan window survives without a meter', () => {
  const limits = normalizeLimits([
    { providerId: 'mimo', name: 'MiMo', windows: [{ kind: 'billing', label: 'Token Plan', planStatus: 'expired' }] }
  ], false);
  assert.equal(limits.length, 1);
  assert.equal(limits[0].windows[0].planStatus, 'expired');
});

test('the sparkline keeps the last 30 dated days and needs two points', () => {
  const daily = Array.from({ length: 40 }, (_, index) => ({
    date: '2026-01-' + String(index + 1).padStart(2, '0'),
    tokens: index
  }));
  const points = normalizeSparkline(daily);
  assert.equal(points.length, SPARKLINE_DAYS);
  assert.equal(points[points.length - 1].tokens, 39);
  assert.deepEqual(normalizeSparkline([{ date: '2026-01-01', tokens: 3 }]), []);
  assert.deepEqual(normalizeSparkline([]), []);
});

test('the summary assembles the whole card payload', () => {
  const summary = buildShareSummary({
    periodKey: 'month',
    periodLabel: 'This month',
    dateLabel: 'Dec 1, 2026',
    totalTokens: 1_000,
    costUsd: 1.5,
    toolRows: [row('Claude Code', 700), row('Codex', 300)],
    modelRows: [row('claude-sonnet', 600), row('gpt-5', 400)],
    limitRows: [{ providerId: 'codex', name: 'Codex', windows: [{ kind: 'session', remainingPercent: 20 }] }],
    daily: [{ date: '2026-11-30', tokens: 10 }, { date: '2026-12-01', tokens: 20 }],
    allTimeTokens: 9_000_000,
    toolCount: 2,
    showLimitUsed: false
  });

  assert.equal(summary.periodLabel, 'This month');
  assert.equal(summary.totalTokens, 1000);
  assert.equal(summary.hasData, true);
  assert.equal(summary.tools.length, 2);
  assert.equal(summary.models.length, 2);
  assert.equal(summary.limits.length, 1);
  assert.equal(summary.sparkline.length, 2);
  assert.equal(summary.allTimeTokens, 9_000_000);
  assert.equal(summary.toolCount, 2);
});

test('the caption names three tools and counts the rest', () => {
  const summary = buildShareSummary({
    periodLabel: 'Today',
    totalTokens: 1_200_000,
    costUsd: 12.34,
    toolRows: [row('Claude Code', 500), row('Codex', 400), row('Hermes', 200), row('Cursor', 100)]
  });
  const caption = buildShareCaption(summary, {
    t: (key, params) => key + '|' + JSON.stringify(params || {}),
    formatTokens: (value) => String(value),
    formatCost: (value) => '$' + value,
    repo: 'github.com/example'
  });
  assert.match(caption, /^share\.caption\|/);
  assert.match(caption, /Claude Code · Codex · Hermes/);
  assert.match(caption, /share\.caption\.more.*count/);
  assert.match(caption, /github\.com\/example/);
});

test('a period with no attributed tools gets the shorter caption', () => {
  const summary = buildShareSummary({ periodLabel: 'Today', totalTokens: 500, costUsd: 0.2 });
  const caption = buildShareCaption(summary, {
    t: (key) => key,
    formatTokens: (value) => String(value),
    formatCost: (value) => 'USD ' + value,
    repo: 'github.com/example'
  });
  assert.equal(caption, 'share.caption.noTools');
});

test('an empty period gets the link-only caption', () => {
  const summary = buildShareSummary({ periodLabel: 'Today', totalTokens: 0 });
  const caption = buildShareCaption(summary, {
    t: (key, params) => key + '|' + (params?.repo || ''),
    repo: 'github.com/example'
  });
  assert.match(caption, /^share\.caption\.empty\|github\.com\/example/);
});
