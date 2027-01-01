'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const {
  FORMATS,
  cardLayout,
  colorLuminance,
  contrastRatio,
  ensureContrast,
  fitFontSize,
  hexToRgb,
  initialsFor,
  makePalette,
  normalizeFormat,
  seriesColor,
  trimPillCount,
  typeScale
} = require('../../src/electron/renderer/shareCard');

test('the three formats keep their social aspect ratios', () => {
  assert.deepEqual(FORMATS.map((format) => [format.id, format.width, format.height]), [
    ['post', 1200, 630],
    ['square', 1080, 1080],
    ['story', 1080, 1920]
  ]);
  assert.equal(normalizeFormat('square').id, 'square');
  assert.equal(normalizeFormat('nope').id, 'post');
});

test('every layout keeps its sections inside the canvas without overlap', () => {
  for (const format of FORMATS) {
    const layout = cardLayout(format.id);
    const lastRow = layout.tools.rowTop + layout.tools.rowH * (layout.id === 'story' ? 5 : 4);
    assert.ok(layout.dividerY > layout.logo.y + layout.logo.size, format.id + ': header divider clears the logo');
    assert.ok(layout.numberY > layout.chipY, format.id + ': hero number sits below the period chip');
    assert.ok(layout.spark.y > layout.costY, format.id + ': sparkline clears the cost line');
    assert.ok(layout.tools.rowTop > layout.spark.y + layout.spark.h, format.id + ': tools clear the sparkline');
    assert.ok(lastRow < layout.panel.y || layout.id === 'post', format.id + ': tool rows end before the panel');
    if (layout.id === 'post') assert.ok(lastRow < layout.footer.dividerY, 'post: tool rows clear the footer');
    assert.ok(layout.panel.y + layout.panel.h < layout.footer.dividerY, format.id + ': panel clears the footer');
    if (layout.ribbon) {
      assert.ok(lastRow < layout.ribbon.y, 'story: tools clear the all-time ribbon');
      assert.ok(layout.ribbon.y + layout.ribbon.h < layout.panel.y, 'story: ribbon clears the limits panel');
    }
    assert.ok(layout.footer.dividerY < layout.footer.modelsY, format.id + ': model rail follows the divider');
    assert.ok(layout.footer.modelsY < layout.footer.brandY, format.id + ': brand line follows the model rail');
    assert.ok(layout.footer.brandY < layout.height - 4, format.id + ': footer stays inside the canvas');
  }
});

test('type scales grow with the format without leaving the canvas', () => {
  const post = typeScale('post');
  const square = typeScale('square');
  const story = typeScale('story');
  assert.ok(post.number < square.number && square.number < story.number);
  assert.ok(post.panelName < square.panelName && square.panelName < story.panelName);
  assert.ok(post.modelPill < square.modelPill && square.modelPill < story.modelPill);
  assert.ok(story.number < 1920);
});

test('palettes keep text and accent readable on both surfaces', () => {
  const accents = ['#b7ead4', '#2563eb', '#000000', '#ffffff', '#f8f676'];
  for (const accent of accents) {
    for (const mode of ['dark', 'light']) {
      const palette = makePalette(mode, accent);
      assert.ok(contrastRatio(palette.text, palette.bgBase) >= 7, mode + ' text on background for ' + accent);
      assert.ok(contrastRatio(palette.accent, palette.surfaceBase) >= (mode === 'dark' ? 4.1 : 3.3), mode + ' accent on surface for ' + accent);
      assert.ok(contrastRatio(palette.muted, palette.bgBase) >= 3, mode + ' muted on background for ' + accent);
    }
  }
});

test('ensureContrast lifts dark colours on dark surfaces and darkens pale ones', () => {
  const raised = ensureContrast('#000000', '#111826', 3);
  assert.ok(contrastRatio(raised, '#111826') >= 3);
  assert.ok(colorLuminance(raised) > 0.1);

  const lowered = ensureContrast('#ffffff', '#ffffff', 3);
  assert.ok(contrastRatio(lowered, '#ffffff') >= 3);
  assert.ok(colorLuminance(lowered) < 0.4);
});

test('neutral brand marks fall back to the curated series colours', () => {
  const dark = makePalette('dark', '#b7ead4');
  assert.equal(seriesColor('#000000', 1, dark), dark.series[1 % dark.series.length]);
  assert.equal(seriesColor('', 2, dark), dark.series[2 % dark.series.length]);

  const claude = seriesColor('#cc7c5e', 0, dark);
  assert.notEqual(claude, dark.series[0]);
  assert.ok(contrastRatio(claude, dark.surfaceBase) >= 2.4);
});

test('fitFontSize shrinks only as far as needed', () => {
  const measure = (text, size) => text.length * size * 0.6;
  assert.equal(fitFontSize({ text: '1.2M', maxWidth: 200, startSize: 80, minSize: 20, measure }), 80);
  const small = fitFontSize({ text: '123,456,789', maxWidth: 200, startSize: 80, minSize: 20, measure });
  assert.ok(small < 80 && small >= 20);
  assert.equal(fitFontSize({ text: 'x'.repeat(200), maxWidth: 10, startSize: 80, minSize: 20, measure }), 20);
});

test('the model pill row drops brands before it overflows', () => {
  const widths = [100, 100, 100, 100, 100];
  const gap = 10;
  const moreWidth = 60;
  assert.equal(trimPillCount({ widths, gap, moreWidth, available: 700 }), 5);
  assert.equal(trimPillCount({ widths, gap, moreWidth, available: 450 }), 3);
  assert.equal(trimPillCount({ widths, gap, moreWidth, available: 300 }), 2);
  assert.equal(trimPillCount({ widths, gap, moreWidth, available: 10 }), 1);
  assert.equal(trimPillCount({ widths: [], gap, moreWidth, available: 500 }), 0);
});

test('colour parsing and initials cover the fallbacks', () => {
  assert.deepEqual(hexToRgb('#abc'), { r: 170, g: 187, b: 204 });
  assert.equal(hexToRgb('not-a-colour'), null);
  assert.equal(initialsFor('Claude Code'), 'CC');
  assert.equal(initialsFor('OpenCode'), 'O');
  assert.equal(initialsFor(''), '?');
});
