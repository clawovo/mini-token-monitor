'use strict';

// Pure depletion estimate over a quota-remaining sample series. Shared between
// the main-process history store (records) and the widget renderer (draws) —
// Node-free so the renderer can load it as a plain <script>.
(function exposeLimitsHistoryEstimate(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.TokenMonitorLimitsHistoryEstimate = api;
})(typeof window !== 'undefined' ? window : null, function createEstimateApi() {
  const DAY_MS = 24 * 60 * 60 * 1000;
  const HOUR_MS = 60 * 60 * 1000;
  const RETENTION_DAYS = 14;

  // Linear reading over the newest 24h of samples. Needs at least MIN_SAMPLES
  // spread over MIN_SPAN_MS, and only reports when the slope actually consumes
  // quota — a rising series is a reset, not a forecast. An ETA beyond the
  // retention window is noise; quota resets long before.
  function estimateDepletion(samples, nowMs = Date.now()) {
    const WINDOW_MS = DAY_MS;
    const MIN_SAMPLES = 3;
    const MIN_SPAN_MS = 2 * HOUR_MS;
    const series = (Array.isArray(samples) ? samples : [])
      .map((sample) => ({ t: Number(sample && sample.t), remainingPercent: Number(sample && sample.remainingPercent) }))
      .filter((sample) => Number.isFinite(sample.t) && Number.isFinite(sample.remainingPercent))
      .filter((sample) => sample.t <= nowMs && sample.t >= nowMs - WINDOW_MS)
      .sort((a, b) => a.t - b.t);
    if (series.length < MIN_SAMPLES) return null;
    const span = series[series.length - 1].t - series[0].t;
    if (span < MIN_SPAN_MS) return null;
    const first = series[0].remainingPercent;
    const last = series[series.length - 1].remainingPercent;
    const slopePerHour = ((last - first) / span) * HOUR_MS;
    if (!Number.isFinite(slopePerHour) || slopePerHour >= -0.01) return null;
    if (last <= 0) return { depleted: true, remainingPercent: 0, ratePerHour: slopePerHour, etaMs: 0 };
    const etaMs = Math.round((last / -slopePerHour) * HOUR_MS);
    if (etaMs > RETENTION_DAYS * DAY_MS) return null;
    return { remainingPercent: last, ratePerHour: slopePerHour, etaMs };
  }

  return { estimateDepletion, RETENTION_DAYS };
});
