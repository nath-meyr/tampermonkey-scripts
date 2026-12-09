// ==UserScript==
// @name         Officient
// @namespace    http://tampermonkey.net/
// @version      1.0
// @description  Affiche le budget de congés Officient en jours, à côté des heures
// @author       Nathan
// @match        https://selfservice.officient.io/*
// @icon         https://www.google.com/s2/favicons?sz=64&domain=officient.io
// @grant        none
// @homepageURL  https://github.com/nath-meyr/tampermonkey-scripts/tree/main/officient-jours
// @run-at       document-idle
// @updateURL    https://raw.githubusercontent.com/nath-meyr/tampermonkey-scripts/main/officient-jours/officient-jours.user.js
// @downloadURL  https://raw.githubusercontent.com/nath-meyr/tampermonkey-scripts/main/officient-jours/officient-jours.user.js
// ==/UserScript==

// @name et @namespace restent ceux de l'ancienne version (0.3) : Tampermonkey
// remplace ainsi l'ancien script au lieu d'en installer un second.

(function () {
  'use strict';

  // Une journée de travail : 38 h / 5 = 7 h 36 = 456 minutes.
  const MINUTES_PER_DAY = 456;
  const BADGE_CLASS = 'otm-days';

  // « 3h48min Restant(s) », « 0h Restant(s) », « 45min Restant(s) », « -2h30min Restant(s) »
  const DURATION = /^(-)?\s*(?:(\d+)\s*h)?\s*(?:(\d+)\s*min)?\s*restant\(s\)$/i;
  const fmt = new Intl.NumberFormat('fr-BE', { maximumFractionDigits: 2 });

  const toDays = (text) => {
    const m = DURATION.exec(text.trim());
    if (!m || (m[2] === undefined && m[3] === undefined)) return null;
    const minutes = (+(m[2] || 0)) * 60 + (+(m[3] || 0));
    return (m[1] ? -minutes : minutes) / MINUTES_PER_DAY;
  };

  const badgeFor = (span) => {
    const prev = span.previousElementSibling;
    if (prev?.classList.contains(BADGE_CLASS)) return prev;
    const badge = document.createElement('span');
    badge.className = BADGE_CLASS;
    badge.style.fontWeight = '600';
    span.before(badge);
    return badge;
  };

  const update = () => {
    // Durées du budget : total (.budget-section-time) et détail par type (.text-grey-60).
    const spans = document.querySelectorAll(
      '.budget-section .budget-section-time span:not(.' + BADGE_CLASS + '), ' +
      '.budget-section .text-grey-60 span:not(.' + BADGE_CLASS + ')'
    );
    for (const span of spans) {
      if (span.children.length) continue;
      const days = toDays(span.textContent);
      const prev = span.previousElementSibling;
      if (days === null) {
        if (prev?.classList.contains(BADGE_CLASS)) prev.remove();
        continue;
      }
      const label = fmt.format(days) + ' jour(s) | ';
      const badge = badgeFor(span);
      if (badge.textContent !== label) badge.textContent = label;
    }
  };

  // Le budget est rendu par Vue à l'ouverture de la liste : on recalcule quand la page
  // change, au plus une fois par image. Nos propres écritures ne changent le texte que
  // s'il diffère, donc pas de boucle.
  let scheduled = false;
  new MutationObserver(() => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => { scheduled = false; update(); });
  }).observe(document.body, { childList: true, subtree: true, characterData: true });

  update();
})();
