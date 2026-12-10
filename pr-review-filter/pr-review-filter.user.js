// ==UserScript==
// @name         PR Review Filter
// @namespace    vertuoza
// @version      2026.12.1
// @description  Bulle flottante pour filtrer les fichiers d'une PR GitHub par catégories configurables et tout marquer comme vu
// @match        https://github.com/*
// @grant        none
// @homepageURL  https://github.com/nath-meyr/tampermonkey-scripts/tree/main/pr-review-filter
// @run-at       document-idle
// @updateURL    https://raw.githubusercontent.com/nath-meyr/tampermonkey-scripts/main/pr-review-filter/pr-review-filter.user.js
// @downloadURL  https://raw.githubusercontent.com/nath-meyr/tampermonkey-scripts/main/pr-review-filter/pr-review-filter.user.js
// ==/UserScript==

(function () {
  'use strict';
  const isFilesPage = () => /\/pull\/\d+\/(files|changes)/.test(location.pathname);
  const init = () => {
  // ===== PR Review Filter v4 — corps (init) =====
  window.__rf?.destroy?.();

  const KEY = 'rf-review-filter-v4';
  const PALETTE = ['#4493f8', '#3fb950', '#a371f7', '#f0883e', '#db61a2', '#d29922', '#f85149', '#8b949e'];
  // Une sous-catégorie filtre DANS sa catégorie : fichier retenu = motif catégorie ET motif sous-catégorie
  const SUB_PALETTE = ['#db61a2', '#d29922', '#f85149', '#3fb950', '#a371f7', '#4493f8', '#f0883e', '#8b949e'];
  const CODE_SUBS = [{ name: 'UseCase', pattern: 'usecase', color: SUB_PALETTE[0] }, { name: 'Mapper', pattern: 'mapper', color: SUB_PALETTE[1] },
    { name: 'Repository', pattern: 'repository', color: SUB_PALETTE[2] }];
  const DEFAULT_CATS = [
    { name: 'Code', pattern: '!*.spec.*, !*Spec.*, !*Test.php, !*.test.*, !tests/, !*.md', color: PALETTE[0], subs: CODE_SUBS },
    { name: 'Tests', pattern: '*.spec.*, *Spec.*, *Test.php, *.test.*, tests/', color: PALETTE[1], subs: [] },
    { name: 'Docs', pattern: '*.md', color: PALETTE[2], subs: [] },
    { name: 'Config', pattern: '*.json, *.yml, *.yaml, *.xml, *.neon, .env*', color: PALETTE[3], subs: [] },
  ];
  const cloneCats = (cats) => cats.map((c) => ({ ...c, subs: (c.subs || []).map((s) => ({ ...s })) }));
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY)) || JSON.parse(localStorage.getItem('rf-review-filter-v3')) || {}; } catch {}
  // migration ≤ 4.1 (aucune catégorie n'a encore de "subs") : on ajoute les sous-catégories par défaut à "Code"
  const preSubs = Array.isArray(saved.cats) && saved.cats.every((c) => !('subs' in c));
  const norm = (cats) => cats.map((c, i) => ({ ...c, color: c.color || PALETTE[i % PALETTE.length],
    subs: (Array.isArray(c.subs) ? c.subs : preSubs && c.name === 'Code' ? CODE_SUBS.map((s) => ({ ...s })) : [])
      .map((s, j) => ({ ...s, color: s.color || SUB_PALETTE[j % SUB_PALETTE.length] })) }));
  // catégories communes à tous les repos, et jeux propres à certains repos ("owner/repo" -> catégories)
  const REPO = location.pathname.split('/').slice(1, 3).join('/');
  const globalCats = norm(Array.isArray(saved.cats) ? saved.cats : cloneCats(DEFAULT_CATS));
  const repoCats = {};
  Object.entries(saved.repoCats || {}).forEach(([k, v]) => { if (Array.isArray(v)) repoCats[k] = norm(v); });
  const st = {
    global: globalCats, repoCats,
    cats: repoCats[REPO] || globalCats,  // jeu utilisé sur ce repo
    active: saved.active ?? null,        // null = Tous les fichiers
    sub: saved.sub ?? null,              // null = toute la catégorie active
    highlight: saved.highlight ?? true,  // surligner chaque fichier avec la couleur de sa catégorie
    anchor: saved.anchor ?? 'br',        // tl tc tr ml mr bl bc br : position de la bulle sur les bords
    open: false, modal: false, busy: false,
  };
  const ownCats = () => !!st.repoCats[REPO];
  const save = () => {
    if (ownCats()) st.repoCats[REPO] = st.cats; else st.global = st.cats;  // st.cats peut avoir été remplacé (nettoyage, réinitialisation)
    try { localStorage.setItem(KEY, JSON.stringify({ cats: st.global, repoCats: st.repoCats, active: st.active, sub: st.sub, highlight: st.highlight, anchor: st.anchor })); } catch {}
  };
  // passer ce repo sur ses propres catégories (copie des communes) ou revenir aux catégories communes
  const setOwnCats = (on) => {
    if (on === ownCats()) return;
    if (on) { st.repoCats[REPO] = cloneCats(st.cats); st.cats = st.repoCats[REPO]; }
    else { delete st.repoCats[REPO]; st.cats = st.global; }
    save();
  };

  // ----- motifs : "a, b, !c" ; * joker ; /regex/ ; sans * ni / => "contient"
  const toTest = (raw) => {
    const p = raw.trim(); if (!p) return null;
    const rx = p.match(/^\/(.+)\/([a-z]*)$/);
    if (rx) { try { const r = new RegExp(rx[1], rx[2]); return (path) => r.test(path); } catch { return null; } }
    if (p.includes('*') || p.includes('?')) {
      const r = new RegExp('^' + p.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$');
      return p.includes('/') ? (path) => r.test(path) : (path) => r.test(path.split('/').pop());
    }
    const low = p.toLowerCase();
    return (path) => path.toLowerCase().includes(low);
  };
  const compile = (pattern) => {
    const parts = (pattern || '').split(',').map((s) => s.trim()).filter(Boolean);
    const inc = parts.filter((s) => !s.startsWith('!')).map(toTest).filter(Boolean);
    const exc = parts.filter((s) => s.startsWith('!')).map((s) => toTest(s.slice(1))).filter(Boolean);
    if (!inc.length && !exc.length) return () => false;
    return (path) => (!inc.length || inc.some((t) => t(path))) && !exc.some((t) => t(path));
  };
  const activeCat = () => st.cats.find((c) => c.name === st.active) || null;
  const activeSub = (cat) => (cat && st.sub != null ? cat.subs.find((s) => s.name === st.sub) || null : null);
  // filtre réellement appliqué sur cette PR : si le filtre choisi ne garde aucun fichier, on l'élargit (sans changer le choix enregistré)
  let eff = { cat: null, sub: null, note: '' };
  const both = (cat, sub) => { const a = compile(cat.pattern); if (!sub) return a; const b = compile(sub.pattern); return (p) => a(p) && b(p); };

  // ----- lecture de la page
  const clean = (s) => (s || '').replace(/[‎‏]/g, '').trim();
  // Grosses PR : GitHub virtualise le diff, seuls les fichiers proches de l'écran sont dans le DOM.
  // La liste complète vient de l'arbre des fichiers et du JSON embarqué par GitHub (diffSummaries).
  const prBase = () => location.pathname.match(/^\/[^/]+\/[^/]+\/pull\/\d+/)?.[0] || '';
  const summaries = (() => {
    try {
      const r = JSON.parse(document.querySelector('script[data-target="react-app.embeddedData"]')?.textContent || 'null')?.payload?.pullRequestsChangesRoute;
      const url = r?.pullRequestUrl ? new URL(r.pullRequestUrl, location.origin).pathname : '';
      return url === prBase() && Array.isArray(r.diffSummaries) ? r.diffSummaries : [];  // JSON d'une autre PR après navigation : ignoré
    } catch { return []; }
  })();
  const viewedMap = new Map(summaries.map((x) => [x.path, !!x.markedAsViewed]));  // dernier état connu, mis à jour par le DOM
  const treeLeaves = () => [...document.querySelectorAll('[role="treeitem"]')].filter((t) => !t.hasAttribute('aria-expanded') && t.id);
  const files = () => {
    const rendered = diffs();
    rendered.forEach((d) => { if (d.viewBtn) viewedMap.set(d.path, d.viewed); });
    const byPath = new Map(rendered.map((d) => [d.path, d]));
    const paths = new Set([...treeLeaves().map((t) => t.id), ...summaries.map((x) => x.path), ...byPath.keys()]);
    return [...paths].map((path) => ({ path, el: byPath.get(path)?.el, viewBtn: byPath.get(path)?.viewBtn, viewed: viewedMap.get(path) ?? false }));
  };
  // empreinte SHA-256 du chemin = attribut data-path-digest des lignes virtualisées
  const digests = new Map();
  const digest = async (p) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(p)))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const diffs = () => [...document.querySelectorAll('div[id^="diff-"]')]
    .filter((e) => /^diff-[0-9a-f]{64}$/.test(e.id))
    .map((e) => ({
      el: e.closest('[class*="diffEntry"]') || e,
      path: clean(e.querySelector('h3')?.textContent),
      viewBtn: e.querySelector('button[data-telemetry-action="pull_requests.diff.toggle_viewed"]'),
    }))
    .filter((d) => d.path)
    .map((d) => ({ ...d, viewed: d.viewBtn?.getAttribute('aria-pressed') === 'true' }));

  // ----- helpers UI (sans innerHTML)
  const h = (tag, props = {}, kids = []) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === 'style') Object.assign(e.style, v);
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k in e) e[k] = v; else e.setAttribute(k, v);
    }
    [].concat(kids).forEach((c) => c != null && e.append(c));
    return e;
  };
  const svg = (d, size = 16) => {
    const ns = 'http://www.w3.org/2000/svg';
    const s = document.createElementNS(ns, 'svg');
    s.setAttribute('viewBox', '0 0 16 16'); s.setAttribute('width', size); s.setAttribute('height', size); s.setAttribute('fill', 'currentColor');
    const p = document.createElementNS(ns, 'path'); p.setAttribute('d', d); s.append(p); return s;
  };
  const I = {
    filter: 'M.75 3h14.5a.75.75 0 0 1 0 1.5H.75a.75.75 0 0 1 0-1.5ZM3 7.25A.75.75 0 0 1 3.75 6.5h8.5a.75.75 0 0 1 0 1.5h-8.5A.75.75 0 0 1 3 7.25Zm3 4.25a.75.75 0 0 1 .75-.75h2.5a.75.75 0 0 1 0 1.5h-2.5a.75.75 0 0 1-.75-.75Z',
    gear: 'M8 0a8.2 8.2 0 0 1 .7.03c.37.04.65.34.7.71l.2 1.5c.36.12.7.27 1.03.46l1.2-.92a.8.8 0 0 1 1.03.07c.33.32.63.66.9 1.03.22.3.2.7-.03 1l-.92 1.2c.19.33.34.67.46 1.03l1.5.2c.37.05.67.33.71.7a8.2 8.2 0 0 1 0 1.4.8.8 0 0 1-.71.7l-1.5.2c-.12.36-.27.7-.46 1.03l.92 1.2c.23.3.25.7.03 1a8 8 0 0 1-.9 1.03.8.8 0 0 1-1.03.07l-1.2-.92c-.33.19-.67.34-1.03.46l-.2 1.5a.8.8 0 0 1-.7.71 8.2 8.2 0 0 1-1.4 0 .8.8 0 0 1-.7-.71l-.2-1.5a5.4 5.4 0 0 1-1.03-.46l-1.2.92a.8.8 0 0 1-1.03-.07 8 8 0 0 1-.9-1.03.8.8 0 0 1 .03-1l.92-1.2a5.4 5.4 0 0 1-.46-1.03l-1.5-.2a.8.8 0 0 1-.71-.7 8.2 8.2 0 0 1 0-1.4c.04-.37.34-.65.71-.7l1.5-.2c.12-.36.27-.7.46-1.03l-.92-1.2a.8.8 0 0 1-.03-1c.27-.37.57-.71.9-1.03a.8.8 0 0 1 1.03-.07l1.2.92c.33-.19.67-.34 1.03-.46l.2-1.5A.8.8 0 0 1 7.3.03 8.2 8.2 0 0 1 8 0Zm0 5.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Z',
    check: 'M13.78 4.22a.75.75 0 0 1 0 1.06l-7.25 7.25a.75.75 0 0 1-1.06 0L2.22 9.28a.75.75 0 0 1 1.06-1.06L6 10.94l6.72-6.72a.75.75 0 0 1 1.06 0Z',
    trash: 'M11 1.75V3h2.25a.75.75 0 0 1 0 1.5H2.75a.75.75 0 0 1 0-1.5H5V1.75C5 .78 5.78 0 6.75 0h2.5C10.22 0 11 .78 11 1.75ZM6.5 1.75V3h3V1.75a.25.25 0 0 0-.25-.25h-2.5a.25.25 0 0 0-.25.25ZM4.5 6l.5 8h6l.5-8h1.5l-.55 8.6A1.5 1.5 0 0 1 10.95 16h-5.9a1.5 1.5 0 0 1-1.5-1.4L3 6h1.5Z',
    plus: 'M7.75 2a.75.75 0 0 1 .75.75V7h4.25a.75.75 0 0 1 0 1.5H8.5v4.25a.75.75 0 0 1-1.5 0V8.5H2.75a.75.75 0 0 1 0-1.5H7V2.75A.75.75 0 0 1 7.75 2Z',
    x: 'M3.72 3.72a.75.75 0 0 1 1.06 0L8 6.94l3.22-3.22a.75.75 0 1 1 1.06 1.06L9.06 8l3.22 3.22a.75.75 0 1 1-1.06 1.06L8 9.06l-3.22 3.22a.75.75 0 0 1-1.06-1.06L6.94 8 3.72 4.78a.75.75 0 0 1 0-1.06Z',
  };
  const C = {
    bg: 'var(--bgColor-default, #fff)', fg: 'var(--fgColor-default, #1f2328)', muted: 'var(--fgColor-muted, #59636e)',
    border: 'var(--borderColor-default, #d1d9e0)', subtle: 'var(--bgColor-muted, #f6f8fa)',
    accent: 'var(--bgColor-accent-emphasis, #0969da)', accentFg: 'var(--fgColor-accent, #0969da)',
    accentMuted: 'var(--bgColor-accent-muted, rgba(84,174,255,.15))', success: 'var(--fgColor-success, #1a7f37)',
    hover: 'var(--bgColor-neutral-muted, rgba(129,139,152,.12))',
  };
  const MONO = 'ui-monospace, SFMono-Regular, Menlo, monospace';
  const FONT = '13px -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif';
  const iconBtn = (icon, title, onclick, extra = {}) => h('button', { type: 'button', title, onclick, style: {
    border: 'none', background: 'transparent', color: C.muted, cursor: 'pointer', padding: '5px', borderRadius: '6px', display: 'flex', ...extra } }, svg(icon));
  const inputStyle = { boxSizing: 'border-box', padding: '8px 10px', border: `1px solid ${C.border}`, borderRadius: '8px',
    background: C.bg, color: C.fg, fontSize: '13px', fontFamily: 'inherit', outline: 'none', minWidth: 0 };
  const dot = (color, size = 10) => h('span', { style: { width: `${size}px`, height: `${size}px`, borderRadius: '50%', background: color, flex: 'none', display: 'inline-block' } });
  const toggleSwitch = (on, onchange, label) => h('label', { style: { display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', fontSize: '12px', color: C.muted, userSelect: 'none' } }, [
    label,
    h('span', { onclick: (e) => { e.preventDefault(); onchange(!on); }, style: { width: '28px', height: '16px', borderRadius: '999px', position: 'relative',
      background: on ? C.accent : C.border, transition: 'background .15s' } },
      h('span', { style: { position: 'absolute', top: '2px', left: on ? '14px' : '2px', width: '12px', height: '12px', borderRadius: '50%', background: '#fff', transition: 'left .15s' } })),
  ]);

  // ----- structure : bulle + petit panneau (catégories) + modal centrée (réglages)
  const root = h('div', { id: 'rf-bubble', style: { position: 'fixed', right: '20px', bottom: '20px', zIndex: 2147483000, font: FONT, color: C.fg,
    display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '10px' } });
  const pillDot = h('span');
  const pillLabel = h('span');
  const pillBadge = h('span', { style: { display: 'none', position: 'absolute', top: '-3px', right: '-3px', width: '12px', height: '12px', borderRadius: '50%',
    background: 'var(--bgColor-attention-emphasis, #bf8700)', border: '2px solid var(--bgColor-default, #fff)' } });
  const pill = h('button', { type: 'button', title: 'Cliquer pour ouvrir · glisser pour déplacer', onclick: () => { if (dragged) { dragged = false; return; } togglePanel(); }, style: {
    touchAction: 'none',
    display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 16px', borderRadius: '999px', border: 'none',
    background: C.accent, color: '#fff', fontFamily: 'inherit', fontSize: '13px', fontWeight: 600, cursor: 'pointer',
    position: 'relative', boxShadow: '0 4px 16px rgba(0,0,0,.22)' } }, [svg(I.filter), pillDot, pillLabel, pillBadge]);
  const panelBody = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px' } });
  const panel = h('div', { style: { width: '340px', display: 'none', flexDirection: 'column', padding: '12px',
    background: C.bg, border: `1px solid ${C.border}`, borderRadius: '14px', boxShadow: '0 12px 32px rgba(0,0,0,.18)' } }, panelBody);
  root.append(panel, pill);

  // ----- ancrage : 8 positions sur les bords (grille 3x3 sans le centre), déplaçables par glisser-déposer
  const ANCHORS = { tl: [0, 0], tc: [1, 0], tr: [2, 0], ml: [0, 1], mr: [2, 1], bl: [0, 2], bc: [1, 2], br: [2, 2] };
  const GAP = '20px';
  const place = (key) => {
    const [col, row] = ANCHORS[key] || ANCHORS.br;
    Object.assign(root.style, { left: 'auto', right: 'auto', top: 'auto', bottom: 'auto', transform: '' });
    if (col === 0) root.style.left = GAP;
    else if (col === 2) root.style.right = GAP;
    else { root.style.left = '50%'; root.style.transform = 'translateX(-50%)'; }
    if (row === 0) root.style.top = GAP;
    else if (row === 2) root.style.bottom = GAP;
    else root.style.bottom = `calc(50% - ${pill.offsetHeight / 2 || 20}px)`; // pill centrée, le panneau s'ouvre vers le haut
    root.style.flexDirection = row === 0 ? 'column-reverse' : 'column'; // en haut : le panneau s'ouvre vers le bas
    root.style.alignItems = ['flex-start', 'center', 'flex-end'][col];
  };
  const nearest = (x, y) => {
    const w = innerWidth, hh = innerHeight;
    let best = 'br', bd = Infinity;
    for (const [k, [c, r]] of Object.entries(ANCHORS)) {
      const d = ((x - (c * w) / 2) / w) ** 2 + ((y - (r * hh) / 2) / hh) ** 2;
      if (d < bd) { bd = d; best = k; }
    }
    return best;
  };
  const hintDots = {};
  const hints = h('div', { id: 'rf-hints', style: { position: 'fixed', inset: 0, zIndex: 2147482999, pointerEvents: 'none', display: 'none' } },
    Object.entries(ANCHORS).map(([k, [c, r]]) => (hintDots[k] = h('div', { style: { position: 'absolute',
      left: ['28px', '50%', 'calc(100% - 28px)'][c], top: ['28px', '50%', 'calc(100% - 28px)'][r], transform: 'translate(-50%, -50%)',
      width: '28px', height: '28px', borderRadius: '50%', border: `2px dashed ${C.accent}`, background: 'rgba(9,105,218,.08)', transition: 'all .1s' } }))));
  const markHint = (key) => Object.entries(hintDots).forEach(([k, el]) => {
    const on = k === key;
    Object.assign(el.style, { background: on ? C.accent : 'rgba(9,105,218,.08)', width: on ? '36px' : '28px', height: on ? '36px' : '28px' });
  });
  let drag = null, dragged = false;
  pill.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const r = pill.getBoundingClientRect();
    drag = { x: e.clientX, y: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, moving: false };
    pill.setPointerCapture(e.pointerId);
  });
  pill.addEventListener('pointermove', (e) => {
    if (!drag) return;
    if (!drag.moving) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
      drag.moving = true; togglePanel(false); hints.style.display = 'block'; pill.style.cursor = 'grabbing';
    }
    Object.assign(root.style, { left: `${e.clientX - drag.dx}px`, top: `${e.clientY - drag.dy}px`, right: 'auto', bottom: 'auto', transform: '' });
    markHint(nearest(e.clientX, e.clientY));
  });
  const endDrag = (e) => {
    if (!drag) return;
    if (drag.moving) {
      dragged = true; st.anchor = nearest(e.clientX, e.clientY); save();
      hints.style.display = 'none'; pill.style.cursor = 'pointer';
    }
    drag = null; place(st.anchor);
  };
  pill.addEventListener('pointerup', endDrag);
  pill.addEventListener('pointercancel', endDrag);

  const modalCard = h('div', { onclick: (e) => e.stopPropagation(), style: { width: 'min(560px, calc(100vw - 32px))', maxHeight: '80vh', display: 'flex', flexDirection: 'column',
    background: C.bg, color: C.fg, border: `1px solid ${C.border}`, borderRadius: '16px', boxShadow: '0 24px 64px rgba(0,0,0,.35)', overflow: 'hidden' } });
  const overlay = h('div', { id: 'rf-modal', onclick: () => closeModal(), style: { position: 'fixed', inset: 0, zIndex: 2147483001, font: FONT,
    background: 'rgba(1,4,9,.55)', display: 'none', alignItems: 'center', justifyContent: 'center' } }, modalCard);
  const hideCss = h('style');
  document.head.append(hideCss);
  document.body.append(root, overlay, hints);
  place(st.anchor);

  const togglePanel = (force) => { st.open = force ?? !st.open; panel.style.display = st.open ? 'flex' : 'none'; };
  const openModal = () => { st.modal = true; togglePanel(false); renderModal(); overlay.style.display = 'flex'; };
  const closeModal = () => { st.cats = st.cats.filter((c) => c.name.trim()); st.cats.forEach((c) => { c.subs = c.subs.filter((s) => s.name.trim()); }); save(); st.modal = false; overlay.style.display = 'none'; apply(); };

  // ----- "tout marquer comme vu"
  // Fichiers tous affichés : clic sur leurs cases « Viewed ». Sinon : même requête que GitHub pour chacun, puis rechargement,
  // car GitHub ne met pas à jour les fichiers qu'il n'a pas encore affichés.
  const review = (path, value) => fetch(`${prBase()}/file_review`, {
    method: value ? 'POST' : 'DELETE', credentials: 'same-origin',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'GitHub-Verified-Fetch': 'true', 'X-Requested-With': 'XMLHttpRequest',
      'X-Fetch-Nonce': document.querySelector('meta[name="fetch-nonce"]')?.content || '' },
    body: JSON.stringify(value ? { path, viewed: 'viewed' } : { path, _method: 'delete' }),
  }).then((r) => r.ok);
  const markViewed = async (list, value) => {
    const todo = list.filter((d) => d.viewed !== value);
    if (!todo.length) return;
    st.busy = true; renderPanel();
    if (todo.every((d) => d.viewBtn?.isConnected)) {
      for (const d of todo) { d.viewBtn.click(); viewedMap.set(d.path, value); await new Promise((r) => setTimeout(r, 120)); }
      st.busy = false; setTimeout(apply, 300);
      return;
    }
    let done = 0, failed = 0;
    const queue = [...todo];
    const worker = async () => {
      while (queue.length) {
        const d = queue.shift();
        if (!(await review(d.path, value).catch(() => false))) failed++;
        pillLabel.textContent = `Marquage… ${++done}/${todo.length}`;
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
    if (failed) alert(`PR Review Filter : ${failed} fichier${failed > 1 ? 's' : ''} sur ${todo.length} n'ont pas pu être marqués.`);
    location.reload();
  };

  // ----- mise à jour : compare la version installée à celle du repo (Tampermonkey ne vérifie qu'une fois par jour)
  const SCRIPT_URL = 'https://raw.githubusercontent.com/nath-meyr/tampermonkey-scripts/main/pr-review-filter/pr-review-filter.user.js';
  const UPDATE_KEY = 'rf-review-filter-update';
  const installed = typeof GM_info !== 'undefined' ? GM_info.script?.version : null;
  const newer = (a, b) => {  // a > b ?
    const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
    for (let i = 0; i < Math.max(x.length, y.length); i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); }
    return false;
  };
  const upd = (() => { try { return JSON.parse(localStorage.getItem(UPDATE_KEY)) || {}; } catch { return {}; } })();  // { checked, latest }
  let updState = 'idle';  // idle | checking | uptodate | error
  const updateAvailable = () => !!(installed && upd.latest && newer(upd.latest, installed));
  const checkUpdate = async (manual) => {
    if (!installed || updState === 'checking') return;
    if (!manual && Date.now() - (upd.checked || 0) < 3600e3) return;  // au plus une fois par heure
    updState = 'checking'; renderPanel();
    try {
      const txt = await (await fetch(`${SCRIPT_URL}?t=${Date.now()}`, { cache: 'no-store' })).text();
      const v = txt.match(/@version\s+(\S+)/)?.[1];
      if (!v) throw new Error('version introuvable');
      Object.assign(upd, { checked: Date.now(), latest: v });
      try { localStorage.setItem(UPDATE_KEY, JSON.stringify(upd)); } catch {}
      updState = updateAvailable() ? 'idle' : 'uptodate';
    } catch { updState = 'error'; }
    apply();
  };

  // ----- petit panneau : uniquement les catégories
  let lastAll = [];
  const renderPanel = () => {
    const all = lastAll;
    const header = h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', padding: '0 2px 2px' } }, [
      h('div', { style: { flex: 1, minWidth: 0 } }, [
        h('strong', { textContent: 'Catégories', style: { fontSize: '14px' } }),
        h('div', { textContent: ownCats() ? `Propres à ${REPO}` : 'Communes à tous les repos', title: 'Modifiable dans ⚙️',
          style: { fontSize: '11px', color: C.muted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }),
      ]),
      toggleSwitch(st.highlight, (v) => { st.highlight = v; save(); apply(); }, 'Couleurs'),
      iconBtn(I.gear, 'Configurer les catégories', openModal),
    ]);
    // une ligne par catégorie ; sous la catégorie choisie, une ligne par sous-catégorie, chacune avec ses compteurs et son « Tout marquer vu »
    const row = (label, cat, sub = null) => {
      const isSub = !!sub;
      const on = isSub ? sub === eff.sub : cat === eff.cat && !eff.sub;  // sélection exacte
      const parent = !isSub && cat && cat === eff.cat && !!eff.sub;       // catégorie dont une sous-catégorie est choisie
      const fn = cat ? both(cat, sub) : null;
      const files = fn ? all.filter((d) => fn(d.path)) : all;
      const seen = files.filter((d) => d.viewed).length;
      const allSeen = files.length > 0 && seen === files.length;
      const empty = files.length === 0;
      const select = () => {
        if (empty) return;
        if (isSub) { st.active = cat.name; st.sub = on ? null : sub.name; }  // re-cliquer une sous-catégorie revient à toute la catégorie
        else { st.active = cat?.name ?? null; st.sub = null; }
        save(); apply();
      };
      const r = h('div', {
        onclick: select,
        onmouseenter: () => { if (!on && !empty) r.style.background = C.hover; },
        onmouseleave: () => { if (!on) r.style.background = 'transparent'; },
        title: isSub ? `${cat.name} ET ${sub.pattern}` : '',
        style: { display: 'flex', alignItems: 'center', gap: '10px', borderRadius: '8px',
          padding: isSub ? '5px 8px 5px 28px' : '8px 8px 8px 10px',
          cursor: empty ? 'default' : 'pointer', opacity: empty ? 0.4 : 1, background: on ? C.accentMuted : 'transparent' } }, [
        isSub ? dot(sub.color, 8)
          : cat ? dot(cat.color) : h('span', { style: { width: '10px', height: '10px', borderRadius: '50%', flex: 'none',
            background: `conic-gradient(${st.cats.map((c, i) => `${c.color} ${(i / st.cats.length) * 100}% ${((i + 1) / st.cats.length) * 100}%`).join(',') || C.muted})` } }),
        h('div', { style: { flex: 1, minWidth: 0 } }, [
          h('div', { textContent: label, style: { fontWeight: on || parent ? 600 : 500, fontSize: isSub ? '12px' : '13px' } }),
          h('div', { textContent: `${files.length} fichier${files.length > 1 ? 's' : ''} · ${seen} vu${seen > 1 ? 's' : ''}`, style: { fontSize: '11px', color: C.muted } }),
        ]),
        empty ? null : h('button', { type: 'button', disabled: st.busy,
          title: allSeen ? 'Tout repasser en non vu' : 'Marquer tous ces fichiers comme vus',
          onclick: (e) => { e.stopPropagation(); markViewed(files, !allSeen); },
          style: { display: 'flex', alignItems: 'center', gap: '4px', padding: isSub ? '3px 8px' : '4px 10px', borderRadius: '6px', cursor: st.busy ? 'wait' : 'pointer',
            fontFamily: 'inherit', fontSize: isSub ? '11px' : '12px', fontWeight: 500, whiteSpace: 'nowrap',
            border: `1px solid ${allSeen ? 'transparent' : C.border}`, background: allSeen ? 'transparent' : C.bg, color: allSeen ? C.success : C.fg } },
          allSeen ? [svg(I.check, 14), 'Tout vu'] : ['Tout marquer vu']),
      ]);
      return r;
    };
    const rows = [row('Tous les fichiers', null)];
    st.cats.forEach((c) => {
      rows.push(row(c.name || 'Sans nom', c));
      if (c === eff.cat) c.subs.forEach((s) => rows.push(row(s.name || 'Sans nom', c, s)));
    });
    const note = eff.note ? h('div', { textContent: eff.note, style: { fontSize: '11px', color: C.muted, padding: '0 2px' } }) : null;
    const banner = !updateAvailable() ? null : h('a', { href: SCRIPT_URL, target: '_blank', rel: 'noopener',
      title: 'Ouvre Tampermonkey pour installer la nouvelle version, puis rechargez la page',
      style: { display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 10px', borderRadius: '8px', textDecoration: 'none',
        background: 'var(--bgColor-attention-muted, #fff8c5)', color: C.fg, border: '1px solid var(--borderColor-attention-muted, #d4a72c66)', fontSize: '12px' } }, [
      h('span', { textContent: '⬆️' }),
      h('span', { style: { flex: 1 } }, [h('strong', { textContent: `Mise à jour ${upd.latest} disponible` }), ` (vous avez ${installed}). Cliquez ici pour l’installer, puis rechargez la page.`]),
    ]);
    const footer = !installed ? null : h('div', { style: { display: 'flex', alignItems: 'center', gap: '6px', paddingTop: '6px', borderTop: `1px solid ${C.border}`, fontSize: '11px', color: C.muted } }, [
      h('span', { textContent: `v${installed}`, style: { flex: 1 } }),
      h('span', { textContent: { checking: 'Vérification…', uptodate: 'À jour ✓', error: 'Vérification impossible' }[updState] || '' }),
      h('button', { type: 'button', textContent: 'Vérifier les mises à jour', disabled: updState === 'checking', onclick: (e) => { e.stopPropagation(); checkUpdate(true); },
        style: { border: 'none', background: 'transparent', color: C.accentFg, cursor: 'pointer', fontFamily: 'inherit', fontSize: '11px', padding: 0 } }),
    ]);
    panelBody.replaceChildren(...[banner, header, note, h('div', { style: { display: 'flex', flexDirection: 'column', gap: '2px', margin: '0 -4px' } }, rows), footer].filter(Boolean));
  };

  // ----- modal centrée : réglages des catégories
  const renderModal = () => {
    const live = () => { save(); apply(); };
    const card = (c, i) => {
      const swatches = h('div', { style: { display: 'flex', gap: '6px' } }, PALETTE.map((col) => h('button', { type: 'button', title: col,
        onclick: () => { c.color = col; live(); renderModal(); },
        style: { width: '20px', height: '20px', borderRadius: '50%', background: col, cursor: 'pointer', padding: 0,
          border: 'none', outline: c.color === col ? `2px solid ${C.fg}` : 'none', outlineOffset: '2px' } })));
      return h('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px', padding: '12px', border: `1px solid ${C.border}`,
        borderLeft: `4px solid ${c.color}`, borderRadius: '10px' } }, [
        h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center' } }, [
          h('input', { value: c.name, placeholder: 'Nom de l’onglet (ex. Docs)', 'data-name': i,
            oninput: (e) => { const old = c.name; c.name = e.target.value; if (st.active === old) st.active = c.name; live(); },
            style: { ...inputStyle, flex: 1, fontWeight: 600 } }),
          iconBtn(I.trash, 'Supprimer', () => { if (st.active === c.name) { st.active = null; st.sub = null; } st.cats.splice(i, 1); live(); renderModal(); }),
        ]),
        h('input', { value: c.pattern, placeholder: '*.md, docs/, !*.spec.*, /regex/', oninput: (e) => { c.pattern = e.target.value; live(); },
          style: { ...inputStyle, width: '100%', fontFamily: MONO, fontSize: '12px' } }),
        swatches,
        subsEditor(c, i),
      ]);
    };
    // sous-catégories : nom + motif, combinés en ET avec le motif de la catégorie
    const subsEditor = (c, i) => h('div', { style: { display: 'flex', flexDirection: 'column', gap: '6px', paddingTop: '8px', borderTop: `1px dashed ${C.border}` } }, [
      h('div', { textContent: 'Sous-catégories (fichier de la catégorie ET motif ci-dessous)', style: { fontSize: '11px', color: C.muted } }),
      ...c.subs.map((s, j) => h('div', { style: { display: 'flex', gap: '6px', alignItems: 'center' } }, [
        h('button', { type: 'button', title: 'Changer la couleur de la sous-catégorie',
          onclick: () => { s.color = SUB_PALETTE[(SUB_PALETTE.indexOf(s.color) + 1) % SUB_PALETTE.length]; live(); renderModal(); },
          style: { width: '16px', height: '16px', borderRadius: '50%', background: s.color, border: 'none', padding: 0, cursor: 'pointer', flex: 'none' } }),
        h('input', { value: s.name, placeholder: 'Nom (ex. UseCase)', 'data-sub': `${i}-${j}`,
          oninput: (e) => { const old = s.name; s.name = e.target.value; if (st.active === c.name && st.sub === old) st.sub = s.name; live(); },
          style: { ...inputStyle, flex: 1, padding: '6px 8px', fontSize: '12px', fontWeight: 600 } }),
        h('input', { value: s.pattern, placeholder: 'usecase, *Mapper*, /Repo/', oninput: (e) => { s.pattern = e.target.value; live(); },
          style: { ...inputStyle, flex: 2, padding: '6px 8px', fontFamily: MONO, fontSize: '12px' } }),
        iconBtn(I.trash, 'Supprimer la sous-catégorie', () => { if (st.active === c.name && st.sub === s.name) st.sub = null; c.subs.splice(j, 1); live(); renderModal(); }),
      ])),
      h('button', { type: 'button',
        onclick: () => { c.subs.push({ name: '', pattern: '', color: SUB_PALETTE[c.subs.length % SUB_PALETTE.length] }); renderModal(); modalCard.querySelector(`[data-sub="${i}-${c.subs.length - 1}"]`)?.focus(); },
        style: { alignSelf: 'flex-start', display: 'flex', alignItems: 'center', gap: '4px', border: 'none', background: 'transparent', padding: '2px 0',
          color: C.accentFg, cursor: 'pointer', fontFamily: 'inherit', fontSize: '12px' } }, [svg(I.plus, 12), 'Ajouter une sous-catégorie']),
    ]);
    const head = h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', padding: '16px 20px', borderBottom: `1px solid ${C.border}` } }, [
      h('div', { style: { flex: 1 } }, [
        h('div', { textContent: 'Configurer les catégories', style: { fontSize: '16px', fontWeight: 600 } }),
        h('div', { textContent: 'Chaque catégorie devient un onglet dans la bulle.', style: { fontSize: '12px', color: C.muted, marginTop: '2px' } }),
      ]),
      iconBtn(I.x, 'Fermer', closeModal),
    ]);
    // portée : catégories communes à tous les repos, ou propres à ce repo (TS, PHP, Rust… n'ont pas les mêmes motifs)
    const scope = h('div', { style: { display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 20px', borderBottom: `1px solid ${C.border}`, background: C.subtle } }, [
      h('div', { style: { flex: 1, minWidth: 0, fontSize: '12px', color: C.muted } }, ownCats()
        ? ['Ces catégories ne servent que sur ', h('strong', { textContent: REPO, style: { color: C.fg } }), '. Les autres repos utilisent les catégories communes.']
        : ['Ces catégories sont ', h('strong', { textContent: 'communes à tous les repos', style: { color: C.fg } }), '. Activez l’option pour en définir d’autres sur ce repo.']),
      toggleSwitch(ownCats(), (v) => {
        if (!v && !confirm(`Supprimer les catégories propres à ${REPO} et revenir aux catégories communes ?`)) return;
        setOwnCats(v); st.active = st.cats.some((c) => c.name === st.active) ? st.active : null; apply(); renderModal();
      }, 'Propres à ce repo'),
    ]);
    const add = h('button', { type: 'button',
      onclick: () => { st.cats.push({ name: '', pattern: '', color: PALETTE[st.cats.length % PALETTE.length], subs: [] }); renderModal();
        modalCard.querySelector(`[data-name="${st.cats.length - 1}"]`)?.focus(); },
      style: { display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', padding: '10px', borderRadius: '10px',
        border: `1px dashed ${C.border}`, background: 'transparent', color: C.accentFg, cursor: 'pointer', fontFamily: 'inherit', fontSize: '13px' } },
      [svg(I.plus, 14), 'Ajouter une catégorie']);
    const content = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px', padding: '16px 20px', overflowY: 'auto' } },
      [...st.cats.map(card), add]);
    const code = (t) => h('code', { textContent: t, style: { background: C.subtle, padding: '1px 5px', borderRadius: '4px' } });
    const foot = h('div', { style: { display: 'flex', alignItems: 'center', gap: '12px', padding: '12px 20px', borderTop: `1px solid ${C.border}`, background: C.subtle } }, [
      h('div', { style: { flex: 1, fontSize: '11px', color: C.muted, lineHeight: 1.6 } }, [
        'Séparer par des virgules · ', code('*.md'), ' extension · ', code('tests/'), ' chemin · ', code('!motif'), ' exclure · ', code('/regex/'),
        h('br'), h('button', { type: 'button', textContent: 'Rétablir les catégories par défaut',
          onclick: () => { st.cats = cloneCats(DEFAULT_CATS); st.active = null; st.sub = null; live(); renderModal(); },
          style: { border: 'none', background: 'transparent', color: C.muted, cursor: 'pointer', fontFamily: 'inherit', fontSize: '11px', textDecoration: 'underline', padding: 0 } }),
      ]),
      h('button', { type: 'button', textContent: 'Terminé', onclick: closeModal,
        style: { border: 'none', borderRadius: '8px', padding: '8px 18px', background: C.accent, color: '#fff', cursor: 'pointer', fontFamily: 'inherit', fontSize: '13px', fontWeight: 600 } }),
    ]);
    modalCard.replaceChildren(head, scope, content, foot);
  };

  // ----- application sur la page
  // colors : [couleur de la catégorie, couleur de la sous-catégorie ?] -> une ou deux bandes côte à côte
  const paint = (el, colors, inset) => {
    const list = (colors || []).filter(Boolean);
    if (list.length) {
      el.style.boxShadow = list.map((c, i) => (inset ? `inset ${3 * (i + 1)}px 0 0 ${c}` : `-${4 * (i + 1)}px 0 0 0 ${c}`)).join(', ');
      el.dataset.rfPaint = '1';
    }
    else if (el.dataset.rfPaint) { el.style.boxShadow = ''; delete el.dataset.rfPaint; }
  };
  let applying = false;
  const apply = () => {
    applying = true;
    let cat = activeCat();
    let sub = activeSub(cat);
    const all = files(); lastAll = all;
    let note = '';
    if (all.length && cat) {
      const label = `${cat.name}${sub ? ` › ${sub.name}` : ''}`;
      if (sub && !all.some((d) => both(cat, sub)(d.path))) sub = null;
      if (!all.some((d) => both(cat, null)(d.path))) cat = null;
      if (cat !== activeCat() || sub !== activeSub(activeCat())) note = `Aucun fichier « ${label} » dans cette PR : filtre élargi.`;
    }
    eff = { cat, sub, note };
    const fn = cat ? both(cat, sub) : null;
    const fns = st.cats.map((c) => ({ c, fn: compile(c.pattern) }));
    const colorOf = (p) => {
      if (!st.highlight) return null;
      const c = fns.find((x) => x.fn(p))?.c;
      if (!c) return null;
      const s = c.subs.find((x) => compile(x.pattern)(p));
      return [c.color, s?.color];
    };
    let vis = 0;
    const hidden = [];
    all.forEach((d) => {
      const v = !fn || fn(d.path); if (v) vis++; else hidden.push(d.path);
      if (d.el) { d.el.style.display = v ? '' : 'none'; paint(d.el, v ? colorOf(d.path) : null, false); }
    });
    // masquage en CSS : appliqué dès que GitHub affiche la ligne, et la liste virtualisée se resserre
    const missing = hidden.filter((p) => !digests.has(p));
    if (missing.length) Promise.all(missing.map(async (p) => digests.set(p, await digest(p)))).then(() => apply()).catch(() => {});
    const sel = hidden.filter((p) => digests.has(p)).map((p) => `[data-path-digest="${digests.get(p)}"]`);
    const cssText = sel.length ? `${sel.join(',')}{display:none!important}` : '';
    if (hideCss.textContent !== cssText) hideCss.textContent = cssText;
    const items = [...document.querySelectorAll('[role="treeitem"]')];
    items.filter((t) => !t.hasAttribute('aria-expanded') && t.id).forEach((t) => {
      const v = !fn || fn(t.id);
      t.style.display = v ? '' : 'none';
      paint(t, v ? colorOf(t.id) : null, true);
    });
    items.filter((t) => t.querySelector('[role="treeitem"]')).forEach((f) => {
      const kids = [...f.querySelectorAll('[role="treeitem"]')].filter((t) => !t.querySelector('[role="treeitem"]'));
      f.style.display = kids.length && kids.every((k) => k.style.display === 'none') ? 'none' : '';
    });
    pillDot.replaceChildren(cat ? dot(cat.color, 8) : '');
    pillDot.style.display = cat ? 'flex' : 'none';
    pillBadge.style.display = updateAvailable() ? 'block' : 'none';
    pill.title = updateAvailable() ? `Mise à jour ${upd.latest} disponible · cliquer pour ouvrir` : 'Cliquer pour ouvrir · glisser pour déplacer';
    if (!st.busy) pillLabel.textContent = `${cat ? cat.name : 'Tous'}${sub ? ` › ${sub.name}` : ''} · ${vis}/${all.length}`;
    renderPanel();
    applying = false;
  };

  const onKey = (e) => {
    if (e.key !== 'Escape') return;
    if (st.modal) closeModal(); else if (st.open) togglePanel(false);
  };
  document.addEventListener('keydown', onKey);
  apply();
  checkUpdate(false);

  let t;
  const inUi = (n) => root.contains(n) || overlay.contains(n) || hints.contains(n) || hideCss.contains(n);
  const obs = new MutationObserver((muts) => {
    if (applying || st.busy || muts.every((m) => inUi(m.target) || (m.type === 'attributes' && m.attributeName === 'style'))) return;
    clearTimeout(t); t = setTimeout(apply, 200);
  });
  obs.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-pressed'] });

  window.__rf = { destroy: () => { obs.disconnect(); document.removeEventListener('keydown', onKey); root.remove(); overlay.remove(); hints.remove(); hideCss.remove();
    document.querySelectorAll('[class*="diffEntry"], [role="treeitem"]').forEach((e) => { e.style.display = ''; if (e.dataset.rfPaint) { e.style.boxShadow = ''; delete e.dataset.rfPaint; } }); },
    apply, st, togglePanel, openModal };
  };
  let last = '';
  const sync = () => {
    if (location.href === last) return;
    last = location.href;
    if (isFilesPage()) {
      let tries = 0;
      const wait = setInterval(() => {
        if (document.querySelector('div[id^="diff-"] h3') || ++tries > 40) { clearInterval(wait); if (isFilesPage()) init(); }
      }, 250);
    } else { window.__rf?.destroy?.(); window.__rf = null; }
  };
  sync();
  setInterval(sync, 500);
})();
