'use strict';

// The share card's data model: everything a social image needs, reduced to
// plain numbers and labels. Kept out of the renderer so the ordering, the
// shares and the caption can be unit-tested without a canvas or a DOM.
(function exposeShareSummary(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.TokenMonitorShareSummary = api;
})(typeof window !== 'undefined' ? window : null, function createShareSummaryApi() {
  const TOOL_LIMIT = 5;
  const MODEL_LIMIT = 4;
  const LIMIT_ACCOUNT_LIMIT = 3;
  const SPARKLINE_DAYS = 30;

  function finiteNumber(value) {
    if (value === null || value === undefined || (typeof value === 'string' && value.trim() === '')) {
      return null;
    }
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  }

  function positive(value) {
    const number = finiteNumber(value);
    return number === null ? 0 : Math.max(0, number);
  }

  function clampPercent(value) {
    const number = finiteNumber(value);
    return number === null ? null : Math.max(0, Math.min(100, number));
  }

  function rowKey(row, index) {
    return String(row?.key || row?.id || row?.name || `row-${index}`).trim();
  }

  function normalizeValueRows(rows, totalTokens, limit) {
    const visible = (Array.isArray(rows) ? rows : [])
      .map((row, index) => ({
        id: rowKey(row, index),
        name: String(row?.name || row?.key || '').trim(),
        color: String(row?.color || '').trim(),
        tokens: positive(row?.value ?? row?.tokens ?? row?.totalTokens)
      }))
      .filter((row) => row.tokens > 0 && row.name)
      .sort((a, b) => b.tokens - a.tokens || a.name.localeCompare(b.name));
    const suppliedTotal = positive(totalTokens);
    const total = suppliedTotal > 0
      ? suppliedTotal
      : visible.reduce((sum, row) => sum + row.tokens, 0);
    return visible.slice(0, Math.max(0, Number(limit) || 0)).map((row) => ({
      ...row,
      share: total > 0 ? Math.min(1, row.tokens / total) : 0
    }));
  }

  // A limits window is worth showing when it has a meter, when it is a money
  // balance, or when it carries an explicit value string. Mirrors the Home
  // module's filter so the card never invents a quota the app itself hides.
  function normalizeLimitWindows(windows, showLimitUsed) {
    return (Array.isArray(windows) ? windows : [])
      .map((window) => {
        const remaining = clampPercent(window?.remainingPercent);
        const credits = window?.metric === 'credits'
          ? { amount: finiteNumber(window?.remaining), currency: String(window?.currency || '') }
          : null;
        return {
          kind: String(window?.kind || '').trim().toLowerCase(),
          label: String(window?.label || window?.kind || '').trim(),
          remainingPercent: remaining,
          percent: remaining === null ? null : (showLimitUsed ? 100 - remaining : remaining),
          showMeter: window?.showMeter !== false,
          credits,
          resetsAt: window?.resetsAt || '',
          planStatus: window?.planStatus || ''
        };
      })
      .filter((window) => window.planStatus === 'expired'
        || (window.showMeter && window.percent !== null)
        || (window.credits && window.credits.amount !== null));
  }

  function normalizeLimits(rows, showLimitUsed) {
    return (Array.isArray(rows) ? rows : [])
      .map((row, index) => {
        const windows = normalizeLimitWindows(row?.windows, showLimitUsed);
        if (windows.length === 0) return null;
        return {
          id: rowKey(row, index),
          providerId: String(row?.providerId || row?.id || '').trim().toLowerCase(),
          iconId: String(row?.iconId || row?.providerId || row?.id || '').trim().toLowerCase(),
          name: String(row?.name || row?.providerId || '').trim(),
          color: String(row?.color || '').trim(),
          windows: windows.slice(0, 2)
        };
      })
      .filter(Boolean)
      .slice(0, LIMIT_ACCOUNT_LIMIT);
  }

  function normalizeSparkline(daily) {
    const rows = (Array.isArray(daily) ? daily : [])
      .map((row) => ({
        date: String(row?.date || '').slice(0, 10),
        tokens: positive(row?.tokens)
      }))
      .filter((row) => row.date);
    const tail = rows.slice(-SPARKLINE_DAYS);
    if (tail.length < 2) return [];
    return tail;
  }

  function buildShareSummary(input = {}) {
    const periodKey = String(input.periodKey || 'today');
    const totalTokens = positive(input.totalTokens);
    const costUsd = positive(input.costUsd);
    const tools = normalizeValueRows(input.toolRows, totalTokens, TOOL_LIMIT);
    const models = normalizeValueRows(input.modelRows, totalTokens, MODEL_LIMIT);
    const limits = normalizeLimits(input.limitRows, input.showLimitUsed === true);
    const sparkline = normalizeSparkline(input.daily);
    return {
      periodKey,
      periodLabel: String(input.periodLabel || '').trim(),
      dateLabel: String(input.dateLabel || '').trim(),
      totalTokens,
      costUsd,
      tools,
      models,
      limits,
      sparkline,
      allTimeTokens: positive(input.allTimeTokens),
      toolCount: Math.max(0, Math.round(positive(input.toolCount))),
      hasData: totalTokens > 0,
      showLimitUsed: input.showLimitUsed === true
    };
  }

  // The caption is plain text so it can be pasted into any network. Every
  // locale supplies the sentence; the numbers and tool names are composed here
  // so a long tool list never pushes the link out of a post's character budget.
  function buildShareCaption(summary, options = {}) {
    const t = typeof options.t === 'function' ? options.t : (key) => key;
    const formatTokens = typeof options.formatTokens === 'function' ? options.formatTokens : String;
    const formatCost = typeof options.formatCost === 'function' ? options.formatCost : String;
    const repo = String(options.repo || '').trim();
    if (!summary || !summary.hasData) {
      return t('share.caption.empty', { repo });
    }
    const named = summary.tools.slice(0, 3).map((tool) => tool.name).filter(Boolean);
    const extra = Math.max(0, summary.tools.length - named.length);
    const tools = named.length === 0
      ? ''
      : named.join(' · ') + (extra > 0 ? ` ${t('share.caption.more', { count: extra })}` : '');
    const base = t(tools ? 'share.caption' : 'share.caption.noTools', {
      period: summary.periodLabel,
      tokens: formatTokens(summary.totalTokens),
      cost: formatCost(summary.costUsd),
      tools,
      repo
    });
    const subscription = String(options.subscriptionValue || '').trim();
    // The ROI line is the share-worthy punchline: what the plan returned in
    // API-equivalent value this period.
    return subscription ? `${base} · ${subscription}` : base;
  }

  return {
    LIMIT_ACCOUNT_LIMIT,
    MODEL_LIMIT,
    SPARKLINE_DAYS,
    TOOL_LIMIT,
    buildShareCaption,
    buildShareSummary,
    normalizeLimits,
    normalizeSparkline,
    normalizeValueRows
  };
});
