/* Mini Token Monitor site — language persistence.
   Every page declares data-page and data-alt-href (the same page in the other
   language). A visitor who chose a language before gets redirected once, on
   the site root only, so deep links never bounce. */
(function () {
  'use strict';
  var page = document.documentElement.getAttribute('data-page') || '';
  var alt = document.documentElement.getAttribute('data-alt-href') || '';
  var stored = null;
  try { stored = localStorage.getItem('mtm-lang'); } catch (e) {}

  function isZh(page) { return page.indexOf('zh-') === 0; }

  // Redirect only on the site roots: / and /en/ (no trailing article paths).
  if (stored && alt && (page === 'zh-home' || page === 'en-home')) {
    var wantZh = stored === 'zh';
    if (wantZh && !isZh(page)) { location.replace(alt); return; }
    if (!wantZh && isZh(page)) { location.replace(alt); return; }
  }

  document.addEventListener('DOMContentLoaded', function () {
    document.querySelectorAll('[data-lang-switch]').forEach(function (link) {
      link.addEventListener('click', function () {
        var to = link.getAttribute('data-lang-switch');
        if (to === 'zh' || to === 'en') {
          try { localStorage.setItem('mtm-lang', to); } catch (e) {}
        }
        // Navigation itself continues through the href.
      });
    });
  });
})();