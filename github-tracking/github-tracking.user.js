// ==UserScript==
// @name         Tracking GitHub : temps passé sur les PR
// @namespace    nath-meyr/github-tracking
// @version      2026.12.1
// @description  Mesure le temps actif passé sur chaque PR GitHub et, en option, chaque PRD d'un outil de PRD (onglet visible + activité récente) et note les clics « Viewed » sur les fichiers. Une bulle affiche l'état et les réglages. Envoi optionnel dans db/vues/ d'un repo GitHub à configurer.
// @match        https://github.com/*
// @homepageURL  https://github.com/nath-meyr/tampermonkey-scripts/tree/main/github-tracking
// @run-at       document-idle
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_xmlhttpRequest
// @grant        GM_registerMenuCommand
// @connect      api.github.com
// @updateURL    https://raw.githubusercontent.com/nath-meyr/tampermonkey-scripts/main/github-tracking/github-tracking.user.js
// @downloadURL  https://raw.githubusercontent.com/nath-meyr/tampermonkey-scripts/main/github-tracking/github-tracking.user.js
// ==/UserScript==

/*
  Ce que le script enregistre, et rien d'autre :
  - le temps actif par PR, minute par minute : l'onglet est visible, la fenêtre a le focus,
    et tu as bougé la souris, tapé ou défilé dans la dernière minute ;
    séparé entre « files » (Files changed), « commits » et « conv » (le reste de la PR) ;
  - en option, le temps actif sur les pages de PRD (chemin /prd/<uuid>) d'un site ajouté par toi dans les
    réglages Tampermonkey du script (« User matches ») : son adresse n'est pas dans ce fichier.
    Découpage : « page » (avant/après, /v/N/page), « spec », « plan » (?segment=) et « conv » (le reste) ;
    clé « omni:<uuid> », plus le numéro et le titre du PRD lus sur la page (champ « ti » du fichier du jour) ;
  - chaque clic sur la case « Viewed » d'un fichier : heure, chemin du fichier, coché ou décoché.

  Une bulle (en bas à gauche, déplaçable) montre si la mesure tourne, le temps du jour sur la PR
  affichée et sur toutes les PR, l'état de l'envoi ; son panneau règle le repo et le token.

  Envoi (optionnel) : toutes les 30 minutes (et via « Envoyer maintenant » dans la bulle),
  dans db/vues/AAAA-MM-JJ.json du repo choisi, par l'API GitHub. Le repo (owner/nom) et un token
  « fine-grained » limité à ce seul repo, permission Contents en lecture et écriture, se règlent
  dans la bulle. Ils restent dans le stockage de Tampermonkey, jamais dans ce fichier ; le token
  n'est jamais réaffiché.
  Sans repo ni token, rien ne part : les données restent dans le navigateur (KEEP_DAYS derniers jours).

  Format d'un fichier du jour :
  { "v": 1,
    "m":  { "vertuoza/vertuo-soft#123|files|14:05": 55, ... },   // secondes actives dans la minute
    "vf": [ { "id": "...", "k": "vertuoza/vertuo-soft#123", "t": "14:06", "f": "src/a.php", "v": true } ],
    "ti": { "omni:<uuid>": { "n": 12, "ti": "Titre du PRD", "o": "https://<site>" } } }   // PRD vus ce jour-là
*/

