'use strict';

(function exposeSessionRows(root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.TokenMonitorSessionRows = api;
})(typeof window !== 'undefined' ? window : null, function createSessionRowsApi(root) {
  const reasonixSessionGuard = typeof module === 'object' && module.exports
    ? require('../../shared/providers/reasonix/sessionGuard')
    : root?.TokenMonitorReasonixSessionGuard;
  const isReasonixSyntheticSession = reasonixSessionGuard?.isReasonixSyntheticSession || (() => false);
  const fallbackColors = ['#6ab4f0', '#cc7c5e', '#a57df0', '#49a3b0', '#f0d66a', '#f06a7b'];

  function finiteNumber(value) {
    const n = Number(value);
    return Number.isFinite(n) ? n : 0;
  }

  function formatNumber(value) {
    return Math.round(finiteNumber(value)).toLocaleString('en-US');
  }

  function stableColor(value, colors = fallbackColors) {
    let hash = 0;
    for (const char of String(value || '')) hash = ((hash << 5) - hash + char.charCodeAt(0)) | 0;
    return colors[Math.abs(hash) % colors.length] || fallbackColors[0];
  }

  function pad2(value) {
    return String(value).padStart(2, '0');
  }

  function validDate(value) {
    const date = value ? new Date(value) : null;
    return date && !Number.isNaN(date.getTime()) ? date : null;
  }

  function sameLocalDay(a, b) {
    return a.getFullYear() === b.getFullYear()
      && a.getMonth() === b.getMonth()
      && a.getDate() === b.getDate();
  }

  function compactSessionTime(value, now = new Date()) {
    const date = validDate(value);
    if (!date) return '';
    const time = `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
    return sameLocalDay(date, now)
      ? time
      : `${pad2(date.getMonth() + 1)}/${pad2(date.getDate())} ${time}`;
  }

  function sessionIdLabel(id) {
    const raw = String(id || '').trim();
    if (!raw) return '';
    const reasonixPrefix = raw.match(/^reasonix:/i);
    const reasonixLabel = reasonixPrefix ? raw.slice(reasonixPrefix[0].length) : raw;
    if (reasonixLabel.toLowerCase().startsWith('reasonix-stats:')) return '';
    if (reasonixPrefix) return reasonixLabel;
    if (raw.toLowerCase().startsWith('reasonix-stats:')) return '';
    const uuids = raw.match(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi) || [];
    // Tokscale can merge resumed Codex rollouts into one session key. Keep that
    // identity useful without exposing the rollout timestamps or join syntax.
    if (uuids.length > 1) return uuids.join(' · ');
    const rollout = raw.match(/^rollout-\d{4}-\d{2}-\d{2}T\d{2}[:-]\d{2}[:-]\d{2}-(.+)$/);
    if (rollout) return uuids[0] || rollout[1];
    if (/^\d{4}-\d{2}-\d{2}T\d{2}[:-]\d{2}/.test(raw)) return '';
    return raw;
  }

  function sessionModelLabel(session) {
    const models = Object.entries(session?.models || {})
      .filter(([, value]) => finiteNumber(value) > 0)
      .map(([model]) => model)
      .sort();
    if (models.length === 0) return '';
    if (models.length === 1) return models[0];
    return `${models.length} models`;
  }

  function sessionTimestampValue(session) {
    const date = validDate(session?.lastUsedAt || session?.startedAt);
    return date ? date.getTime() : 0;
  }

  function sessionActivityLabel(session, now) {
    return compactSessionTime(session?.lastUsedAt || session?.startedAt, now);
  }

  function textValue(value) {
    return typeof value === 'string' ? value.trim() : '';
  }

  function clearButtonSemantics(element) {
    for (const attribute of ['tabindex', 'role', 'aria-expanded', 'aria-label']) {
      element.removeAttribute(attribute);
    }
  }

  function applyBreakdownRowSemantics(row, rowHead, options = {}) {
    clearButtonSemantics(row);
    clearButtonSemantics(rowHead);
    if (options.hasAccordion === true) {
      rowHead.setAttribute('tabindex', '0');
      rowHead.setAttribute('role', 'button');
      rowHead.setAttribute('aria-expanded', String(options.expanded === true));
      rowHead.setAttribute('aria-label', textValue(options.ariaLabel));
      return;
    }
    if (options.interactive !== true) return;
    row.setAttribute('tabindex', '0');
    row.setAttribute('role', 'button');
    row.setAttribute('aria-label', textValue(options.ariaLabel));
  }

  function handleBreakdownRowKeydown(event) {
    if (event?.key !== 'Enter' && event?.key !== ' ') return false;
    const row = event.target?.closest?.('.row[role="button"]');
    if (!row) return false;
    event.preventDefault();
    row.click();
    return true;
  }

  function sessionTitleParts(session, labels, fallbackLabel = 'Session', explicitModel = '') {
    const client = textValue(session?.client);
    const clientLabel = labels[client] || client || fallbackLabel;
    const modelLabel = textValue(explicitModel) || sessionModelLabel(session);
    return {
      client,
      clientLabel,
      modelLabel,
      titleParts: [clientLabel, modelLabel].filter(Boolean)
    };
  }

  function messageLabel(session) {
    const count = finiteNumber(session?.messageCount);
    return count > 0 ? `${formatNumber(count)} msg${count === 1 ? '' : 's'}` : '';
  }

  function isBackgroundReviewSession(session) {
    return textValue(session?.sessionKind) === 'background-review';
  }

  function nativeSessionRow(session, key, options, now) {
    const periodTokenDataUnavailable = session?.periodTokenDataUnavailable === true;
    // Native telemetry is cumulative for a resumed Branch, but it remains a
    // trusted conversation total. Only an actually missing native total is
    // unavailable; periodTokenDataUnavailable is reserved for aggregation so
    // the same lifetime value is never counted as today's project usage.
    const tokenDataUnavailable = session?.tokenDataUnavailable === true;
    const value = tokenDataUnavailable ? 0 : finiteNumber(session?.totalTokens);
    if (value <= 0 && !tokenDataUnavailable) return null;
    const labels = options.clientLabels || {};
    const colors = options.clientColors || {};
    const stable = typeof options.stableColor === 'function' ? options.stableColor : stableColor;
    const palette = options.fallbackColors || fallbackColors;
    const client = textValue(session?.client) || 'reasonix';
    const { clientLabel, titleParts } = sessionTitleParts(
      { ...session, client },
      labels,
      'Reasonix',
      session?.model
    );
    const subtitleParts = [
      sessionActivityLabel(session, now),
      messageLabel(session)
    ].filter(Boolean);
    return {
      key: `session:${key}`,
      kind: 'session',
      name: titleParts.join(' · '),
      subtitle: subtitleParts.join(' · '),
      detail: sessionIdLabel(session?.sessionId || key),
      value,
      tokenDataUnavailable,
      periodTokenDataUnavailable,
      // A reported session cost is the same trusted conversation-level value
      // as the cumulative token total. Do not hide it merely because the
      // period cannot be split exactly.
      cost: tokenDataUnavailable ? 0 : finiteNumber(session?.reportedCostUsd),
      sessionDetailAvailable: session?.sessionDetailAvailable === true,
      color: colors[client] || stable(key, palette),
      stale: false,
      client,
      sortTime: sessionTimestampValue(session),
      title: `${clientLabel} session ${sessionIdLabel(session?.sessionId || key)}`
    };
  }

  function sessionRowsForPeriod(period, options = {}) {
    const labels = options.clientLabels || {};
    const colors = options.clientColors || {};
    const colorForModel = typeof options.modelColor === 'function' ? options.modelColor : null;
    const stable = typeof options.stableColor === 'function' ? options.stableColor : stableColor;
    const palette = options.fallbackColors || fallbackColors;
    const archivedLabel = options.archivedLabel || 'Archived';
    const now = options.now || new Date();
    const rows = Object.entries(period?.sessions || {})
      .map(([key, session]) => {
        if (isReasonixSyntheticSession(session, key)) return null;
        const value = finiteNumber(session?.totalTokens);
        if (value <= 0) return null;
        const { client, titleParts, clientLabel, modelLabel } = sessionTitleParts(session, labels);
        const sessionId = session?.sessionId || key;
        const archived = session?.archived === true || session?.deleted === true || session?.sourceDeleted === true;
        const sessionTitle = textValue(session?.title);
        const activityParts = [
          archived ? archivedLabel : '',
          sessionActivityLabel(session, now),
          messageLabel(session)
        ].filter(Boolean);
        // OpenCode reports an optional parent_id: a subagent run points at the
        // session that spawned it. Tag the row and keep it right after its
        // parent instead of the token-sorted position a bare run would get.
        const parentSessionId = textValue(session?.parentSessionId);
        const subagent = Boolean(parentSessionId) && parentSessionId !== sessionId;
        const subagentLabel = textValue(options.subagentLabel) || 'Subagent';
        const baseSubtitle = (sessionTitle ? titleParts : activityParts).join(' · ');
        return {
          key: `session:${key}`,
          kind: 'session',
          name: sessionTitle || titleParts.join(' · '),
          subtitle: subagent ? `${baseSubtitle} · ${subagentLabel}` : baseSubtitle,
          activity: sessionTitle ? activityParts.join(' · ') : undefined,
          detail: sessionIdLabel(sessionId),
          value,
          cost: finiteNumber(session?.costUsd),
          color: colors[client] || (modelLabel && colorForModel ? colorForModel(modelLabel) : stable(key, palette)),
          stale: false,
          archived: archived || undefined,
          subagent: subagent || undefined,
          parentKey: subagent ? `session:${client}:${parentSessionId}` : undefined,
          client,
          backgroundReview: isBackgroundReviewSession(session) || undefined,
          sortTime: sessionTimestampValue(session),
          title: `${clientLabel} session${sessionIdLabel(sessionId) ? ` ${sessionIdLabel(sessionId)}` : ''}`
        };
      })
      .filter(Boolean);
    for (const [key, session] of Object.entries(options.nativeSessions || {})) {
      const row = nativeSessionRow(session, key, options, now);
      if (row) rows.push(row);
    }
    const sorted = rows.sort((a, b) => b.sortTime - a.sortTime || b.value - a.value || b.cost - a.cost || a.name.localeCompare(b.name));
    return foldSubagentRows(sorted);
  }

  // Reorder the sorted list so a subagent row sits directly after the session
  // that spawned it, wherever the child's own recency would otherwise place it.
  // A child waits for its parent's slot when the parent sorts later; orphaned
  // children (parent not in the same period) keep their sorted position, and
  // so does everything else relative to itself.
  function foldSubagentRows(rows) {
    const byKey = new Map(rows.map((row) => [row.key, row]));
    const emitted = new Set();
    const output = [];
    for (const row of rows) {
      if (emitted.has(row)) continue;
      if (row.subagent === true) {
        const parent = byKey.get(row.parentKey);
        if (parent && !emitted.has(parent)) continue;
      }
      emitted.add(row);
      output.push(row);
      for (const child of rows) {
        if (child.subagent !== true || emitted.has(child)) continue;
        if (byKey.get(child.parentKey) === row) {
          emitted.add(child);
          output.push(child);
        }
      }
    }
    for (const row of rows) {
      if (!emitted.has(row)) {
        emitted.add(row);
        output.push(row);
      }
    }
    return output;
  }

  function groupBackgroundReviewRows(rows, options = {}) {
    const primary = [];
    const reviews = [];
    for (const row of Array.isArray(rows) ? rows : []) {
      (row?.backgroundReview === true ? reviews : primary).push(row);
    }
    if (reviews.length === 0) return primary;
    const value = reviews.reduce((sum, row) => sum + finiteNumber(row.value), 0);
    const cost = reviews.reduce((sum, row) => sum + finiteNumber(row.cost), 0);
    const sortTime = reviews.reduce((max, row) => Math.max(max, finiteNumber(row.sortTime)), 0);
    const orderedReviews = [...reviews].sort((a, b) => finiteNumber(b.sortTime) - finiteNumber(a.sortTime));
    const latest = orderedReviews[0] || null;
    const countLabel = typeof options.countLabel === 'function'
      ? options.countLabel(reviews.length)
      : `${reviews.length} sessions`;
    const summary = {
      key: 'session-group:codex-auto-review',
      kind: 'summary',
      name: options.label || 'Codex Auto Review',
      subtitle: typeof options.summaryLabel === 'function'
        ? options.summaryLabel({
          count: reviews.length,
          countLabel,
          latestTime: compactSessionTime(sortTime, options.now || new Date()),
          latestValue: finiteNumber(latest?.value)
        })
        : '',
      detail: countLabel,
      value,
      cost,
      barValue: value,
      color: reviews[0]?.color || fallbackColors[0],
      stale: false,
      client: 'codex',
      sortTime,
      reviewGroup: true,
      backgroundReviewRows: orderedReviews
    };
    return [...primary, summary];
  }

  function sessionBreakdownIncomplete(stats, periodName) {
    const omitted = stats?.sessionDetailsOmitted || {};
    if (periodName === 'today') return finiteNumber(omitted.today) > 0;
    if (periodName === 'month') return finiteNumber(omitted.month) > 0;
    return false;
  }

  function archivedSessionCount(stats) {
    const periods = stats?.periods && typeof stats.periods === 'object' ? stats.periods : stats;
    const archivedKeys = new Set();
    for (const periodName of ['today', 'month', 'allTime']) {
      for (const [key, session] of Object.entries(periods?.[periodName]?.sessions || {})) {
        if (isReasonixSyntheticSession(session, key)) continue;
        if (session?.archived !== true && session?.deleted !== true && session?.sourceDeleted !== true) continue;
        archivedKeys.add(`${session?.client || ''}:${session?.sessionId || key}`);
      }
    }
    return archivedKeys.size;
  }

  return {
    applyBreakdownRowSemantics,
    archivedSessionCount,
    compactSessionTime,
    groupBackgroundReviewRows,
    handleBreakdownRowKeydown,
    sessionBreakdownIncomplete,
    sessionIdLabel,
    sessionRowsForPeriod
  };
});
