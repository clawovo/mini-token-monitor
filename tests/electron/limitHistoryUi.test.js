'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const rootDir = path.join(__dirname, '..', '..');
const read = (file) => fs.readFileSync(path.join(rootDir, file), 'utf8');

const api = require('../../src/electron/renderer/limitHistoryUi');

// noteNode builds DOM, so every drawing assertion runs against a tiny stub
// that records children, attributes and innerHTML — enough for what the note
// actually does, and shared by both series checks in this file.
function withDocumentStub(run) {
  const savedDocument = global.document;
  global.document = {
    createElement(tag) {
      const el = {
        tag,
        children: [],
        attributes: {},
        className: '',
        textContent: '',
        _html: '',
        append(...nodes) { el.children.push(...nodes); },
        setAttribute(key, value) { el.attributes[key] = value; }
      };
      Object.defineProperty(el, 'innerHTML', {
        set(value) { el._html = value; },
        get() { return el._html; }
      });
      return el;
    }
  };
  try {
    return run();
  } finally {
    global.document = savedDocument;
  }
}

const translate = (key) => key;

const claudeHistory = {
  retentionDays: 14,
  providers: {
    claude: {
      'a@x.com': { label: 'a', samples: [
        { t: 0, remainingPercent: 80 }, { t: 3.6e6, remainingPercent: 70 },
        { t: 7.2e6, remainingPercent: 60 }, { t: 10.8e6, remainingPercent: 50 }
      ] },
      'b@x.com': { label: 'b', samples: [
        { t: 0, remainingPercent: 40 }, { t: 3.6e6, remainingPercent: 30 },
        { t: 7.2e6, remainingPercent: 20 }, { t: 10.8e6, remainingPercent: 10 }
      ] }
    },
    codex: { default: { label: 'd', samples: [{ t: 0, remainingPercent: 50 }] } }
  }
};

test('the history note draws the sparkline and eta for a real series', () => {
  withDocumentStub(() => {
    const provider = { provider: 'claude', email: 'a@x.com' };
    const note = api.noteNode({ history: claudeHistory, providerId: 'claude', provider, nowMs: 10.8e6, translate });
    assert.ok(note);
    const line = note.children[0];
    const right = line.children[1];
    assert.match(right.children[0]._html, /<svg [\s\S]*points="/);
    assert.match(right.children[0]._html, /<polyline /);
    assert.match(right.children[1].textContent, /limits\.history\.eta/);
    // Email identities win over the newest-series fallback.
    const bNote = api.noteNode({
      history: claudeHistory,
      providerId: 'claude',
      provider: { provider: 'claude', email: 'b@x.com' },
      nowMs: 10.8e6,
      translate
    });
    assert.ok(bNote);
  });
});

test('the note is skipped without a usable series', () => {
  withDocumentStub(() => {
    const provider = { provider: 'claude', email: 'a@x.com' };
    // No such provider, a single-point series, and no history at all.
    assert.equal(api.noteNode({ history: claudeHistory, providerId: 'missing', provider, nowMs: 0, translate }), null);
    assert.equal(api.noteNode({ history: claudeHistory, providerId: 'codex', provider: { provider: 'codex' }, nowMs: 0, translate }), null);
    assert.equal(api.noteNode({ history: null, providerId: 'claude', provider, nowMs: 0, translate }), null);
  });
});

test('the widget loads the history modules before app.js and consumes them', () => {
  const html = read('src/electron/renderer/index.html');
  const appIndex = html.indexOf('src="app.js"');
  assert.ok(appIndex > 0, 'app.js script tag missing');
  for (const file of ['../../shared/limitsHistoryEstimate.js', 'limitHistoryUi.js']) {
    const index = html.indexOf('src="' + file + '"');
    assert.ok(index > 0 && index < appIndex, file + ' must load before app.js');
  }
  const app = read('src/electron/renderer/app.js');
  assert.match(app, /const limitHistoryUi = window\.TokenMonitorLimitHistoryUi;/);
  assert.match(app, /limitHistoryUi\.noteNode\(\{/);
  assert.match(app, /limitHistoryUi\.fetchHistory\(\)/);
  assert.match(app, /limitsHistory: null/);
});

test('the main process samples every limits update through the runtime', () => {
  const runtime = read('src/shared/deviceRuntime.js');
  assert.match(runtime, /onLimitsSample\?\.\(summary\)/);
  const main = read('src/electron/main.js');
  assert.match(main, /require\('\.\/limitsHistory'\)/);
  assert.match(main, /limits:history/);
  const preload = read('src/electron/preload.js');
  assert.match(preload, /getLimitsHistory: \(\) => ipcRenderer\.invoke\('limits:history'\)/);
});
