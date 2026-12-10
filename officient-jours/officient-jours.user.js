// ==UserScript==
// @name         Officient
// @namespace    http://tampermonkey.net/
// @version      2026.12.1
// @description  Affiche les congés Officient en jours : budget, page équipe, et solde après la demande en cours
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

  // Aucun nœud n'est ajouté dans l'arbre géré par Vue : le script pose des attributs
  // data-otm-* et ce CSS les affiche. Vue ignore ces attributs et garde son texte,
  // donc rien ne disparaît ni ne se fige quand la page se redessine.
  const CSS = `
    [data-otm-days]::before { content: attr(data-otm-days) " | "; font-weight: 600; }
    [data-otm-summary]::after {
      content: attr(data-otm-summary); display: block; white-space: pre-line;
      margin-top: 8px; font-size: 13px; line-height: 1.5; color: #4a5568;
    }
    [data-otm-summary][data-otm-negative]::after { color: #d63031; font-weight: 600; }
  `;

  // « 3h48min Restant(s) », « 0h Restant(s) », « 45min Restant(s) », « -2h30min Restant(s) »
  const DURATION = /^(-)?\s*(?:(\d+)\s*h)?\s*(?:(\d+)\s*min)?\s*restant\(s\)$/i;
  const num = new Intl.NumberFormat('fr-BE', { maximumFractionDigits: 2 });

  const parseMinutes = (text) => {
    const m = DURATION.exec(text.trim());
    if (!m || (m[2] === undefined && m[3] === undefined)) return null;
    const minutes = (+(m[2] || 0)) * 60 + (+(m[3] || 0));
    return m[1] ? -minutes : minutes;
  };
  const days = (minutes) => num.format(minutes / MINUTES_PER_DAY) + ' jour(s)';
  const hours = (minutes) => {
    const a = Math.abs(minutes);
    const h = Math.floor(a / 60), m = a % 60;
    return (minutes < 0 ? '-' : '') + h + 'h' + (m ? String(m).padStart(2, '0') : '');
  };
  const setAttr = (el, name, value) => {
    if (value === null) { if (el.hasAttribute(name)) el.removeAttribute(name); }
    else if (el.getAttribute(name) !== value) el.setAttribute(name, value);
  };

  // Durée de la demande en cours : l'application envoie à chaque changement du formulaire
  // listBudgetUsage?requested_days_json=[{dateStr, duration_minutes}, …]. On lit l'URL de
  // la dernière requête dans les mesures de performance du navigateur, sans toucher au réseau.
  let requestedMinutes = 0;
  const readRequest = (url) => {
    try {
      const list = JSON.parse(new URL(url).searchParams.get('requested_days_json') || '[]');
      requestedMinutes = list.reduce((sum, d) => sum + (+d.duration_minutes || 0), 0);
    } catch (e) { /* URL inattendue : on garde la dernière valeur connue */ }
  };

  const ensureStyle = () => {
    if (document.getElementById('otm-style')) return;
    const style = document.createElement('style');
    style.id = 'otm-style';
    style.textContent = CSS;
    document.head.append(style);
  };

  // Soldes « XhYmin Restant(s) » : calendrier, formulaire de demande, page d'un membre de l'équipe.
  const labelBalances = () => {
    for (const el of document.querySelectorAll('#app span, [data-otm-days]')) {
      if (el.children.length) continue;
      const minutes = parseMinutes(el.textContent);
      setAttr(el, 'data-otm-days', minutes === null ? null : days(minutes));
    }
  };

  // Formulaire de demande (/daysoff/confirm) : sous « Quand ? », la demande et le solde après.
  const summarizeRequest = () => {
    const select = [...document.querySelectorAll('#app select')]
      .find((s) => s.querySelector('option[value="allDay"]'));
    const field = select?.closest('.field') || select?.parentElement;
    for (const el of document.querySelectorAll('[data-otm-summary]')) {
      if (el !== field) { el.removeAttribute('data-otm-summary'); el.removeAttribute('data-otm-negative'); }
    }
    if (!field) return;
    if (!select.value || requestedMinutes <= 0) {
      setAttr(field, 'data-otm-summary', null);
      setAttr(field, 'data-otm-negative', null);
      return;
    }
    let text = 'Demande : ' + days(requestedMinutes) + ' (' + hours(requestedMinutes) + ')';
    let negative = false;
    const typeRow = document.querySelector('.select-dayoff-type .target');
    const balanceEl = typeRow && [...typeRow.querySelectorAll('span')]
      .find((s) => !s.children.length && parseMinutes(s.textContent) !== null);
    if (balanceEl) {
      const after = parseMinutes(balanceEl.textContent) - requestedMinutes;
      negative = after < 0;
      text += '\nAprès la demande : ' + days(after) + ' (' + hours(after) + ')';
    }
    setAttr(field, 'data-otm-summary', text);
    setAttr(field, 'data-otm-negative', negative ? '' : null);
  };

  const update = () => {
    ensureStyle();
    labelBalances();
    summarizeRequest();
  };

  let scheduled = false;
  const schedule = () => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => { scheduled = false; update(); });
  };

  // Le script n'écrit que des attributs, que cet observateur ne surveille pas : pas de boucle.
  new MutationObserver(schedule)
    .observe(document.body, { childList: true, subtree: true, characterData: true });

  // L'observateur reçoit chaque requête même quand le tampon de mesures du navigateur est plein.
  new PerformanceObserver((list) => {
    const hits = list.getEntries().filter((e) => e.name.includes('/listBudgetUsage'));
    if (hits.length) { readRequest(hits[hits.length - 1].name); schedule(); }
  }).observe({ type: 'resource', buffered: true });

  update();
})();