(function () {
  "use strict";

  const repo = () => GM_getValue("repo", "");   // « owner/nom », réglé via le menu
  const KEEP_DAYS = 30;                        // sans envoi, on garde au plus 30 jours dans le navigateur
  const DIR = "db/vues";                      // dossier des fichiers du jour
  const TICK = 5;                             // secondes entre deux mesures
  const IDLE = 60;                            // au-delà de 60 s sans activité, le temps ne compte plus
  const FLUSH_MIN = 30;                       // minutes entre deux envois

  const pad = n => String(n).padStart(2, "0");
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const hm = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

  /* ---------- PR affichée ---------- */
  // tout site autre que github.com où le script tourne est l'outil de PRD ajouté dans « User matches »
  const OMNI = location.hostname !== "github.com";
  function currentPrd() {
    const m = location.pathname.match(/^\/prd\/([0-9a-f-]{36})(\/v\/\d+\/page)?/i);
    if (!m) return null;
    const q = new URLSearchParams(location.search), seg = q.get("segment");
    const section = m[2] ? "page" : seg === "spec" || seg === "plan" ? seg : "conv";
    return { k: `omni:${m[1].toLowerCase()}`, section };
  }
  // numéro et titre du PRD affiché : « PRD #12 » et le H1 sur le dossier, « PRD 12: before and after » sur la page avant/après
  function prdInfo() {
    const h1 = (document.querySelector("h1") || {}).textContent || "";
    const num = (document.body.innerText.match(/PRD #(\d+)/) || h1.match(/^PRD (\d+)/) || [])[1];
    const ti = /^PRD \d+:/.test(h1) ? "" : h1.trim();
    return { n: num ? +num : null, ti: ti.slice(0, 200) };
  }
  function currentPr() {
    if (OMNI) return currentPrd();
    const m = location.pathname.match(/^\/([^/]+)\/([^/]+)\/pull\/(\d+)(?:\/([^/?#]+))?/);
    if (!m) return null;
    const part = (m[4] || "").toLowerCase();
    const section = part === "files" || part === "changes" ? "files" : part === "commits" ? "commits" : "conv";
    return { k: `${m[1]}/${m[2]}#${m[3]}`, section };
  }

  /* ---------- file d'attente partagée entre les onglets ---------- */
  // q = { "AAAA-MM-JJ": { m: { "clé|section|HH:MM": secondes }, vf: [ ... ] } }
  const loadQ = () => GM_getValue("q", {});
  const saveQ = q => {
    const days = Object.keys(q).sort();
    for (const d of days.slice(0, Math.max(0, days.length - KEEP_DAYS))) delete q[d];
    GM_setValue("q", q);
  };
  function day(q, d) { return q[d] || (q[d] = { m: {}, vf: [] }); }

  // h = { "AAAA-MM-JJ": { t: { "clé|section": secondes }, v: { clé: clics Viewed } } } : totaux du jour pour la bulle,
  // indépendants de l'envoi ; 7 jours gardés
  const loadH = () => GM_getValue("h", {});
  function bumpH(d, fn) {
    const h = loadH(), x = h[d] || (h[d] = { t: {}, v: {} });
    fn(x);
    for (const k of Object.keys(h).sort().slice(0, -7)) delete h[k];
    GM_setValue("h", h);
  }

  /* ---------- temps actif ---------- */
  let lastInput = Date.now();
  const touch = () => { lastInput = Date.now(); };
  for (const ev of ["mousemove", "mousedown", "keydown", "wheel", "scroll", "touchstart"])
    addEventListener(ev, touch, { passive: true, capture: true });

  function tick() {
    const pr = currentPr();
    if (!pr) return;
    if (document.visibilityState !== "visible" || !document.hasFocus()) return;
    if (Date.now() - lastInput > IDLE * 1000) return;
    const now = new Date(), q = loadQ(), key = `${pr.k}|${pr.section}|${hm(now)}`, dd = day(q, ymd(now));
    dd.m[key] = Math.min(60, (dd.m[key] || 0) + TICK);
    saveQ(q);
    bumpH(ymd(now), x => { const k = `${pr.k}|${pr.section}`; x.t[k] = (x.t[k] || 0) + TICK; });
    if (OMNI) {
      const info = prdInfo(), known = (dd.ti || {})[pr.k] || {};
      const merged = { n: info.n || known.n || null, ti: info.ti || known.ti || "", o: location.origin };
      if (merged.n !== known.n || merged.ti !== known.ti) { const q2 = loadQ(), d2 = day(q2, ymd(now)); (d2.ti = d2.ti || {})[pr.k] = merged; saveQ(q2); }
      const names = GM_getValue("names", {}); if (merged.n || merged.ti) { names[pr.k] = merged; GM_setValue("names", names); }
    }
  }
  setInterval(tick, TICK * 1000);

  /* ---------- clics « Viewed » ----------
     Ancienne interface : <input class="js-reviewed-checkbox" name="viewed">.
     Nouvelle interface : un bouton dont le libellé contient « Viewed ».
     Le chemin vient du conteneur du fichier (data-tagsearch-path, data-path, data-file-path) ou de son en-tête. */
  function viewedControl(target) {
    const el = target.closest('input[type="checkbox"], button, label, [role="checkbox"]');
    if (!el) return null;
    const txt = `${el.getAttribute("aria-label") || ""} ${el.name || ""} ${el.textContent || ""} ${el.className || ""}`;
    return /viewed|reviewed-checkbox/i.test(txt) ? el : null;
  }
  function filePath(el) {
    const box = el.closest("[data-tagsearch-path], [data-path], [data-file-path]");
    if (box) return box.getAttribute("data-tagsearch-path") || box.getAttribute("data-path") || box.getAttribute("data-file-path");
    const head = el.closest('[id^="diff-"], .file, [data-testid*="file"], tr, li, div');
    const link = head && head.querySelector('a[title], [data-testid*="file-name"], .Link--primary, h3 a');
    return link ? (link.getAttribute("title") || link.textContent || "").trim() : "";
  }
  function isOn(el) {
    if (el.matches('input[type="checkbox"]')) return el.checked;
    const inner = el.querySelector && el.querySelector('input[type="checkbox"]');
    if (inner) return inner.checked;
    const a = el.getAttribute("aria-pressed") || el.getAttribute("aria-checked");
    return a == null ? null : a === "true";
  }
  document.addEventListener("click", e => {
    const pr = currentPr();
    if (OMNI || !pr || !(e.target instanceof Element) || e.composedPath().includes(host)) return;
    const el = viewedControl(e.target);
    if (!el) return;
    const path = filePath(el), when = new Date();
    // l'état change après le clic : on le relit un peu plus tard
    setTimeout(() => {
      const q = loadQ();
      const on = isOn(el);
      day(q, ymd(when)).vf.push({ id: `${when.getTime()}-${Math.random().toString(36).slice(2, 7)}`, k: pr.k, t: hm(when), f: path, v: on });
      saveQ(q);
      if (on !== false) bumpH(ymd(when), x => { x.v[pr.k] = (x.v[pr.k] || 0) + 1; });
      render();
    }, 400);
  }, true);

  /* ---------- envoi vers le repo ---------- */
  const b64e = s => btoa(unescape(encodeURIComponent(s)));
  const b64d = s => decodeURIComponent(escape(atob(s.replace(/\s/g, ""))));
  function api(method, path, body) {
    return new Promise((ok, ko) => GM_xmlhttpRequest({
      method, url: `https://api.github.com${path}`, data: body ? JSON.stringify(body) : undefined,
      headers: { Authorization: `Bearer ${GM_getValue("token", "")}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" },
      onload: r => ok({ status: r.status, json: (() => { try { return JSON.parse(r.responseText); } catch (_) { return null; } })() }),
      onerror: () => ko(new Error("réseau")), ontimeout: () => ko(new Error("délai dépassé")), timeout: 20000,
    }));
  }
  async function sendDay(d, part) {
    const path = `/repos/${repo()}/contents/${DIR}/${d}.json`;
    for (let attempt = 0; attempt < 3; attempt++) {
      const cur = await api("GET", path);
      if (cur.status !== 200 && cur.status !== 404) throw new Error(`lecture ${cur.status} ${cur.json && cur.json.message || ""}`);
      const base = cur.status === 200 ? JSON.parse(b64d(cur.json.content)) : { v: 1, m: {}, vf: [] };
      base.m = base.m || {}; base.vf = base.vf || [];
      for (const [k, s] of Object.entries(part.m)) base.m[k] = Math.min(60, (base.m[k] || 0) + s);
      const seen = new Set(base.vf.map(x => x.id));
      for (const x of part.vf) if (!seen.has(x.id)) base.vf.push(x);
      if (part.ti) base.ti = Object.assign(base.ti || {}, part.ti);
      const res = await api("PUT", path, { message: `vues: ${d}`, content: b64e(JSON.stringify(base)), ...(cur.status === 200 ? { sha: cur.json.sha } : {}) });
      if (res.status === 200 || res.status === 201) return;
      if (res.status !== 409 && res.status !== 422) throw new Error(`écriture ${res.status} ${res.json && res.json.message || ""}`);
      // 409 / 422 : le fichier a changé entre-temps (autre onglet, autre poste) : on recommence avec la nouvelle version
    }
    throw new Error("conflit répété");
  }
  async function flush(manual) {
    const say = (t, bad) => { if (manual) note(t, bad); };
    if (!repo() || !GM_getValue("token", "")) { say("Envoi désactivé : renseigne le repo et le token ci-dessous.", true); return; }
    if (Date.now() - GM_getValue("lock", 0) < 60000) { say("Un envoi est déjà en cours dans un autre onglet.", true); return; }
    say("Envoi…");
    GM_setValue("lock", Date.now());
    const snap = loadQ(), days = Object.keys(snap).sort();
    try {
      for (const d of days) {
        const part = snap[d];
        if (!Object.keys(part.m).length && !part.vf.length && !Object.keys(part.ti || {}).length) continue;
        await sendDay(d, part);
        // retire de la file ce qui vient de partir ; ce qui a été ajouté pendant l'envoi reste
        const q = loadQ(), dd = q[d];
        if (dd) {
          for (const [k, s] of Object.entries(part.m)) { dd.m[k] = (dd.m[k] || 0) - s; if (dd.m[k] <= 0) delete dd.m[k]; }
          const sent = new Set(part.vf.map(x => x.id)); dd.vf = dd.vf.filter(x => !sent.has(x.id));
          for (const [k, v] of Object.entries(part.ti || {})) if (dd.ti && JSON.stringify(dd.ti[k]) === JSON.stringify(v)) delete dd.ti[k];
          if (!Object.keys(dd.m).length && !dd.vf.length && !Object.keys(dd.ti || {}).length) delete q[d];
          saveQ(q);
        }
      }
      GM_setValue("lastFlush", Date.now()); GM_setValue("lastError", "");
      say("Envoyé.");
    } catch (err) {
      GM_setValue("lastError", `${new Date().toLocaleString()} : ${err.message}`);
      say(`Envoi raté : ${err.message}`, true);
    } finally { GM_setValue("lock", 0); render(); }
  }
  setInterval(() => { if (Date.now() - GM_getValue("lastFlush", 0) > FLUSH_MIN * 60000) flush(false); }, 60000);

  /* ---------- bulle ----------
     Dans un shadow DOM : le CSS de GitHub ne la touche pas, et elle ne touche pas GitHub.
     Les variables de couleur de GitHub traversent le shadow DOM : la bulle suit le thème clair ou sombre. */
  const ANCHORS = { tl: [0, 0], tc: [1, 0], tr: [2, 0], ml: [0, 1], mr: [2, 1], bl: [0, 2], bc: [1, 2], br: [2, 2] };
  // seule la position est retenue : le panneau démarre toujours fermé et ne s'ouvre qu'au clic sur la pastille
  const ui = { anchor: GM_getValue("ui", {}).anchor || "bl", open: false };
  const saveUi = () => GM_setValue("ui", { anchor: ui.anchor });

  const host = document.createElement("div");
  host.id = "gt-bubble";
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = `<style>
    :host{all:initial}
    *{box-sizing:border-box}
    [hidden]{display:none!important}  /* sinon display:flex de .panel l'emporte et le panneau reste visible */
    .w{position:fixed;z-index:2147482990;display:flex;flex-direction:column;gap:8px;font:13px -apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif;color:var(--fgColor-default,#1f2328)}
    .pill{all:unset;cursor:pointer;touch-action:none;display:flex;align-items:center;gap:7px;padding:7px 12px;border-radius:999px;
      background:var(--bgColor-default,#fff);border:1px solid var(--borderColor-default,#d1d9e0);box-shadow:0 4px 14px rgba(0,0,0,.18);
      font:600 12.5px ui-monospace,SFMono-Regular,Menlo,monospace;font-variant-numeric:tabular-nums;white-space:nowrap;position:relative}
    .pill:focus-visible{outline:2px solid var(--fgColor-accent,#0969da);outline-offset:2px}
    .dot{width:9px;height:9px;border-radius:50%;flex:none;background:var(--fgColor-muted,#59636e)}
    .dot.rec{background:var(--fgColor-success,#1a7f37);box-shadow:0 0 0 0 rgba(26,127,55,.5);animation:pulse 2s infinite}
    @keyframes pulse{0%{box-shadow:0 0 0 0 rgba(26,127,55,.45)}70%{box-shadow:0 0 0 6px rgba(26,127,55,0)}100%{box-shadow:0 0 0 0 rgba(26,127,55,0)}}
    .warn{position:absolute;top:-3px;right:-3px;width:11px;height:11px;border-radius:50%;background:var(--bgColor-attention-emphasis,#bf8700);border:2px solid var(--bgColor-default,#fff)}
    .warn.bad{background:var(--bgColor-danger-emphasis,#cf222e)}
    .panel{width:320px;max-height:min(560px,calc(100vh - 90px));overflow:auto;padding:12px;border-radius:12px;background:var(--bgColor-default,#fff);
      border:1px solid var(--borderColor-default,#d1d9e0);box-shadow:0 12px 32px rgba(0,0,0,.2);display:flex;flex-direction:column;gap:12px}
    h4{margin:0 0 6px;font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:.04em;color:var(--fgColor-muted,#59636e)}
    .st{display:flex;align-items:center;gap:8px;font-weight:600}
    .sub{color:var(--fgColor-muted,#59636e);font-size:12px;margin-top:2px}
    .big{font:600 20px ui-monospace,SFMono-Regular,Menlo,monospace;font-variant-numeric:tabular-nums}
    .kv{display:grid;grid-template-columns:auto 1fr;gap:3px 10px;font-size:12px}
    .kv b{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-weight:600;font-variant-numeric:tabular-nums;text-align:right}
    ul{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:3px}
    li{display:grid;grid-template-columns:52px 1fr;gap:8px;font-size:12px;align-items:baseline}
    li b{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-variant-numeric:tabular-nums;text-align:right}
    li a{color:var(--fgColor-accent,#0969da);text-decoration:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    li a:hover{text-decoration:underline}
    .sec{border-top:1px solid var(--borderColor-muted,#d1d9e0b3);padding-top:10px}
    label{display:flex;flex-direction:column;gap:3px;font-size:12px;color:var(--fgColor-muted,#59636e);margin-bottom:6px}
    input{font:12.5px ui-monospace,SFMono-Regular,Menlo,monospace;padding:6px 8px;border-radius:6px;border:1px solid var(--borderColor-default,#d1d9e0);
      background:var(--bgColor-default,#fff);color:var(--fgColor-default,#1f2328);outline:none;width:100%}
    input:focus{border-color:var(--fgColor-accent,#0969da);box-shadow:0 0 0 2px rgba(9,105,218,.2)}
    .row{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
    button.b{font:600 12px -apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif;padding:5px 10px;border-radius:6px;cursor:pointer;
      border:1px solid var(--borderColor-default,#d1d9e0);background:var(--bgColor-muted,#f6f8fa);color:var(--fgColor-default,#1f2328)}
    button.b:hover{background:var(--bgColor-neutral-muted,rgba(129,139,152,.2))}
    button.b:disabled{opacity:.5;cursor:not-allowed}
    button.p{background:var(--bgColor-success-emphasis,#1f883d);border-color:transparent;color:#fff}
    button.p:hover{filter:brightness(1.08);background:var(--bgColor-success-emphasis,#1f883d)}
    .msg{font-size:12px;min-height:16px}
    .msg.bad{color:var(--fgColor-danger,#d1242f)} .msg.ok{color:var(--fgColor-success,#1a7f37)}
    .hint{font-size:11.5px;color:var(--fgColor-muted,#59636e);line-height:1.4}
    .hint a{color:var(--fgColor-accent,#0969da)}
    .ghost{position:fixed;inset:0;pointer-events:none;z-index:2147482989}
    .ghost i{position:absolute;width:26px;height:26px;margin:-13px 0 0 -13px;border-radius:50%;border:2px dashed var(--fgColor-accent,#0969da);background:rgba(9,105,218,.08)}
    .ghost i.on{background:var(--fgColor-accent,#0969da)}
  </style>
  <div class="ghost" hidden></div>
  <div class="w">
    <div class="panel" hidden>
      <div><div class="st"><span class="dot"></span><span class="stt"></span></div><div class="sub sts"></div></div>
      <div class="pr"></div>
      <div class="sec"><h4>Aujourd'hui, PR et PRD</h4><div class="today"></div></div>
      <div class="sec"><h4>Envoi</h4><div class="kv sync"></div>
        <div class="row" style="margin-top:8px"><button class="b send" type="button">Envoyer maintenant</button></div>
        <div class="msg"></div></div>
      <div class="sec"><h4>Réglages</h4>
        <label>Repo qui reçoit les données (owner/nom, de préférence privé)<input class="repo" placeholder="moi/mes-donnees" spellcheck="false" autocomplete="off"></label>
        <label>Token fine-grained : ce seul repo, Contents en lecture et écriture<input class="tok" type="password" spellcheck="false" autocomplete="off"></label>
        <div class="row"><button class="b p save" type="button">Enregistrer</button><button class="b clear" type="button">Effacer le token</button><button class="b newtok" type="button">Créer un token</button></div>
        <p class="hint">Vide = rien ne part : les mesures restent dans ce navigateur (${KEEP_DAYS} jours). Le token reste dans le stockage de Tampermonkey et n'est jamais réaffiché.</p>
      </div>
    </div>
    <button class="pill" type="button" title="Tracking GitHub · cliquer pour ouvrir · glisser pour déplacer"><span class="dot"></span><span class="lbl"></span><span class="warn" hidden></span></button>
  </div>`;
  const $ = sel => root.querySelector(sel);
  const w = $(".w"), pill = $(".pill"), panel = $(".panel"), ghost = $(".ghost");

  // les raccourcis clavier de GitHub (g i, t, s…) écoutent le document : la frappe dans la bulle ne doit pas y arriver
  for (const t of ["keydown", "keypress", "keyup"]) root.addEventListener(t, e => {
    if (e.key === "Escape" && ui.open) { toggle(false); pill.focus(); }
    e.stopPropagation();
  });

  const dur = sec => { const m = Math.round(sec / 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${pad(m % 60)}`; };
  const esc = t => String(t).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const SECN = { files: "fichiers", conv: "conversation", commits: "commits", page: "avant/après", spec: "spec", plan: "plan" };
  const SECS = ["files", "page", "spec", "plan", "conv", "commits"];
  const isPrd = k => k.startsWith("omni:");
  const prdName = k => { const x = GM_getValue("names", {})[k] || {}; return x.n ? `PRD #${x.n}` : "PRD"; };
  const label = k => isPrd(k) ? prdName(k) : k;
  const linkOf = k => isPrd(k) ? { url: `${(GM_getValue("names", {})[k] || {}).o || location.origin}/prd/${k.slice(5)}`, txt: prdName(k), tip: (GM_getValue("names", {})[k] || {}).ti || k }
    : (() => { const [o, n] = k.split("#"); return { url: `https://github.com/${o}/pull/${n}`, txt: `${o.split("/")[1]} #${n}`, tip: k }; })();
  let msgTimer;
  function note(t, bad) {
    const m = $(".msg"); clearTimeout(msgTimer);
    m.textContent = t; m.className = `msg ${bad ? "bad" : t === "Envoyé." ? "ok" : ""}`;
    if (!bad) msgTimer = setTimeout(() => { m.textContent = ""; }, 4000);
  }

  function state() {
    const pr = currentPr();
    if (!pr) return { cls: "", t: OMNI ? "Hors PRD" : "Hors PR", s: OMNI ? "La mesure démarre sur la page d'un PRD." : "La mesure démarre sur une page de PR." };
    if (document.visibilityState !== "visible" || !document.hasFocus()) return { cls: "", t: "En pause", s: "Onglet ou fenêtre en arrière-plan." };
    if (Date.now() - lastInput > IDLE * 1000) return { cls: "", t: "En pause", s: `Aucune activité depuis plus de ${IDLE} s : bouge la souris ou défile pour reprendre.` };
    return { cls: "rec", t: "Mesure en cours", s: `${SECN[pr.section]} de ${label(pr.k)}` };
  }
  function todayH() { return loadH()[ymd(new Date())] || { t: {}, v: {} }; }
  function byPr(x) {
    const o = {};
    for (const [key, sec] of Object.entries(x.t)) { const [k, sx] = key.split("|"); (o[k] = o[k] || { k, sec: 0, by: {} }).sec += sec; o[k].by[sx] = (o[k].by[sx] || 0) + sec; }
    return o;
  }
  function render() {
    if (!host.isConnected) return;
    const st = state(), pr = currentPr(), x = todayH(), prs = byPr(x);
    const total = Object.values(prs).reduce((a, p) => a + p.sec, 0);
    const cur = pr && prs[pr.k];
    const configured = !!(repo() && GM_getValue("token", "")), err = GM_getValue("lastError", "");
    for (const d of root.querySelectorAll(".dot")) d.className = `dot ${st.cls}`;
    $(".lbl").textContent = pr ? `${dur(cur ? cur.sec : 0)} sur ce${OMNI ? " PRD" : "tte PR"}` : `${dur(total)} aujourd'hui`;
    const warn = $(".warn"); warn.hidden = configured && !err; warn.className = `warn ${err ? "bad" : ""}`;
    pill.title = `Tracking GitHub · ${st.t}${err ? " · dernier envoi raté" : configured ? "" : " · envoi non configuré"} · cliquer pour ouvrir · glisser pour déplacer`;
    if (!ui.open) return;
    $(".stt").textContent = st.t; $(".sts").textContent = st.s;
    $(".pr").innerHTML = pr ? `<h4>${OMNI ? "Ce PRD" : "Cette PR"} aujourd'hui</h4><div class="big">${dur(cur ? cur.sec : 0)}</div>
      <div class="sub">${cur ? SECS.filter(s => cur.by[s]).map(s => `${SECN[s]} ${dur(cur.by[s])}`).join(" · ") : "rien encore"}${x.v[pr.k] ? ` · ${x.v[pr.k]} fichier${x.v[pr.k] > 1 ? "s" : ""} marqué${x.v[pr.k] > 1 ? "s" : ""} Viewed` : ""}</div>` : "";
    $(".pr").hidden = !pr;
    const list = Object.values(prs).sort((a, b) => b.sec - a.sec).slice(0, 6);
    $(".today").innerHTML = `<div class="big">${dur(total)}</div><div class="sub" style="margin-bottom:6px">sur ${Object.keys(prs).length} PR ou PRD</div>` +
      (list.length ? `<ul>${list.map(p => { const l = linkOf(p.k); return `<li><b>${dur(p.sec)}</b><a href="${esc(l.url)}" title="${esc(l.tip)}">${esc(l.txt)}</a></li>`; }).join("")}</ul>` : "");
    const q = loadQ(); let wait = 0, views = 0;
    for (const d of Object.values(q)) { wait += Object.values(d.m).reduce((a, b) => a + b, 0); views += d.vf.length; }
    const lf = GM_getValue("lastFlush", 0);
    $(".sync").innerHTML = `<span>Vers</span><b>${configured ? esc(repo()) : repo() ? "token manquant" : "désactivé"}</b>` +
      `<span>En attente</span><b>${dur(wait)}${views ? ` · ${views} Viewed` : ""}</b>` +
      `<span>Dernier envoi</span><b>${lf ? new Date(lf).toLocaleString("fr-BE", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "jamais"}</b>` +
      (err ? `<span style="color:var(--fgColor-danger,#d1242f)">Erreur</span><b style="color:var(--fgColor-danger,#d1242f);text-align:left;font-family:inherit;font-weight:400">${esc(err)}</b>` : "");
    $(".send").disabled = !configured;
    const tok = $(".tok");
    tok.placeholder = GM_getValue("token", "") ? "configuré · colle un nouveau token pour le remplacer" : "github_pat_…";
    if (root.activeElement !== $(".repo")) $(".repo").value = repo();
  }

  function toggle(open = !ui.open) { ui.open = open; panel.hidden = !open; place(); render(); }
  // un clic ailleurs sur la page referme le panneau
  document.addEventListener("pointerdown", e => { if (ui.open && !e.composedPath().includes(host)) toggle(false); }, true);

  /* ancrage : 8 positions sur les bords, glisser-déposer comme dans PR Review Filter */
  function place() {
    const [c, r] = ANCHORS[ui.anchor] || ANCHORS.bl, g = "16px";
    Object.assign(w.style, { left: "auto", right: "auto", top: "auto", bottom: "auto", transform: "" });
    if (c === 0) w.style.left = g; else if (c === 2) w.style.right = g; else { w.style.left = "50%"; w.style.transform = "translateX(-50%)"; }
    if (r === 0) w.style.top = g; else if (r === 2) w.style.bottom = g; else { w.style.top = "50%"; w.style.transform = (w.style.transform + " translateY(-50%)").trim(); }
    w.style.flexDirection = r === 0 ? "column-reverse" : "column";
    w.style.alignItems = ["flex-start", "center", "flex-end"][c];
  }
  const nearest = (x, y) => {
    let best = "bl", bd = Infinity;
    for (const [k, [c, r]] of Object.entries(ANCHORS)) {
      const d = ((x - c * innerWidth / 2) / innerWidth) ** 2 + ((y - r * innerHeight / 2) / innerHeight) ** 2;
      if (d < bd) { bd = d; best = k; }
    }
    return best;
  };
  ghost.innerHTML = Object.entries(ANCHORS).map(([k, [c, r]]) => `<i data-k="${k}" style="left:${["28px", "50%", "calc(100% - 28px)"][c]};top:${["28px", "50%", "calc(100% - 28px)"][r]}"></i>`).join("");
  let drag = null, dragged = false;
  pill.addEventListener("pointerdown", e => {
    if (e.button !== 0) return;
    const b = pill.getBoundingClientRect();
    drag = { x: e.clientX, y: e.clientY, dx: e.clientX - b.left, dy: e.clientY - b.top, moving: false };
    pill.setPointerCapture(e.pointerId);
  });
  pill.addEventListener("pointermove", e => {
    if (!drag) return;
    if (!drag.moving) { if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return; drag.moving = true; panel.hidden = true; ghost.hidden = false; }
    Object.assign(w.style, { left: `${e.clientX - drag.dx}px`, top: `${e.clientY - drag.dy}px`, right: "auto", bottom: "auto", transform: "", flexDirection: "column", alignItems: "flex-start" });
    const k = nearest(e.clientX, e.clientY);
    for (const i of ghost.children) i.className = i.dataset.k === k ? "on" : "";
  });
  const endDrag = e => {
    if (!drag) return;
    if (drag.moving) { dragged = true; ui.anchor = nearest(e.clientX, e.clientY); ghost.hidden = true; panel.hidden = !ui.open; saveUi(); }
    drag = null; place();
  };
  pill.addEventListener("pointerup", endDrag);
  pill.addEventListener("pointercancel", endDrag);
  pill.addEventListener("click", () => { if (dragged) { dragged = false; return; } toggle(); });

  $(".send").addEventListener("click", () => flush(true));
  $(".save").addEventListener("click", () => {
    const v = $(".repo").value.trim().replace(/^https:\/\/github\.com\//, "").replace(/\.git$|\/$/g, "");
    if (v && !/^[\w.-]+\/[\w.-]+$/.test(v)) { note("Repo : format attendu owner/nom, par exemple moi/mes-donnees.", true); return; }
    GM_setValue("repo", v);
    const t = $(".tok").value.trim();
    if (t) GM_setValue("token", t);
    $(".tok").value = "";
    note(v ? (t ? `Enregistré : ${v}, nouveau token.` : `Enregistré : ${v}.`) : "Repo vidé : envoi désactivé.");
    render();
  });
  $(".clear").addEventListener("click", () => { GM_setValue("token", ""); $(".tok").value = ""; note("Token effacé : envoi désactivé."); render(); });
  // ouvre le formulaire de GitHub prérempli : nom, description, propriétaire, 90 jours, Contents en lecture et écriture.
  // GitHub coche « All repositories » par défaut et ne permet pas de choisir le repo dans l'URL : il faut le faire à la main.
  $(".newtok").addEventListener("click", () => {
    const u = new URL("https://github.com/settings/personal-access-tokens/new");
    u.searchParams.set("name", "Tampermonkey GitHub Tracking");
    u.searchParams.set("description", `Script Tampermonkey github-tracking : écrit dans ${DIR}/ de ${repo() || "mon repo"}. Contents en lecture et écriture sur ce seul repo.`);
    if (repo()) u.searchParams.set("target_name", repo().split("/")[0]);
    u.searchParams.set("expires_in", "90");
    u.searchParams.set("contents", "write");
    open(u.href, "_blank", "noopener");
    note(`Sur GitHub, GitHub coche « All repositories » : choisis « Only select repositories » → ${repo() || "ton repo"}. Le reste est prérempli. Colle ensuite le token ici.`, true);
  });

  // GitHub remplace parfois le <body> en naviguant : on raccroche la bulle s'il le faut
  const mount = () => { if (!host.isConnected && document.body) { document.body.append(host); place(); panel.hidden = !ui.open; render(); } };
  mount();
  setInterval(() => { mount(); render(); }, 2000);
  addEventListener("focus", render); addEventListener("blur", render);
  document.addEventListener("visibilitychange", render);

  // si la bulle a été poussée hors de vue ou qu'on veut la remettre en place
  GM_registerMenuCommand("Remettre la bulle en bas à gauche", () => { ui.anchor = "bl"; saveUi(); place(); toggle(true); });
})();
