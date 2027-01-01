'use strict';

// The 14-day quota history note row: a sparkline of remaining percent plus a
// rate/ETA reading. A projection only — the main process records samples, this
// draws them. App-owned globals (state, i18n) stay with the caller and are
// passed in, the way shareStudio and friends receive their dependencies.

(function exposeLimitHistoryUi(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.TokenMonitorLimitHistoryUi = api;
})(typeof window !== 'undefined' ? window : null, function createLimitHistoryUiApi() {
  const estimateApi = typeof module === 'object' && module.exports
    ? require('../../shared/limitsHistoryEstimate')
    : (typeof window !== 'undefined' ? window.TokenMonitorLimitsHistoryEstimate : null);

  function sparkline(samples, nowMs) {
    const series = (samples || []).filter((sample) => Number.isFinite(sample.remainingPercent));
    if (series.length < 2) return '';
    const width = 96;
    const height = 16;
    const pad = 1.5;
    const times = series.map((sample) => Number(sample.t));
    const values = series.map((sample) => Math.max(0, Math.min(100, Number(sample.remainingPercent))));
    const tMin = times[0];
    const tMax = Math.max(nowMs, times[times.length - 1]);
    const span = Math.max(1, tMax - tMin);
    const x = (time) => pad + ((time - tMin) / span) * (width - pad * 2);
    const y = (value) => height - pad - (value / 100) * (height - pad * 2);
    const points = times
      .map((time, index) => x(time).toFixed(1) + ',' + y(values[index]).toFixed(1))
      .join(' ');
    const lastX = x(times[times.length - 1]).toFixed(1);
    const lastY = y(values[values.length - 1]).toFixed(1);
    return '<svg class="limit-history-spark" viewBox="0 0 ' + width + ' ' + height
      + '" width="' + width + '" height="' + height + '" aria-hidden="true">'
      + '<polyline points="' + points + '" fill="none" stroke="currentColor" stroke-width="1.5"'
      + ' stroke-linejoin="round" stroke-linecap="round" />'
      + '<circle cx="' + lastX + '" cy="' + lastY + '" r="1.8" fill="currentColor" /></svg>';
  }

  function seriesFor(history, providerId, provider) {
    const accounts = history && history.providers && history.providers[String(providerId || '').toLowerCase()];
    if (!accounts) return null;
    const keys = Object.keys(accounts);
    if (keys.length === 0) return null;
    const email = String((provider && (provider.email || provider.accountEmail)) || '').trim();
    if (email && accounts[email]) return accounts[email];
    const accountKey = String((provider && provider.accountKey) || '').trim();
    if (accountKey && accounts[accountKey]) return accounts[accountKey];
    if (keys.length === 1) return accounts[keys[0]];
    // Several accounts and no identity match: the newest series is the least
    // surprising single pick.
    return keys
      .map((key) => accounts[key])
      .sort((a, b) => {
        const aLast = (a.samples[a.samples.length - 1] || {}).t || 0;
        const bLast = (b.samples[b.samples.length - 1] || {}).t || 0;
        return bLast - aLast;
      })[0];
  }

  function formatEta(translate, etaMs) {
    const minutes = Math.max(1, Math.round(etaMs / 60000));
    if (minutes < 60) return translate('limits.history.etaMinutes', { count: minutes });
    const hours = Math.round((minutes / 60) * 10) / 10;
    if (hours < 36) return translate('limits.history.etaHours', { count: hours });
    return translate('limits.history.etaDays', { count: Math.round((hours / 24) * 10) / 10 });
  }

  function noteNode({ history, providerId, provider, nowMs, translate }) {
    if (!history) return null;
    const account = seriesFor(history, providerId, provider);
    if (!account || !Array.isArray(account.samples) || account.samples.length < 2) return null;
    const estimate = estimateApi ? estimateApi.estimateDepletion(account.samples, nowMs) : null;
    const item = document.createElement('div');
    item.className = 'limit-window limit-window-wide limit-window-note limit-history';
    const line = document.createElement('div');
    line.className = 'limit-window-text limit-history-line';
    const labelNode = document.createElement('span');
    labelNode.textContent = translate('limits.history.label', { count: history.retentionDays });
    const right = document.createElement('span');
    right.className = 'limit-history-right';
    const spark = sparkline(account.samples, nowMs);
    if (spark) {
      const holder = document.createElement('span');
      holder.className = 'limit-history-spark-holder';
      holder.innerHTML = spark; //NS_I18N: static markup assembled from numbers only
      right.append(holder);
    }
    let etaText = '';
    if (estimate && Number.isFinite(estimate.etaMs)) {
      etaText = estimate.etaMs === 0
        ? translate('limits.history.depleted')
        : translate('limits.history.eta', { time: formatEta(translate, estimate.etaMs) });
      const eta = document.createElement('span');
      eta.className = 'limit-history-eta';
      eta.textContent = etaText;
      right.append(eta);
    }
    line.append(labelNode, right);
    item.append(line);
    item.setAttribute('aria-label', [labelNode.textContent, etaText].filter(Boolean).join(', '));
    return item;
  }

  async function fetchHistory() {
    if (typeof window === 'undefined' || !window.tokenMonitor || !window.tokenMonitor.getLimitsHistory) return null;
    try {
      const history = await window.tokenMonitor.getLimitsHistory();
      return history && typeof history === 'object' ? history : null;
    } catch (_) {
      return null;
    }
  }

  return { sparkline, seriesFor, noteNode, fetchHistory };
});
