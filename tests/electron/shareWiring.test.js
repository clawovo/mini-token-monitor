'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const { MESSAGES } = require('../../src/electron/renderer/i18n');

const root = path.join(__dirname, '..', '..');
const renderer = path.join(root, 'src', 'electron', 'renderer');

function read(file) {
  return fs.readFileSync(file, 'utf8');
}

const html = read(path.join(renderer, 'index.html'));
const css = read(path.join(renderer, 'styles.css'));
const app = read(path.join(renderer, 'app.js'));
const studio = read(path.join(renderer, 'shareStudio.js'));
const card = read(path.join(renderer, 'shareCard.js'));
const preload = read(path.join(root, 'src', 'electron', 'preload.js'));
const main = read(path.join(root, 'src', 'electron', 'main.js'));

test('the trigger lives on the TOTAL row and opens the share sheet', () => {
  assert.match(html, /<div class="label-row"><span>TOTAL TOKENS<\/span><button id="shareButton"/);
  assert.match(app, /shareButton: document\.getElementById\('shareButton'\)/);
  assert.match(app, /els\.shareButton\?\.addEventListener\('click', \(\) => shareStudio\?\.open\(\)\)/);
  assert.match(app, /const shareStudio = window\.TokenMonitorShareStudio\?\.createShareStudio\(\{/);
});

test('the sheet is a modal dialog that restores focus and closes on Escape', () => {
  assert.match(html, /id="shareOverlay" class="share-overlay" aria-hidden="true" inert/);
  assert.match(html, /id="shareSheet" class="share-sheet" role="dialog" aria-modal="true"/);
  assert.match(html, /id="sharePreview"/);
  assert.match(studio, /event\.key === 'Escape'[\s\S]*?close\(\)/);
  assert.match(studio, /state\.returnFocus = documentRoot\?\.activeElement/);
  assert.match(studio, /state\.returnFocus\.focus\(\)/);
  assert.match(studio, /trapFocus\(event\)/);
});

test('the card reads the period actually on screen and re-renders on live pushes', () => {
  assert.match(app, /state\.stats\?\.periods\?\.\[state\.period\] \|\| \{ totalTokens: 0, costUsd: 0 \}/);
  assert.match(app, /toolRows: state\.stats \? homeToolSourceRows\(period\) : \[\]/);
  assert.match(app, /function shareLimitRows\(\)/);
  assert.match(app, /const labels = new Map\(LIMIT_PROVIDERS\.map\(\(provider\) => \[provider\.id, provider\.label\]\)\)/);
  assert.match(app, /limitRows: state\.stats \? shareLimitRows\(\) : \[\]/);
  // The card leaves the device: account-titled rows collapse to provider names.
  assert.match(app, /rows\.push\(\{ \.\.\.row, name: labels\.get\(id\) \|\| row\.name \}\)/);
  assert.match(app, /state\.stats\?\.historyPreview\?\.daily/);
  assert.match(app, /homeOverviewApi\.patchDailyToday\(/);
  assert.match(app, /showLimitUsed: state\.settings\?\.showLimitUsed === true/);
  assert.match(app, /shareStudio\?\.refreshIfOpen\?\.\(\)/);
});

test('share options cover all three formats and both card themes', () => {
  assert.match(studio, /data-format/);
  assert.match(studio, /data-mode/);
  assert.match(card, /id: 'post', width: 1200, height: 630/);
  assert.match(card, /id: 'square', width: 1080, height: 1080/);
  assert.match(card, /id: 'story', width: 1080, height: 1920/);
  assert.match(card, /mode !== 'light'/);
});

test('the card sells its model coverage, not just a number', () => {
  assert.match(studio, /modelPills: state\.modelPills/);
  assert.match(studio, /modelsTrackedLabel: translate\('share\.card\.modelsTracked'\)/);
  assert.match(studio, /moreModelsLabel: translate\('share\.card\.moreModels'\)/);
  assert.match(studio, /tools: state\.counts\.tools \|\| 30/);
  assert.match(studio, /providers: state\.counts\.providers \|\| 24/);
  assert.match(card, /function paintModelRail\(/);
  assert.match(card, /trimPillCount\(\{ widths, gap, moreWidth, available \}\)/);
  // The app icon and title mark are an M; the share logo must not be the old sigma.
  assert.match(card, /function paintBrandMark\(/);
  assert.doesNotMatch(card, /paintSigma/);
  assert.match(card, /paintModelRail\(ctx, layout, palette, type, options\)/);
  assert.match(app, /const SHARE_MODEL_SPOTLIGHT = \[/);
  assert.match(app, /name: 'Gemini', iconId: 'gemini'/);
  assert.match(app, /name: 'DeepSeek', iconId: 'deepseek'/);
  assert.match(app, /counts: \{ tools: KNOWN_CLIENTS\.length, providers: LIMIT_PROVIDERS\.length \}/);
  assert.doesNotMatch(studio, /share\.card\.feature\./);
  for (const locale of Object.keys(MESSAGES)) {
    assert.ok(MESSAGES[locale]['share.card.modelsTracked'], locale + ' models label');
    assert.ok(MESSAGES[locale]['share.card.moreModels'], locale + ' more label');
    assert.match(MESSAGES[locale]['share.card.appTagline'], /\{tools\}/, locale + ' header states the tool count');
    assert.match(MESSAGES[locale]['share.card.appTagline'], /\{providers\}/, locale + ' header states the provider count');
    assert.match(MESSAGES[locale]['share.caption'], /local|本機|本机|本地|로컬|ローカル/, locale + ' caption states the value proposition');
  }
});

test('the renderer hand-off is image bytes only, never a path', () => {
  assert.match(preload, /share: \{\s*copyImage: \(dataUrl\) => ipcRenderer\.invoke\('share:copyImage', dataUrl\)/);
  assert.match(preload, /saveImage: \(payload\) => ipcRenderer\.invoke\('share:saveImage', payload\)/);
  assert.match(main, /ipcMain\.handle\('share:copyImage'/);
  assert.match(main, /ipcMain\.handle\('share:saveImage'/);
  assert.match(main, /ipcMain\.handle\('share:reveal'/);
  assert.match(main, /const value = String\(dataUrl \|\| ''\);\n {2}if \(!value\.startsWith\(SHARE_IMAGE_PREFIX\)\) return null;/);
  assert.match(main, /const encoded = value\.slice\(SHARE_IMAGE_PREFIX\.length\);/);
  assert.match(main, /encoded\.length > SHARE_IMAGE_MAX_BYTES/);
  assert.match(main, /clipboard\.writeImage\(image\)/);
  assert.match(main, /dialog\.showSaveDialog\(/);
  assert.match(main, /fs\.promises\.writeFile\(target, image\.toPNG\(\)\)/);
});

test('opening X is scoped to the post intent on the external-URL allowlist', () => {
  assert.match(studio, /https:\/\/x\.com\/intent\/post\?text=/);
  assert.match(main, /parsed\.hostname === 'x\.com' \|\| parsed\.hostname === 'twitter\.com'/);
  assert.match(main, /parsed\.pathname === '\/intent\/post' \|\| parsed\.pathname === '\/intent\/tweet'/);
  assert.doesNotMatch(studio, /fetch\(/);
});

test('the share sheet has styles for the trigger, scrim, sheet and chips', () => {
  assert.match(css, /\.share-trigger \{/);
  assert.match(css, /\.share-overlay \{/);
  assert.match(css, /\.share-overlay\.open \{/);
  assert.match(css, /\.share-sheet \{/);
  assert.match(css, /\.share-chip\.is-active \{/);
  assert.match(css, /\.share-primary \{/);
  assert.match(css, /\.share-overlay, \.share-sheet, \.share-trigger, \.share-chip \{ transition: none; \}/);
});

test('every bundled locale carries the whole share surface', () => {
  const keys = Object.keys(MESSAGES.en).filter((key) => key.startsWith('share.'));
  assert.ok(keys.length >= 40, 'share keys exist');
  for (const locale of Object.keys(MESSAGES)) {
    const missing = keys.filter((key) => MESSAGES[locale][key] === undefined);
    assert.deepEqual(missing, [], locale + ' is missing share keys');
  }
  for (const locale of Object.keys(MESSAGES)) {
    assert.match(MESSAGES[locale]['share.caption'], /\{repo\}/, locale + ' caption keeps the link placeholder');
    assert.match(MESSAGES[locale]['share.status.saved'], /\{file\}/, locale + ' save status keeps the file placeholder');
  }
});

test('the renderer loads the share modules before app.js', () => {
  const summaryAt = html.indexOf('<script src="shareSummary.js"></script>');
  const cardAt = html.indexOf('<script src="shareCard.js"></script>');
  const studioAt = html.indexOf('<script src="shareStudio.js"></script>');
  const appAt = html.indexOf('<script src="app.js"></script>');
  assert.ok(summaryAt > 0 && cardAt > summaryAt && studioAt > cardAt && appAt > studioAt);
});
