'use strict';

// Canvas renderer for the social share card. Pure geometry/colour helpers live
// beside the drawing code so a test can pin the layout and the contrast rules
// without a browser, while drawShareCard() owns the canvas-only work.
(function exposeShareCard(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.TokenMonitorShareCard = api;
})(typeof window !== 'undefined' ? window : null, function createShareCardApi() {
  const FORMATS = [
    { id: 'post', width: 1200, height: 630 },
    { id: 'square', width: 1080, height: 1080 },
    { id: 'story', width: 1080, height: 1920 }
  ];
  const DISPLAY_FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", "Inter", sans-serif';
  const MONO_FONT = 'ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace';
  const BLUE = '#5aa9ff';
  const INK = '#0a0d13';
  const PAPER = '#f6f8fb';

  function normalizeFormat(value) {
    return FORMATS.find((format) => format.id === value) || FORMATS[0];
  }

  function finiteNumber(value) {
    const number = Number(value);
    return Number.isFinite(number) ? number : 0;
  }

  function clamp01(value) {
    return Math.max(0, Math.min(1, finiteNumber(value)));
  }

  function hexToRgb(value) {
    const hex = String(value || '').trim();
    const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(hex);
    if (short) {
      return {
        r: parseInt(short[1] + short[1], 16),
        g: parseInt(short[2] + short[2], 16),
        b: parseInt(short[3] + short[3], 16)
      };
    }
    const long = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
    if (long) {
      return {
        r: parseInt(long[1], 16),
        g: parseInt(long[2], 16),
        b: parseInt(long[3], 16)
      };
    }
    return null;
  }

  function rgbToHex(rgb) {
    const channel = (value) => Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, '0');
    return '#' + channel(rgb.r) + channel(rgb.g) + channel(rgb.b);
  }

  function mixRgb(a, b, amount) {
    const t = clamp01(amount);
    return {
      r: a.r + (b.r - a.r) * t,
      g: a.g + (b.g - a.g) * t,
      b: a.b + (b.b - a.b) * t
    };
  }

  function mixColors(a, b, amount) {
    const from = hexToRgb(a);
    const to = hexToRgb(b);
    if (!from || !to) return a;
    return rgbToHex(mixRgb(from, to, amount));
  }

  function relativeLuminance(rgb) {
    const channel = (value) => {
      const v = value / 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * channel(rgb.r) + 0.7152 * channel(rgb.g) + 0.0722 * channel(rgb.b);
  }

  function colorLuminance(hex) {
    const rgb = hexToRgb(hex);
    return rgb ? relativeLuminance(rgb) : 0;
  }

  function contrastRatio(a, b) {
    const first = typeof a === 'string' ? hexToRgb(a) : a;
    const second = typeof b === 'string' ? hexToRgb(b) : b;
    if (!first || !second) return 1;
    const l1 = relativeLuminance(first);
    const l2 = relativeLuminance(second);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }

  function withAlpha(hex, alpha) {
    const rgb = hexToRgb(hex);
    if (!rgb) return 'rgba(255, 255, 255, ' + clamp01(alpha) + ')';
    return 'rgba(' + Math.round(rgb.r) + ', ' + Math.round(rgb.g) + ', ' + Math.round(rgb.b) + ', ' + clamp01(alpha) + ')';
  }

  // Nudge a colour toward white (on a dark canvas) or toward ink (on a light
  // one) until it clears the contrast floor. Black brand marks and pale accent
  // themes both land here, which is what keeps bars and icons legible.
  function ensureContrast(color, background, target = 2.6) {
    const fg = hexToRgb(color);
    const bg = hexToRgb(background);
    if (!fg || !bg) return color;
    if (contrastRatio(fg, bg) >= target) return rgbToHex(fg);
    const towardWhite = relativeLuminance(bg) < 0.35;
    const targetRgb = towardWhite ? { r: 255, g: 255, b: 255 } : { r: 9, g: 12, b: 18 };
    let output = fg;
    for (let step = 1; step <= 20; step += 1) {
      output = mixRgb(fg, targetRgb, step / 20);
      if (contrastRatio(output, bg) >= target) break;
    }
    return rgbToHex(output);
  }

  function isNeutral(rgb) {
    const luminance = relativeLuminance(rgb);
    return luminance < 0.015 || luminance > 0.92;
  }

  // Provider colours are shared with the widget, but many tracked clients use
  // near-black marks that disappear on a dark card. Neutral colours fall back
  // to a curated series palette; everything else is contrast-corrected in place
  // so the card still matches the app's vendor colours.
  function seriesColor(color, index, palette) {
    const rgb = hexToRgb(color);
    const base = palette.surfaceBase;
    const fallback = palette.series[index % palette.series.length];
    if (!rgb || isNeutral(rgb)) return fallback;
    // Keep the vendor hue and only shift its lightness: a brand blue that is too
    // pale for a white card must become a deeper blue, not an unrelated series
    // colour, or the same tool changes identity between the two card themes.
    return ensureContrast(color, base, palette.dark ? 2.4 : 3.0);
  }

  function makePalette(mode, accentInput) {
    const dark = mode !== 'light';
    const accent = hexToRgb(accentInput) ? String(accentInput).toLowerCase() : '#b7ead4';
    if (dark) {
      const surfaceBase = '#111826';
      return {
        dark: true,
        bgTop: '#080b11',
        bgBottom: '#121b28',
        bgBase: '#0b1018',
        surfaceBase,
        surface: 'rgba(255, 255, 255, 0.045)',
        surfaceStrong: 'rgba(255, 255, 255, 0.07)',
        border: 'rgba(255, 255, 255, 0.10)',
        divider: 'rgba(255, 255, 255, 0.085)',
        track: 'rgba(255, 255, 255, 0.07)',
        text: '#f4f8fd',
        muted: '#98a6ba',
        faint: 'rgba(244, 248, 253, 0.55)',
        accent: ensureContrast(accent, surfaceBase, 4.2),
        accentSoft: withAlpha(accent, 0.16),
        accentBorder: withAlpha(accent, 0.34),
        glowA: accent,
        glowB: BLUE,
        grid: '#ffffff',
        positive: '#5ee2a0',
        series: ['#7dd3fc', '#7ee2b8', '#fca5a5', '#c4b5fd', '#fcd34d']
      };
    }
    const surfaceBase = '#ffffff';
    const lightAccent = ensureContrast(accent, surfaceBase, 4.6);
    return {
      dark: false,
      bgTop: '#f8fafd',
      bgBottom: '#e7edf7',
      bgBase: PAPER,
      surfaceBase,
      surface: 'rgba(255, 255, 255, 0.78)',
      surfaceStrong: 'rgba(255, 255, 255, 0.92)',
      border: 'rgba(15, 23, 42, 0.085)',
      divider: 'rgba(15, 23, 42, 0.08)',
      track: 'rgba(15, 23, 42, 0.075)',
      text: '#121826',
      muted: '#5b6678',
      faint: 'rgba(18, 24, 38, 0.55)',
      accent: lightAccent,
      accentSoft: withAlpha(lightAccent, 0.12),
      accentBorder: withAlpha(lightAccent, 0.30),
      glowA: ensureContrast(accent, surfaceBase, 2.2),
      glowB: BLUE,
      grid: '#0f172a',
      positive: '#0f8a5f',
      series: ['#0b6fa4', '#0b7a58', '#b23a35', '#5b3fd1', '#946200']
    };
  }

  function initialsFor(name) {
    const words = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) return '?';
    if (words.length === 1) return words[0].slice(0, 1).toUpperCase();
    return (words[0][0] + words[1][0]).toUpperCase();
  }

  function fitFontSize({ text, maxWidth, startSize, minSize = 10, step = 1, measure }) {
    const width = Math.max(0, finiteNumber(maxWidth));
    const textValue = String(text === undefined || text === null ? '' : text);
    let size = Math.max(minSize, startSize);
    const floor = Math.max(1, minSize);
    while (size > floor) {
      if (measure(textValue, size) <= width) break;
      size -= Math.max(0.5, step);
    }
    return Math.max(floor, size);
  }

  function cardLayout(formatId) {
    const format = normalizeFormat(formatId);
    if (format.id === 'square') {
      return {
        ...format,
        pad: 72,
        logo: { x: 72, y: 64, size: 56 },
        dividerY: 140,
        contentW: 936,
        hero: { x: 72, y: 168, w: 936 },
        chipY: 176,
        numberY: 322,
        costY: 372,
        spark: { x: 72, y: 414, w: 936, h: 92, labelY: 402 },
        tools: { x: 72, y: 522, w: 936, titleY: 536, rowTop: 556, rowH: 44 },
        panel: { x: 72, y: 762, w: 936, h: 152, horizontal: true },
        footer: { dividerY: 958, modelsY: 984, brandY: 1016 }
      };
    }
    if (format.id === 'story') {
      return {
        ...format,
        pad: 84,
        logo: { x: 84, y: 92, size: 64 },
        dividerY: 176,
        contentW: 912,
        hero: { x: 84, y: 206, w: 912 },
        chipY: 214,
        numberY: 420,
        costY: 474,
        spark: { x: 84, y: 552, w: 912, h: 172, labelY: 538 },
        tools: { x: 84, y: 754, w: 912, titleY: 768, rowTop: 792, rowH: 62 },
        ribbon: { x: 84, y: 1150, w: 912, h: 96 },
        panel: { x: 84, y: 1284, w: 912, h: 430, horizontal: false },
        footer: { dividerY: 1782, modelsY: 1808, brandY: 1846 }
      };
    }
    return {
      ...format,
      pad: 64,
      logo: { x: 64, y: 40, size: 50 },
      dividerY: 108,
      contentW: 1072,
      hero: { x: 64, y: 122, w: 616 },
      chipY: 128,
      numberY: 248,
      costY: 290,
      spark: { x: 64, y: 322, w: 616, h: 60, labelY: 312 },
      tools: { x: 64, y: 392, w: 616, titleY: 406, rowTop: 418, rowH: 32 },
      panel: { x: 744, y: 136, w: 392, h: 420, horizontal: false },
      footer: { dividerY: 560, modelsY: 584, brandY: 608 }
    };
  }

  function typeScale(formatId) {
    if (formatId === 'square') {
      return {
        word: 22, sub: 11, date: 16, snapshot: 10, eyebrow: 18, number: 120, cost: 32,
        section: 15, rowName: 19, rowValue: 17, rowShare: 14, icon: 26,
        panelName: 17, panelPercent: 34, panelMeta: 13, footer: 13, modelPill: 14, ribbonLabel: 13, ribbonValue: 34
      };
    }
    if (formatId === 'story') {
      return {
        word: 26, sub: 13, date: 18, snapshot: 11, eyebrow: 22, number: 168, cost: 40,
        section: 17, rowName: 23, rowValue: 21, rowShare: 16, icon: 34,
        panelName: 20, panelPercent: 42, panelMeta: 15, footer: 15, modelPill: 15, ribbonLabel: 14, ribbonValue: 42
      };
    }
    return {
      word: 19, sub: 10, date: 14, snapshot: 9, eyebrow: 17, number: 82, cost: 28,
      section: 12, rowName: 16, rowValue: 14.5, rowShare: 12, icon: 21,
      panelName: 14.5, panelPercent: 29, panelMeta: 11.5, footer: 11.5, modelPill: 12.5, ribbonLabel: 12, ribbonValue: 32
    };
  }

  function font(size, weight, family) {
    return weight + ' ' + (Math.round(size * 10) / 10) + 'px ' + family;
  }

  function roundedRect(ctx, x, y, w, h, radius) {
    const r = Math.max(0, Math.min(radius, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function trackedWidth(ctx, text, tracking) {
    const glyphs = Array.from(String(text));
    if (glyphs.length === 0) return 0;
    return glyphs.reduce((sum, glyph) => sum + ctx.measureText(glyph).width + tracking, 0) - tracking;
  }

  function drawTracked(ctx, text, x, y, tracking, align = 'left') {
    const glyphs = Array.from(String(text));
    const width = trackedWidth(ctx, text, tracking);
    let cursor = align === 'right' ? x - width : (align === 'center' ? x - width / 2 : x);
    for (const glyph of glyphs) {
      ctx.fillText(glyph, cursor, y);
      cursor += ctx.measureText(glyph).width + tracking;
    }
    return width;
  }

  function truncateToWidth(ctx, text, maxWidth) {
    const value = String(text || '');
    if (ctx.measureText(value).width <= maxWidth) return value;
    const ellipsis = '…';
    let low = 0;
    let high = value.length;
    while (low < high) {
      const mid = Math.ceil((low + high) / 2);
      if (ctx.measureText(value.slice(0, mid) + ellipsis).width <= maxWidth) low = mid;
      else high = mid - 1;
    }
    return low > 0 ? value.slice(0, low) + ellipsis : ellipsis;
  }

  function radial(ctx, x, y, radius, color, alpha) {
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, Math.max(1, radius));
    gradient.addColorStop(0, withAlpha(color, alpha));
    gradient.addColorStop(0.55, withAlpha(color, alpha * 0.42));
    gradient.addColorStop(1, withAlpha(color, 0));
    ctx.fillStyle = gradient;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }

  function paintBackground(ctx, layout, palette) {
    const width = layout.width;
    const height = layout.height;
    const wash = ctx.createLinearGradient(0, 0, width * 0.35, height);
    wash.addColorStop(0, palette.bgTop);
    wash.addColorStop(1, palette.bgBottom);
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, width, height);

    radial(ctx, width * 0.08, height * 0.02, Math.max(width, height) * 0.78, palette.glowA, palette.dark ? 0.30 : 0.20);
    radial(ctx, width * 0.98, height * 0.9, Math.max(width, height) * 0.62, palette.glowB, palette.dark ? 0.20 : 0.12);

    const step = layout.id === 'story' ? 76 : (layout.id === 'square' ? 64 : 54);
    ctx.save();
    ctx.strokeStyle = withAlpha(palette.grid, palette.dark ? 0.045 : 0.035);
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = step; x < width; x += step) {
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, height);
    }
    for (let y = step; y < height; y += step) {
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(width, y + 0.5);
    }
    ctx.stroke();
    ctx.restore();

    const vignette = ctx.createRadialGradient(width / 2, height * 0.45, Math.min(width, height) * 0.2, width / 2, height * 0.45, Math.max(width, height) * 0.78);
    vignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vignette.addColorStop(1, palette.dark ? 'rgba(0, 0, 0, 0.42)' : 'rgba(15, 23, 42, 0.05)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, width, height);

    const inset = layout.id === 'story' ? 22 : 16;
    ctx.strokeStyle = palette.dark ? 'rgba(255, 255, 255, 0.09)' : 'rgba(15, 23, 42, 0.07)';
    ctx.lineWidth = 2;
    roundedRect(ctx, inset, inset, width - inset * 2, height - inset * 2, layout.id === 'story' ? 40 : 28);
    ctx.stroke();
  }

  // The brand mark is the M from the app icon, not a sigma. Drawn as geometry so
  // the card never depends on a font being installed for the logo to read right.
  function paintBrandMark(ctx, x, y, size, ink) {
    const left = x + size * 0.27;
    const right = x + size * 0.73;
    const top = y + size * 0.28;
    const bottom = y + size * 0.72;
    const valley = y + size * 0.6;
    ctx.beginPath();
    ctx.moveTo(left, bottom);
    ctx.lineTo(left, top);
    ctx.lineTo(x + size * 0.5, valley);
    ctx.lineTo(right, top);
    ctx.lineTo(right, bottom);
    ctx.lineWidth = Math.max(2, size * 0.115);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = ink;
    ctx.stroke();
  }

  function paintLogoBadge(ctx, layout, palette) {
    const x = layout.logo.x;
    const y = layout.logo.y;
    const size = layout.logo.size;
    const gradient = ctx.createLinearGradient(x, y, x + size, y + size);
    gradient.addColorStop(0, palette.accent);
    gradient.addColorStop(1, mixColors(palette.accent, INK, 0.22));
    ctx.save();
    ctx.shadowColor = withAlpha(palette.accent, 0.35);
    ctx.shadowBlur = size * 0.5;
    ctx.shadowOffsetY = size * 0.12;
    roundedRect(ctx, x, y, size, size, size * 0.3);
    ctx.fillStyle = gradient;
    ctx.fill();
    ctx.restore();
    const ink = colorLuminance(palette.accent) > 0.5 ? INK : '#ffffff';
    paintBrandMark(ctx, x, y, size, ink);
  }

  function paintHeader(ctx, layout, palette, type, options, summary) {
    paintLogoBadge(ctx, layout, palette);
    const logo = layout.logo;
    ctx.textAlign = 'left';
    ctx.fillStyle = palette.text;
    ctx.font = font(type.word, 650, DISPLAY_FONT);
    drawTracked(ctx, String(options.appName || 'Mini Token Monitor').toUpperCase(), logo.x + logo.size + 16, logo.y + logo.size * 0.55, type.word * 0.14);
    ctx.fillStyle = palette.muted;
    ctx.font = font(type.sub, 550, MONO_FONT);
    drawTracked(ctx, String(options.appTagline || '').toUpperCase(), logo.x + logo.size + 16, logo.y + logo.size * 0.55 + type.sub * 1.55, type.sub * 0.2);

    const right = layout.width - layout.pad;
    ctx.textAlign = 'right';
    ctx.fillStyle = palette.text;
    ctx.font = font(type.date, 550, MONO_FONT);
    if (summary.dateLabel) ctx.fillText(summary.dateLabel, right, logo.y + type.date * 0.72);
    ctx.fillStyle = palette.faint;
    ctx.font = font(type.snapshot, 600, MONO_FONT);
    drawTracked(ctx, String(options.localSnapshot || '').toUpperCase(), right, logo.y + type.date * 0.72 + type.snapshot * 1.9, type.snapshot * 0.16, 'right');

    ctx.textAlign = 'left';
    ctx.strokeStyle = palette.divider;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(layout.pad, layout.dividerY);
    ctx.lineTo(right, layout.dividerY);
    ctx.stroke();
  }

  function paintChip(ctx, x, y, text, palette, size, tracking) {
    ctx.font = font(size, 650, MONO_FONT);
    const width = trackedWidth(ctx, text, tracking) + size * 1.9;
    const height = size * 1.72;
    roundedRect(ctx, x, y, width, height, height / 2);
    ctx.fillStyle = palette.accentSoft;
    ctx.fill();
    ctx.strokeStyle = palette.accentBorder;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = palette.accent;
    drawTracked(ctx, text, x + size * 0.95, y + height * 0.66, tracking);
    return { width, height };
  }

  function paintHero(ctx, layout, palette, type, options, summary) {
    const hero = layout.hero;
    paintChip(ctx, hero.x, layout.chipY, String(summary.periodLabel || '').toUpperCase(), palette, type.eyebrow, type.eyebrow * 0.14);

    const numberText = options.formatTokens(summary.totalTokens);
    const maxWidth = hero.w;
    const numberSize = fitFontSize({
      text: numberText,
      maxWidth,
      startSize: type.number,
      minSize: type.number * 0.54,
      measure: (text, size) => {
        ctx.font = font(size, 640, MONO_FONT);
        return ctx.measureText(text).width;
      }
    });
    ctx.font = font(numberSize, 640, MONO_FONT);
    ctx.fillStyle = palette.text;
    ctx.save();
    ctx.shadowColor = withAlpha(palette.accent, palette.dark ? 0.22 : 0.1);
    ctx.shadowBlur = numberSize * 0.3;
    ctx.fillText(numberText, hero.x, layout.numberY);
    ctx.restore();

    ctx.font = font(type.cost, 550, MONO_FONT);
    ctx.fillStyle = palette.muted;
    const costText = options.formatCost(summary.costUsd);
    const costWidth = ctx.measureText(costText).width;
    ctx.fillStyle = palette.accent;
    ctx.beginPath();
    ctx.arc(hero.x + type.cost * 0.2, layout.costY - type.cost * 0.31, Math.max(3, type.cost * 0.13), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = palette.muted;
    ctx.fillText(costText, hero.x + type.cost * 0.6, layout.costY);

    if (!summary.hasData) {
      ctx.font = font(type.panelMeta, 500, MONO_FONT);
      ctx.fillStyle = palette.faint;
      ctx.fillText(String(options.emptyLabel || ''), hero.x + type.cost * 0.6 + costWidth + 16, layout.costY);
    }
  }

  function paintSparkline(ctx, layout, palette, type, options, summary) {
    const spark = layout.spark;
    const points = summary.sparkline;
    // No history means no chart: drawing the "last 30 days" label above an empty
    // band reads as a rendering failure rather than as "history is off".
    if (points.length < 2) return;
    ctx.font = font(type.section * 0.86, 600, MONO_FONT);
    ctx.fillStyle = palette.muted;
    drawTracked(ctx, String(options.last30Label || '').toUpperCase(), spark.x, spark.labelY, type.section * 0.12);
    const peak = points.reduce((max, point) => Math.max(max, point.tokens), 0);
    ctx.textAlign = 'right';
    ctx.fillStyle = palette.faint;
    ctx.fillText(options.formatTokens(peak), spark.x + spark.w, spark.labelY);
    ctx.textAlign = 'left';

    const bottom = spark.y + spark.h;
    const top = spark.y + spark.h * 0.08;
    const stepX = spark.w / (points.length - 1);
    const pointY = (point) => (peak > 0 ? bottom - (point.tokens / peak) * (bottom - top) : bottom);
    const coords = points.map((point, index) => ({ x: spark.x + index * stepX, y: pointY(point) }));

    const area = ctx.createLinearGradient(0, top, 0, bottom);
    area.addColorStop(0, withAlpha(palette.accent, palette.dark ? 0.30 : 0.22));
    area.addColorStop(1, withAlpha(palette.accent, 0));
    ctx.beginPath();
    ctx.moveTo(coords[0].x, bottom);
    for (const point of coords) ctx.lineTo(point.x, point.y);
    ctx.lineTo(coords[coords.length - 1].x, bottom);
    ctx.closePath();
    ctx.fillStyle = area;
    ctx.fill();

    ctx.beginPath();
    coords.forEach((point, index) => (index === 0 ? ctx.moveTo(point.x, point.y) : ctx.lineTo(point.x, point.y)));
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = Math.max(1.8, spark.h * 0.022);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();

    const last = coords[coords.length - 1];
    ctx.save();
    ctx.shadowColor = withAlpha(palette.accent, 0.7);
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.arc(last.x, last.y, Math.max(2.6, spark.h * 0.045), 0, Math.PI * 2);
    ctx.fillStyle = palette.accent;
    ctx.fill();
    ctx.restore();
    ctx.beginPath();
    ctx.arc(last.x, last.y, Math.max(1, spark.h * 0.016), 0, Math.PI * 2);
    ctx.fillStyle = palette.dark ? '#0b1018' : '#ffffff';
    ctx.fill();

    ctx.strokeStyle = withAlpha(palette.grid, palette.dark ? 0.10 : 0.08);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(spark.x, bottom);
    ctx.lineTo(spark.x + spark.w, bottom);
    ctx.stroke();

  }

  const iconMaskCache = typeof WeakMap === 'function' ? new WeakMap() : null;

  function maskIcon(ctx, image, x, y, size, color, name) {
    const px = Math.max(1, Math.round(size));
    if (image && iconMaskCache) {
      let variants = iconMaskCache.get(image);
      if (!variants) {
        variants = new Map();
        iconMaskCache.set(image, variants);
      }
      const key = px + ':' + color;
      let mask = variants.get(key);
      if (!mask) {
        mask = document.createElement('canvas');
        mask.width = px;
        mask.height = px;
        const maskCtx = mask.getContext('2d');
        maskCtx.drawImage(image, 0, 0, px, px);
        maskCtx.globalCompositeOperation = 'source-in';
        maskCtx.fillStyle = color;
        maskCtx.fillRect(0, 0, px, px);
        variants.set(key, mask);
      }
      ctx.drawImage(mask, x, y, size, size);
      return;
    }
    roundedRect(ctx, x, y, size, size, size * 0.28);
    ctx.fillStyle = withAlpha(color, 0.16);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.font = font(size * 0.44, 700, DISPLAY_FONT);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initialsFor(name), x + size / 2, y + size / 2 + size * 0.02);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  }

  function paintToolRows(ctx, layout, palette, type, options, summary) {
    const tools = layout.id === 'story' ? summary.tools.slice(0, 5) : summary.tools.slice(0, 4);
    const box = layout.tools;
    ctx.font = font(type.section, 650, MONO_FONT);
    ctx.fillStyle = palette.muted;
    drawTracked(ctx, String(options.toolsLabel || '').toUpperCase(), box.x, box.titleY, type.section * 0.14);
    if (summary.toolCount > 0) {
      ctx.textAlign = 'right';
      ctx.fillStyle = palette.faint;
      ctx.font = font(type.rowShare, 500, MONO_FONT);
      ctx.fillText(String(summary.toolCount), box.x + box.w, box.titleY);
      ctx.textAlign = 'left';
    }
    if (tools.length === 0) {
      ctx.fillStyle = palette.faint;
      ctx.font = font(type.rowName, 500, MONO_FONT);
      ctx.fillText(String(options.noUsageLabel || ''), box.x, box.rowTop + type.rowName);
      return;
    }
    const barHeight = Math.max(2.5, box.rowH * 0.085);
    tools.forEach((tool, index) => {
      const top = box.rowTop + index * box.rowH;
      const color = seriesColor(tool.color, index, palette);
      const iconSize = type.icon;
      maskIcon(ctx, options.icons ? options.icons[tool.id] : null, box.x, top + (box.rowH - barHeight - iconSize) / 2 - 2, iconSize, color, tool.name);
      const textBaseline = top + type.rowName * 0.78 + 2;
      const valueText = options.formatTokens(tool.tokens);
      ctx.font = font(type.rowValue, 600, MONO_FONT);
      const valueWidth = ctx.measureText(valueText).width;
      const shareText = options.formatPercent(Math.round(tool.share * 100));
      ctx.font = font(type.rowShare, 500, MONO_FONT);
      const shareWidth = ctx.measureText(shareText).width;
      const textLeft = box.x + iconSize + type.rowName * 0.65;
      const valueLeft = box.x + box.w - valueWidth;
      const shareLeft = valueLeft - shareWidth - type.rowName * 0.6;

      ctx.fillStyle = palette.text;
      ctx.font = font(type.rowName, 560, DISPLAY_FONT);
      ctx.fillText(truncateToWidth(ctx, tool.name, Math.max(20, shareLeft - textLeft - 10)), textLeft, textBaseline);
      ctx.font = font(type.rowValue, 600, MONO_FONT);
      ctx.fillStyle = palette.text;
      ctx.fillText(valueText, valueLeft, textBaseline);
      ctx.font = font(type.rowShare, 500, MONO_FONT);
      ctx.fillStyle = palette.faint;
      ctx.fillText(shareText, shareLeft, textBaseline);

      const barY = top + box.rowH - barHeight - 2;
      roundedRect(ctx, textLeft, barY, box.w - (textLeft - box.x), barHeight, barHeight / 2);
      ctx.fillStyle = palette.track;
      ctx.fill();
      const fillWidth = Math.max(0, (box.w - (textLeft - box.x)) * tool.share);
      if (fillWidth > 0.5) {
        roundedRect(ctx, textLeft, barY, Math.max(barHeight, fillWidth), barHeight, barHeight / 2);
        ctx.fillStyle = color;
        ctx.fill();
      }
    });
  }

  function paintPanelShell(ctx, layout, palette) {
    const panel = layout.panel;
    ctx.save();
    ctx.shadowColor = palette.dark ? 'rgba(0, 0, 0, 0.38)' : 'rgba(15, 23, 42, 0.10)';
    ctx.shadowBlur = 34;
    ctx.shadowOffsetY = 14;
    roundedRect(ctx, panel.x, panel.y, panel.w, panel.h, 24);
    ctx.fillStyle = palette.surface;
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 1.2;
    roundedRect(ctx, panel.x, panel.y, panel.w, panel.h, 24);
    ctx.stroke();
  }

  function paintLimitRows(ctx, layout, palette, type, options, rows) {
    const panel = layout.panel;
    const pad = layout.id === 'story' ? 26 : 22;
    rows.forEach((row, index) => {
      const rowHeight = Math.min(150, (panel.h - (layout.id === 'story' ? 74 : 58)) / Math.max(1, rows.length));
      const top = panel.y + (layout.id === 'story' ? 64 : 54) + index * rowHeight;
      const nameBaseline = top + type.panelName;
      const iconSize = layout.id === 'story' ? 30 : 24;
      const color = seriesColor(row.color, index, palette);
      const icon = options.icons ? (options.icons[row.iconId] || options.icons[row.id]) : null;
      maskIcon(ctx, icon, panel.x + pad, nameBaseline - iconSize * 0.82, iconSize, color, row.name);
      const nameLeft = panel.x + pad + iconSize + 12;
      const window = row.windows[0] || {};
      const percent = window.percent;
      const percentText = percent === null || percent === undefined
        ? '—'
        : options.formatPercent(Math.round(percent));
      ctx.font = font(type.panelPercent, 650, MONO_FONT);
      const percentWidth = ctx.measureText(percentText).width;
      ctx.fillStyle = palette.text;
      ctx.fillText(percentText, panel.x + panel.w - pad - percentWidth, nameBaseline + 2);
      ctx.textAlign = 'right';
      ctx.fillStyle = palette.faint;
      ctx.font = font(type.panelMeta * 0.86, 600, MONO_FONT);
      drawTracked(ctx, String(options.percentLabel || '').toUpperCase(), panel.x + panel.w - pad - percentWidth, nameBaseline + 2, type.panelMeta * 0.1, 'right');
      ctx.textAlign = 'left';

      ctx.fillStyle = palette.text;
      ctx.font = font(type.panelName, 560, DISPLAY_FONT);
      const nameRight = panel.x + panel.w - pad - percentWidth - type.panelMeta * 3.2;
      ctx.fillText(truncateToWidth(ctx, row.name, Math.max(40, nameRight - nameLeft)), nameLeft, nameBaseline);

      const barY = nameBaseline + type.panelMeta * 1.5;
      const barWidth = panel.w - pad * 2;
      const barHeight = Math.max(3, type.panelMeta * 0.36);
      roundedRect(ctx, panel.x + pad, barY, barWidth, barHeight, barHeight / 2);
      ctx.fillStyle = palette.track;
      ctx.fill();
      const ratio = Math.max(0, Math.min(1, (percent || 0) / 100));
      if (ratio > 0.004) {
        const fill = ctx.createLinearGradient(panel.x + pad, barY, panel.x + pad + barWidth, barY);
        fill.addColorStop(0, color);
        fill.addColorStop(1, mixColors(color, palette.accent, 0.45));
        roundedRect(ctx, panel.x + pad, barY, Math.max(barHeight, barWidth * ratio), barHeight, barHeight / 2);
        ctx.fillStyle = fill;
        ctx.fill();
      }
      const metaBaseline = barY + type.panelMeta * 1.7;
      ctx.font = font(type.panelMeta, 500, MONO_FONT);
      ctx.fillStyle = palette.muted;
      const windowLabel = String(window.label || '').trim() || String(options.limitWindowFallback || '');
      const credits = window.credits && window.credits.amount !== null
        ? options.formatCredits(window.credits.amount, window.credits.currency)
        : '';
      const leftText = [windowLabel, credits].filter(Boolean).join(' · ');
      ctx.fillText(truncateToWidth(ctx, leftText, barWidth * 0.62), panel.x + pad, metaBaseline);
      if (window.planStatus === 'expired') {
        ctx.textAlign = 'right';
        ctx.fillStyle = palette.muted;
        ctx.fillText(String(options.expiredLabel || ''), panel.x + panel.w - pad, metaBaseline);
        ctx.textAlign = 'left';
      }

      if (index < rows.length - 1 && !panel.horizontal) {
        ctx.strokeStyle = palette.divider;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(panel.x + pad, top + rowHeight - type.panelMeta * 0.4);
        ctx.lineTo(panel.x + panel.w - pad, top + rowHeight - type.panelMeta * 0.4);
        ctx.stroke();
      }
    });
  }

  function paintLimitCards(ctx, layout, palette, type, options, rows) {
    const panel = layout.panel;
    const pad = 22;
    const gap = 18;
    const cardW = (panel.w - pad * 2 - gap * (rows.length - 1)) / Math.max(1, rows.length);
    const top = panel.y + 50;
    const cardH = panel.h - 66;
    rows.forEach((row, index) => {
      const x = panel.x + pad + index * (cardW + gap);
      roundedRect(ctx, x, top, cardW, cardH, 16);
      ctx.fillStyle = palette.dark ? 'rgba(255, 255, 255, 0.045)' : 'rgba(15, 23, 42, 0.035)';
      ctx.fill();
      const color = seriesColor(row.color, index, palette);
      const iconSize = 22;
      const icon = options.icons ? (options.icons[row.iconId] || options.icons[row.id]) : null;
      maskIcon(ctx, icon, x + 16, top + 12, iconSize, color, row.name);
      ctx.fillStyle = palette.text;
      ctx.font = font(14, 560, DISPLAY_FONT);
      ctx.fillText(truncateToWidth(ctx, row.name, cardW - 64), x + 48, top + 28);
      const window = row.windows[0] || {};
      const percentText = window.percent === null || window.percent === undefined
        ? '—'
        : options.formatPercent(Math.round(window.percent));
      ctx.fillStyle = palette.text;
      ctx.font = font(30, 650, MONO_FONT);
      const percentWidth = ctx.measureText(percentText).width;
      ctx.fillText(percentText, x + 16, top + 68);
      ctx.fillStyle = palette.faint;
      ctx.font = font(10, 600, MONO_FONT);
      drawTracked(ctx, String(options.percentLabel || '').toUpperCase(), x + 20 + percentWidth, top + 66, 1, 'left');
      const barY = top + cardH - 16;
      roundedRect(ctx, x + 16, barY, cardW - 32, 4, 2);
      ctx.fillStyle = palette.track;
      ctx.fill();
      const ratio = Math.max(0, Math.min(1, (window.percent || 0) / 100));
      if (ratio > 0.004) {
        roundedRect(ctx, x + 16, barY, Math.max(4, (cardW - 32) * ratio), 4, 2);
        ctx.fillStyle = color;
        ctx.fill();
      }
    });
  }

  function paintModelRows(ctx, layout, palette, type, options, models) {
    const panel = layout.panel;
    const pad = 22;
    const rows = models.slice(0, layout.id === 'post' ? 4 : 3);
    rows.forEach((model, index) => {
      const rowHeight = Math.min(112, (panel.h - 58) / Math.max(1, rows.length));
      const top = panel.y + 54 + index * rowHeight;
      const baseline = top + type.panelName;
      const color = seriesColor(model.color, index, palette);
      const iconSize = layout.id === 'story' ? 26 : 20;
      maskIcon(ctx, options.icons ? options.icons[model.id] : null, panel.x + pad, baseline - iconSize * 0.85, iconSize, color, model.name);
      const left = panel.x + pad + iconSize + 10;
      const percentText = options.formatPercent(Math.round(model.share * 100));
      ctx.font = font(type.panelMeta, 600, MONO_FONT);
      const percentWidth = ctx.measureText(percentText).width;
      ctx.fillStyle = palette.faint;
      ctx.fillText(percentText, panel.x + panel.w - pad - percentWidth, baseline);
      ctx.fillStyle = palette.text;
      ctx.font = font(type.panelName, 550, DISPLAY_FONT);
      ctx.fillText(truncateToWidth(ctx, model.name, panel.x + panel.w - pad - percentWidth - left - 14), left, baseline);
      const barY = baseline + type.panelMeta * 0.9;
      const width = panel.w - pad * 2 - iconSize - 10;
      roundedRect(ctx, left, barY, width, 3, 1.5);
      ctx.fillStyle = palette.track;
      ctx.fill();
      if (model.share > 0.004) {
        roundedRect(ctx, left, barY, Math.max(3, width * model.share), 3, 1.5);
        ctx.fillStyle = color;
        ctx.fill();
      }
    });
  }

  function paintPanel(ctx, layout, palette, type, options, summary) {
    paintPanelShell(ctx, layout, palette);
    const panel = layout.panel;
    const pad = layout.id === 'story' ? 26 : 22;
    const hasLimits = summary.limits.length > 0;
    const hasModels = summary.models.length > 0;
    // An entirely empty period has neither, so keep the LIMITS heading rather
    // than labelling an empty box "Top models".
    const panelTitle = hasLimits || !hasModels ? options.limitsLabel : options.modelsLabel;
    ctx.fillStyle = palette.muted;
    ctx.font = font(type.section, 650, MONO_FONT);
    drawTracked(ctx, String(panelTitle || '').toUpperCase(), panel.x + pad, panel.y + (layout.id === 'story' ? 42 : 36), type.section * 0.14);
    if (hasLimits) {
      if (panel.horizontal) paintLimitCards(ctx, layout, palette, type, options, summary.limits);
      else paintLimitRows(ctx, layout, palette, type, options, summary.limits);
      return;
    }
    if (summary.models.length > 0) {
      paintModelRows(ctx, layout, palette, type, options, summary.models);
      return;
    }
    ctx.fillStyle = palette.faint;
    ctx.font = font(type.panelName, 500, MONO_FONT);
    ctx.fillText(String(options.noLimitsLabel || ''), panel.x + pad, panel.y + panel.h / 2);
  }

  function paintRibbon(ctx, layout, palette, type, options, summary) {
    const ribbon = layout.ribbon;
    if (!ribbon) return;
    roundedRect(ctx, ribbon.x, ribbon.y, ribbon.w, ribbon.h, 20);
    ctx.fillStyle = palette.surface;
    ctx.fill();
    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = palette.accent;
    roundedRect(ctx, ribbon.x, ribbon.y + 18, 5, ribbon.h - 36, 3);
    ctx.fill();
    ctx.fillStyle = palette.muted;
    ctx.font = font(type.ribbonLabel, 650, MONO_FONT);
    drawTracked(ctx, String(options.allTimeLabel || '').toUpperCase(), ribbon.x + 30, ribbon.y + ribbon.h * 0.42, type.ribbonLabel * 0.16);
    ctx.fillStyle = palette.text;
    ctx.font = font(type.ribbonValue, 640, MONO_FONT);
    ctx.textAlign = 'right';
    ctx.fillText(options.formatTokens(summary.allTimeTokens), ribbon.x + ribbon.w - 26, ribbon.y + ribbon.h * 0.72);
    ctx.textAlign = 'left';
  }

  // How many model pills fit on the measured row. Reserving the trailing
  // "+ more" pill only when the untrimmed row actually overflows keeps the last
  // slot from being wasted when every brand fits.
  function trimPillCount({ widths, gap, moreWidth, available }) {
    if (!Array.isArray(widths) || widths.length === 0) return 0;
    const sum = (values) => values.reduce((total, value) => total + value, 0);
    const untrimmed = sum(widths) + gap * Math.max(0, widths.length - 1);
    const reserve = untrimmed > available ? moreWidth + gap : 0;
    let shown = widths.length;
    while (shown > 1 && sum(widths.slice(0, shown)) + gap * Math.max(0, shown - 1) + reserve > available) {
      shown -= 1;
    }
    return shown;
  }

  // The model rail is the promotional payload: real vendor marks and names say
  // "this tracks Claude, GPT, Gemini, DeepSeek…" far faster than three claims.
  // Pills shrink by dropping least-important brands first, then a "+ more" pill.
  function paintModelRail(ctx, layout, palette, type, options) {
    const models = Array.isArray(options.modelPills) ? options.modelPills.filter((model) => model && model.name) : [];
    if (models.length === 0) return;
    const footer = layout.footer;
    const size = type.modelPill;
    const iconSize = Math.round(size * 1.25);
    const pillHeight = Math.round(size * 1.95);
    const padX = Math.round(size * 0.78);
    const gap = Math.round(size * 0.55);
    const textGap = Math.round(size * 0.38);
    const prefix = String(options.modelsTrackedLabel || '').toUpperCase();
    const moreText = String(options.moreModelsLabel || '+ MORE').toUpperCase();

    ctx.font = font(size * 0.8, 650, MONO_FONT);
    const prefixWidth = trackedWidth(ctx, prefix, size * 0.08);
    const startX = layout.pad + prefixWidth + Math.round(size * 0.95);
    const available = layout.width - layout.pad - startX;

    ctx.font = font(size, 600, MONO_FONT);
    const widths = models.map((model) => (
      padX * 2 + iconSize + textGap + ctx.measureText(String(model.name).toUpperCase()).width
    ));
    const moreWidth = padX * 2 + ctx.measureText(moreText).width;
    const shown = trimPillCount({ widths, gap, moreWidth, available });
    if (shown === 0) return;
    const showMore = shown < models.length;

    ctx.font = font(size * 0.8, 650, MONO_FONT);
    ctx.fillStyle = palette.accent;
    drawTracked(ctx, prefix, layout.pad, footer.modelsY, size * 0.08);

    const top = footer.modelsY - pillHeight * 0.66;
    let x = startX;
    const drawPill = (width, iconId, name, muted) => {
      roundedRect(ctx, x, top, width, pillHeight, pillHeight / 2);
      ctx.fillStyle = muted ? (palette.dark ? 'rgba(255, 255, 255, 0.025)' : 'rgba(15, 23, 42, 0.025)') : palette.surface;
      ctx.fill();
      ctx.strokeStyle = palette.border;
      ctx.lineWidth = 1;
      ctx.stroke();
      const iconX = x + padX;
      const iconY = top + (pillHeight - iconSize) / 2;
      if (iconId) maskIcon(ctx, options.icons ? options.icons[iconId] : null, iconX, iconY, iconSize, muted ? palette.faint : palette.accent, name);
      ctx.font = font(size, 600, MONO_FONT);
      ctx.fillStyle = muted ? palette.faint : palette.text;
      ctx.fillText(String(name).toUpperCase(), iconX + (iconId ? iconSize + textGap : 0), footer.modelsY);
      x += width + gap;
    };

    models.slice(0, shown).forEach((model, index) => {
      drawPill(widths[index], model.iconId || model.id, model.name, false);
    });
    if (showMore) drawPill(moreWidth, '', moreText, true);
  }

  function paintFooter(ctx, layout, palette, type, options) {
    const footer = layout.footer;
    const left = layout.pad;
    const right = layout.width - layout.pad;
    ctx.strokeStyle = palette.divider;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(left, footer.dividerY);
    ctx.lineTo(right, footer.dividerY);
    ctx.stroke();

    paintModelRail(ctx, layout, palette, type, options);

    ctx.textAlign = 'left';
    ctx.fillStyle = palette.text;
    ctx.font = font(type.footer * 0.92, 650, MONO_FONT);
    drawTracked(ctx, String(options.appName || '').toUpperCase(), left, footer.brandY, type.footer * 0.16);

    ctx.font = font(type.footer * 0.86, 500, MONO_FONT);
    ctx.fillStyle = palette.faint;
    if (layout.id !== 'story' && options.allTimeInline) {
      ctx.textAlign = 'center';
      ctx.fillText(String(options.allTimeInline), layout.width / 2, footer.brandY);
    }

    ctx.textAlign = 'right';
    ctx.fillStyle = palette.muted;
    ctx.font = font(type.footer * 0.92, 550, MONO_FONT);
    ctx.fillText(String(options.repo || ''), right, footer.brandY);
    ctx.textAlign = 'left';
  }

  function drawShareCard(canvas, summary, options = {}) {
    if (!canvas || typeof canvas.getContext !== 'function') return false;
    const layout = cardLayout(options.format);
    const type = typeScale(layout.id);
    const palette = makePalette(options.mode, options.accent);
    canvas.width = layout.width;
    canvas.height = layout.height;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, layout.width, layout.height);
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';

    paintBackground(ctx, layout, palette);
    paintHeader(ctx, layout, palette, type, options, summary);
    paintHero(ctx, layout, palette, type, options, summary);
    paintSparkline(ctx, layout, palette, type, options, summary);
    paintToolRows(ctx, layout, palette, type, options, summary);
    paintRibbon(ctx, layout, palette, type, options, summary);
    paintPanel(ctx, layout, palette, type, options, summary);
    paintFooter(ctx, layout, palette, type, options);
    return true;
  }

  return {
    FORMATS,
    DISPLAY_FONT,
    MONO_FONT,
    cardLayout,
    colorLuminance,
    contrastRatio,
    drawShareCard,
    ensureContrast,
    fitFontSize,
    hexToRgb,
    initialsFor,
    makePalette,
    mixColors,
    normalizeFormat,
    seriesColor,
    trimPillCount,
    typeScale,
    withAlpha
  };
});
