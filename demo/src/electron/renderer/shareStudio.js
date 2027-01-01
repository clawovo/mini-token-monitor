'use strict';

// The share studio: a small in-widget sheet that renders a social card with
// Canvas 2D, then hands the PNG to the main process for the clipboard or disk.
// Kept out of app.js (which already owns the rest of the widget) and injected
// with formatters, translations and a card-data reader so it stays testable.
(function exposeShareStudio(root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.TokenMonitorShareStudio = api;
})(typeof window !== 'undefined' ? window : null, function createShareStudioApi(root) {
  const ELEMENT_IDS = {
    overlay: 'shareOverlay',
    sheet: 'shareSheet',
    close: 'shareClose',
    title: 'shareTitle',
    subtitle: 'shareSubtitle',
    preview: 'sharePreview',
    formatLabel: 'shareFormatLabel',
    formatSeg: 'shareFormatSeg',
    themeLabel: 'shareThemeLabel',
    themeSeg: 'shareThemeSeg',
    copyImage: 'shareCopyImage',
    saveImage: 'shareSaveImage',
    shareX: 'shareShareX',
    copyCaption: 'shareCopyCaption',
    reveal: 'shareReveal',
    status: 'shareStatus'
  };

  const FORMAT_LABELS = {
    post: 'share.format.post',
    square: 'share.format.square',
    story: 'share.format.story'
  };

  const SHARE_URL = 'https://x.com/intent/post?text=';

  function defaultElements(documentRoot) {
    return Object.fromEntries(Object.entries(ELEMENT_IDS).map(([key, id]) => [key, documentRoot?.getElementById?.(id) || null]));
  }

  function createShareStudio(options = {}) {
    const documentRoot = options.root || (typeof document !== 'undefined' ? document : null);
    const elements = options.elements || defaultElements(documentRoot);
    const api = options.api || root?.tokenMonitor;
    const translate = typeof options.translate === 'function' ? options.translate : (key) => key;
    const getCardData = typeof options.getCardData === 'function' ? options.getCardData : () => null;
    const formatTokens = typeof options.formatTokens === 'function' ? options.formatTokens : (value) => String(value);
    const formatCost = typeof options.formatCost === 'function' ? options.formatCost : (value) => String(value);
    const formatPercent = typeof options.formatPercent === 'function' ? options.formatPercent : (value) => value + '%';
    const formatCredits = typeof options.formatCredits === 'function' ? options.formatCredits : (amount) => String(amount);
    const cardApi = options.cardApi || root?.TokenMonitorShareCard;
    const summaryApi = options.summaryApi || root?.TokenMonitorShareSummary;
    const appName = options.appName || 'Mini Token Monitor';
    const repo = options.repo || '';
    const state = {
      open: false,
      format: 'post',
      mode: '',
      modeTouched: false,
      accent: '#b7ead4',
      summary: null,
      icons: {},
      modelPills: [],
      counts: { tools: 0, providers: 0 },
      subscriptionValue: '',
      dataUrl: '',
      busy: false,
      statusKey: '',
      statusTone: '',
      statusParams: null,
      lastSavedPath: '',
      returnFocus: null
    };
    let bound = false;

    function formats() {
      return (cardApi?.FORMATS || []).map((format) => ({
        id: format.id,
        label: translate(FORMAT_LABELS[format.id] || format.id)
      }));
    }

    function modeOptions() {
      return [
        { id: 'dark', label: translate('share.theme.dark') },
        { id: 'light', label: translate('share.theme.light') }
      ];
    }

    function setStatus(key, tone = '', params = null) {
      state.statusKey = key || '';
      state.statusTone = tone || '';
      state.statusParams = params;
      renderStatus();
    }

    function renderStatus() {
      const node = elements.status;
      if (!node) return;
      node.textContent = state.statusKey ? translate(state.statusKey, state.statusParams || undefined) : '';
      node.classList?.toggle('is-error', state.statusTone === 'error');
      node.classList?.toggle('is-ok', state.statusTone === 'ok');
    }

    function cardOptions() {
      return {
        format: state.format,
        mode: state.mode === 'light' ? 'light' : 'dark',
        accent: state.accent,
        appName,
        appTagline: translate('share.card.appTagline', {
          tools: state.counts.tools || 30,
          providers: state.counts.providers || 24
        }),
        localSnapshot: translate('share.card.localSnapshot'),
        repo,
        icons: state.icons || {},
        emptyLabel: translate('share.card.empty'),
        noUsageLabel: translate('share.card.emptyTools'),
        noLimitsLabel: translate('share.card.noLimits'),
        last30Label: translate('share.card.last30'),
        toolsLabel: translate('share.card.tools'),
        limitsLabel: translate('share.card.limits'),
        modelsLabel: translate('share.card.models'),
        percentLabel: translate(state.summary?.showLimitUsed ? 'share.card.used' : 'share.card.left'),
        limitWindowFallback: translate('share.card.window'),
        expiredLabel: translate('share.card.expired'),
        allTimeLabel: translate('share.card.allTime'),
        allTimeInline: translate('share.card.allTimeInline', {
          tokens: formatTokens(state.summary?.allTimeTokens || 0)
        }),
        modelPills: state.modelPills,
        modelsTrackedLabel: translate('share.card.modelsTracked'),
        subscriptionValue: state.subscriptionValue || '',
        moreModelsLabel: translate('share.card.moreModels'),
        formatTokens,
        formatCost,
        formatPercent,
        formatCredits
      };
    }

    function renderPreview() {
      if (!state.summary || !elements.preview) return;
      const drew = cardApi?.drawShareCard?.(elements.preview, state.summary, cardOptions());
      try {
        state.dataUrl = drew ? elements.preview.toDataURL('image/png') : '';
      } catch (_) {
        state.dataUrl = '';
      }
    }

    function syncSegments() {
      for (const button of elements.formatSeg?.querySelectorAll('[data-format]') || []) {
        const active = button.dataset.format === state.format;
        button.classList?.toggle('is-active', active);
        button.setAttribute('aria-pressed', String(active));
      }
      for (const button of elements.themeSeg?.querySelectorAll('[data-mode]') || []) {
        const active = button.dataset.mode === state.mode;
        button.classList?.toggle('is-active', active);
        button.setAttribute('aria-pressed', String(active));
      }
    }

    function syncLabels() {
      if (elements.title) elements.title.textContent = translate('share.title');
      if (elements.subtitle) elements.subtitle.textContent = translate('share.subtitle');
      if (elements.formatLabel) elements.formatLabel.textContent = translate('share.formatLabel');
      if (elements.themeLabel) elements.themeLabel.textContent = translate('share.themeLabel');
      if (elements.copyImage) elements.copyImage.textContent = translate('share.actions.copyImage');
      if (elements.saveImage) elements.saveImage.textContent = translate('share.actions.saveImage');
      if (elements.shareX) elements.shareX.textContent = translate('share.actions.shareX');
      if (elements.copyCaption) elements.copyCaption.textContent = translate('share.actions.copyCaption');
      if (elements.reveal) elements.reveal.textContent = translate('share.actions.reveal');
      if (elements.close) {
        elements.close.title = translate('share.close');
        elements.close.setAttribute('aria-label', translate('share.close'));
      }
      for (const button of elements.formatSeg?.querySelectorAll('[data-format]') || []) {
        const entry = formats().find((format) => format.id === button.dataset.format);
        if (entry) button.textContent = entry.label;
      }
      for (const button of elements.themeSeg?.querySelectorAll('[data-mode]') || []) {
        const entry = modeOptions().find((mode) => mode.id === button.dataset.mode);
        if (entry) button.textContent = entry.label;
      }
    }

    function syncActions() {
      const hasImage = Boolean(state.dataUrl);
      for (const button of [elements.copyImage, elements.saveImage, elements.shareX]) {
        if (button) button.disabled = state.busy || !hasImage;
      }
      if (elements.copyCaption) elements.copyCaption.disabled = state.busy;
      if (elements.reveal) elements.reveal.classList?.toggle('hidden', !state.lastSavedPath);
      if (elements.shareX) elements.shareX.classList?.toggle('is-busy', state.busy);
    }

    function render() {
      syncLabels();
      syncSegments();
      renderPreview();
      syncActions();
      renderStatus();
    }

    function buildSegments() {
      if (elements.formatSeg && elements.formatSeg.childElementCount === 0) {
        for (const format of formats()) {
          const button = documentRoot.createElement('button');
          button.type = 'button';
          button.className = 'share-chip';
          button.dataset.format = format.id;
          button.textContent = format.label;
          elements.formatSeg.append(button);
        }
      }
      if (elements.themeSeg && elements.themeSeg.childElementCount === 0) {
        for (const mode of modeOptions()) {
          const button = documentRoot.createElement('button');
          button.type = 'button';
          button.className = 'share-chip';
          button.dataset.mode = mode.id;
          button.textContent = mode.label;
          elements.themeSeg.append(button);
        }
      }
    }

    function currentCaption() {
      if (!state.summary || !summaryApi) return '';
      return summaryApi.buildShareCaption(state.summary, {
        t: translate,
        formatTokens,
        formatCost,
        repo,
        subscriptionValue: state.subscriptionValue || ''
      });
    }

    function fileStem() {
      let day;
      try {
        day = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
      } catch (_) {
        day = new Date().toISOString().slice(0, 10);
      }
      return 'mini-token-monitor-' + day + '-' + state.format;
    }

    async function copyImage() {
      if (!state.dataUrl) return false;
      try {
        const result = await api?.share?.copyImage?.(state.dataUrl);
        if (result && result.ok === false) throw new Error(result.error || '');
        return true;
      } catch (error) {
        setStatus('share.status.copyFailed', 'error', { message: error?.message || '' });
        return false;
      }
    }

    async function handleCopyImage() {
      if (state.busy) return;
      state.busy = true;
      syncActions();
      try {
        if (await copyImage()) setStatus('share.status.imageCopied', 'ok');
      } finally {
        state.busy = false;
        syncActions();
      }
    }

    async function handleSaveImage() {
      if (state.busy || !state.dataUrl) return;
      state.busy = true;
      syncActions();
      try {
        const result = await api?.share?.saveImage?.({ dataUrl: state.dataUrl, fileName: fileStem() });
        if (result?.ok) {
          state.lastSavedPath = String(result.path || '');
          setStatus('share.status.saved', 'ok', { file: result.name || fileStem() + '.png' });
        } else if (!result?.canceled) {
          setStatus('share.status.saveFailed', 'error', { message: result?.error || '' });
        }
      } catch (error) {
        setStatus('share.status.saveFailed', 'error', { message: error?.message || '' });
      } finally {
        state.busy = false;
        syncActions();
      }
    }

    async function handleShareX() {
      if (state.busy) return;
      state.busy = true;
      syncActions();
      try {
        if (!(await copyImage())) return;
        const url = SHARE_URL + encodeURIComponent(currentCaption());
        await api?.openExternal?.(url);
        setStatus('share.status.shareOpened', 'ok');
      } catch (error) {
        setStatus('share.status.shareFailed', 'error', { message: error?.message || '' });
      } finally {
        state.busy = false;
        syncActions();
      }
    }

    async function handleCopyCaption() {
      if (state.busy) return;
      state.busy = true;
      syncActions();
      try {
        await api?.copyText?.(currentCaption());
        setStatus('share.status.captionCopied', 'ok');
      } catch (error) {
        setStatus('share.status.copyFailed', 'error', { message: error?.message || '' });
      } finally {
        state.busy = false;
        syncActions();
      }
    }

    function handleReveal(event) {
      event?.preventDefault?.();
      if (!state.lastSavedPath) return;
      api?.share?.reveal?.(state.lastSavedPath);
    }

    function focusableNodes() {
      if (!elements.sheet) return [];
      return Array.from(elements.sheet.querySelectorAll('button:not([disabled]), [tabindex]:not([tabindex="-1"])'))
        .filter((node) => !node.classList?.contains('hidden'));
    }

    function trapFocus(event) {
      const nodes = focusableNodes();
      if (nodes.length === 0) return;
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      if (event.shiftKey && documentRoot.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && documentRoot.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    function onKeydown(event) {
      if (!state.open) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
      } else if (event.key === 'Tab') {
        trapFocus(event);
      }
    }

    function handleBackdrop(event) {
      if (event.target === elements.overlay) close();
    }

    function open() {
      if (!elements.overlay) return;
      const data = getCardData();
      if (!data || !data.summary) return;
      state.summary = data.summary;
      state.icons = data.icons || {};
      state.modelPills = Array.isArray(data.modelPills) ? data.modelPills : [];
      state.counts = data.counts || state.counts;
      state.subscriptionValue = typeof data.subscriptionValue === 'string' ? data.subscriptionValue : '';
      state.accent = data.accent || state.accent;
      state.mode = state.modeTouched
        ? state.mode
        : (data.preferredMode === 'light' ? 'light' : 'dark');
      state.statusKey = '';
      state.statusTone = '';
      state.lastSavedPath = '';
      state.dataUrl = '';
      state.returnFocus = documentRoot?.activeElement || null;
      state.open = true;
      elements.overlay.classList?.add('open');
      elements.overlay.setAttribute('aria-hidden', 'false');
      if ('inert' in elements.overlay) elements.overlay.inert = false;
      render();
      elements.close?.focus?.();
    }

    function close() {
      if (!state.open) return;
      state.open = false;
      elements.overlay?.classList?.remove('open');
      elements.overlay?.setAttribute('aria-hidden', 'true');
      if (elements.overlay && 'inert' in elements.overlay) elements.overlay.inert = true;
      if (state.returnFocus && typeof state.returnFocus.focus === 'function') state.returnFocus.focus();
      state.returnFocus = null;
    }

    function refreshIfOpen() {
      if (!state.open) return;
      const data = getCardData();
      if (!data || !data.summary) return;
      state.summary = data.summary;
      state.icons = data.icons || state.icons;
      state.modelPills = Array.isArray(data.modelPills) ? data.modelPills : state.modelPills;
      state.counts = data.counts || state.counts;
      state.subscriptionValue = typeof data.subscriptionValue === 'string' ? data.subscriptionValue : state.subscriptionValue;
      state.accent = data.accent || state.accent;
      render();
    }

    function setFormat(format) {
      if (!formats().some((entry) => entry.id === format)) return;
      state.format = format;
      state.lastSavedPath = '';
      setStatus('');
      render();
    }

    function setMode(mode) {
      if (mode !== 'dark' && mode !== 'light') return;
      state.mode = mode;
      state.modeTouched = true;
      state.lastSavedPath = '';
      setStatus('');
      render();
    }

    function bind() {
      if (bound || !documentRoot) return;
      bound = true;
      buildSegments();
      elements.close?.addEventListener('click', close);
      elements.overlay?.addEventListener('click', handleBackdrop);
      elements.formatSeg?.addEventListener('click', (event) => {
        const button = event.target.closest('[data-format]');
        if (button) setFormat(button.dataset.format);
      });
      elements.themeSeg?.addEventListener('click', (event) => {
        const button = event.target.closest('[data-mode]');
        if (button) setMode(button.dataset.mode);
      });
      elements.copyImage?.addEventListener('click', handleCopyImage);
      elements.saveImage?.addEventListener('click', handleSaveImage);
      elements.shareX?.addEventListener('click', handleShareX);
      elements.copyCaption?.addEventListener('click', handleCopyCaption);
      elements.reveal?.addEventListener('click', handleReveal);
      documentRoot.addEventListener('keydown', onKeydown);
    }

    bind();

    return {
      open,
      close,
      bind,
      isOpen: () => state.open,
      refreshIfOpen,
      render,
      elements,
      getCaption: currentCaption,
      _state: state
    };
  }

  return { ELEMENT_IDS, SHARE_URL, createShareStudio };
});
