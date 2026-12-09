// ==UserScript==
// @name         Tracking GitHub : temps passé sur les PR
// @namespace    nath-meyr/github-tracking
// @version      1.1.0
// @description  Mesure le temps actif passé sur chaque PR (onglet visible + activité récente) et note les clics « Viewed » sur les fichiers. Envoi optionnel dans db/vues/ d'un repo GitHub à configurer.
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
  - chaque clic sur la case « Viewed » d'un fichier : heure, chemin du fichier, coché ou décoché.

  Envoi (optionnel) : toutes les 30 minutes (et via le menu Tampermonkey « Envoyer maintenant »),
  dans db/vues/AAAA-MM-JJ.json du repo choisi, par l'API GitHub. Le repo (owner/nom) et un token
  « fine-grained » limité à ce seul repo, permission Contents en lecture et écriture, se règlent
  via le menu Tampermonkey. Ils restent dans le stockage de Tampermonkey, jamais dans ce fichier.
  Sans repo ni token, rien ne part : les données restent dans le navigateur (KEEP_DAYS derniers jours).

  Format d'un fichier du jour :
  { "v": 1,
    "m":  { "vertuoza/vertuo-soft#123|files|14:05": 55, ... },   // secondes actives dans la minute
    "vf": [ { "id": "...", "k": "vertuoza/vertuo-soft#123", "t": "14:06", "f": "src/a.php", "v": true } ] }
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
  function currentPr() {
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
    if (!pr || !(e.target instanceof Element)) return;
    const el = viewedControl(e.target);
    if (!el) return;
    const path = filePath(el), when = new Date();
    // l'état change après le clic : on le relit un peu plus tard
    setTimeout(() => {
      const q = loadQ();
      day(q, ymd(when)).vf.push({ id: `${when.getTime()}-${Math.random().toString(36).slice(2, 7)}`, k: pr.k, t: hm(when), f: path, v: isOn(el) });
      saveQ(q);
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
      const res = await api("PUT", path, { message: `vues: ${d}`, content: b64e(JSON.stringify(base)), ...(cur.status === 200 ? { sha: cur.json.sha } : {}) });
      if (res.status === 200 || res.status === 201) return;
      if (res.status !== 409 && res.status !== 422) throw new Error(`écriture ${res.status} ${res.json && res.json.message || ""}`);
      // 409 / 422 : le fichier a changé entre-temps (autre onglet, autre poste) : on recommence avec la nouvelle version
    }
    throw new Error("conflit répété");
  }
  async function flush(manual) {
    if (!repo() || !GM_getValue("token", "")) { if (manual) alert("Envoi désactivé : configure d'abord le repo et le token (menu Tampermonkey)."); return; }
    if (Date.now() - GM_getValue("lock", 0) < 60000) { if (manual) alert("Un envoi est déjà en cours dans un autre onglet."); return; }
    GM_setValue("lock", Date.now());
    const snap = loadQ(), days = Object.keys(snap).sort();
    try {
      for (const d of days) {
        const part = snap[d];
        if (!Object.keys(part.m).length && !part.vf.length) continue;
        await sendDay(d, part);
        // retire de la file ce qui vient de partir ; ce qui a été ajouté pendant l'envoi reste
        const q = loadQ(), dd = q[d];
        if (dd) {
          for (const [k, s] of Object.entries(part.m)) { dd.m[k] = (dd.m[k] || 0) - s; if (dd.m[k] <= 0) delete dd.m[k]; }
          const sent = new Set(part.vf.map(x => x.id)); dd.vf = dd.vf.filter(x => !sent.has(x.id));
          if (!Object.keys(dd.m).length && !dd.vf.length) delete q[d];
          saveQ(q);
        }
      }
      GM_setValue("lastFlush", Date.now()); GM_setValue("lastError", "");
      if (manual) alert("Envoyé.");
    } catch (err) {
      GM_setValue("lastError", `${new Date().toLocaleString()} : ${err.message}`);
      if (manual) alert(`Envoi raté : ${err.message}`);
    } finally { GM_setValue("lock", 0); }
  }
  setInterval(() => { if (Date.now() - GM_getValue("lastFlush", 0) > FLUSH_MIN * 60000) flush(false); }, 60000);

  /* ---------- menu Tampermonkey ---------- */
  GM_registerMenuCommand("Configurer le repo", () => {
    const r = prompt("Repo qui reçoit les données, sous la forme owner/nom (de préférence privé). Laisse vide pour désactiver l'envoi.", repo());
    if (r === null) return;
    const v = r.trim().replace(/^https:\/\/github\.com\//, "").replace(/\.git$|\/$/g, "");
    if (v && !/^[\w.-]+\/[\w.-]+$/.test(v)) { alert("Format attendu : owner/nom, par exemple moi/mes-donnees."); return; }
    GM_setValue("repo", v); alert(v ? `Repo enregistré : ${v}.` : "Envoi désactivé.");
  });
  GM_registerMenuCommand("Configurer le token", () => {
    const t = prompt(`Token GitHub fine-grained : seulement le repo ${repo() || "choisi"}, permission Contents en lecture et écriture. Laisse vide pour l'effacer.`, "");
    if (t !== null) { GM_setValue("token", t.trim()); alert(t.trim() ? "Token enregistré." : "Token effacé."); }
  });
  GM_registerMenuCommand("Envoyer maintenant", () => flush(true));
  GM_registerMenuCommand("État", () => {
    const q = loadQ();
    let min = 0, views = 0;
    for (const d of Object.values(q)) { min += Object.values(d.m).reduce((a, b) => a + b, 0) / 60; views += d.vf.length; }
    const lf = GM_getValue("lastFlush", 0), le = GM_getValue("lastError", "");
    alert(`En attente d'envoi : ${Math.round(min)} min actives, ${views} clics Viewed.\n` +
      `Dernier envoi : ${lf ? new Date(lf).toLocaleString() : "jamais"}.\n` +
      `Repo : ${repo() || "aucun (envoi désactivé)"}. Token : ${GM_getValue("token", "") ? "configuré" : "absent"}.` + (le ? `\nDernière erreur : ${le}` : ""));
  });
})();
