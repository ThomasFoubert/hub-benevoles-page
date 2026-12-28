// ===================================================================
// HUB Benevoles - page rapide
// Cette page ne contient aucune donnee : elle demande a Apps Script
// le planning de la personne, grace au lien personnel recu par mail
// (https://.../#a=ID_DE_DEPLOIEMENT&t=CODE).
// Le meme fichier sert aussi de page de secours dans Apps Script
// (window.HUB_SECOURS), recopie par outils/construire.js.
// ===================================================================
(function () {
"use strict";

var SECOURS = window.HUB_SECOURS || null;
var MEMO = "hub_benevoles";
var D = { benevoles: [], alertes: [], presences: [], couleurs: {} };
var P = {}, ROLE = "", CT = {}, FEST = {};
var S = { api: "", t: "", vue: "", majLe: 0, horsLigne: false, demo: "" };
var _PS = {};

// ── Petits outils ─────────────────────────────────────────────────────
function gid(id) { return document.getElementById(id); }
function si(id, h) { var e = gid(id); if (e) e.innerHTML = h; }
function ini(a, b) { return ((a || "")[0] || "").toUpperCase() + ((b || "")[0] || "").toUpperCase(); }
function esc(s) {
  return String(s === undefined || s === null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function desc(s) {
  return String(s || "").replace(/&#39;/g, "'").replace(/&quot;/g, '"')
    .replace(/&gt;/g, ">").replace(/&lt;/g, "<").replace(/&amp;/g, "&");
}
// Toutes les valeurs venues du tableur sont echappees une fois, a
// l'arrivee : un nom ou une mission ne peut pas injecter de code.
function echapperTout(x) {
  if (Array.isArray(x)) return x.map(echapperTout);
  if (x && typeof x === "object") {
    var o = {};
    Object.keys(x).forEach(function (k) { o[esc(k)] = echapperTout(x[k]); });
    return o;
  }
  return typeof x === "string" ? esc(x) : x;
}
function toast(m, ok) {
  var t = gid("toast"); t.textContent = m;
  t.style.background = ok === false ? "#993C1D" : "#0F6E56";
  t.classList.add("show");
  setTimeout(function () { t.classList.remove("show"); }, 2800);
}
function heure(ms) {
  var d = new Date(ms);
  return ("0" + d.getHours()).slice(-2) + "h" + ("0" + d.getMinutes()).slice(-2);
}

// ── Adresse d'Apps Script et code personnel ──────────────────────────
function lireLien() {
  var memo = {};
  try { memo = JSON.parse(localStorage.getItem(MEMO) || "{}"); } catch (e) {}
  S.api = memo.api || ""; S.t = memo.t || "";
  var h = (location.hash || "").replace(/^#/, "");
  // Demo : #demo (donnees fictives), avec un selecteur de vue
  var md = /(?:^|&)demo(?:=(benevole|respo|admin))?(?:&|$)/.exec(h);
  if (md) { S.demo = md[1] || "benevole"; return memo; }
  if (h) {
    var q = {};
    h.split("&").forEach(function (kv) {
      var i = kv.indexOf("=");
      if (i > 0) q[kv.substring(0, i)] = decodeURIComponent(kv.substring(i + 1));
    });
    if (q.a) S.api = q.a;
    if (q.t && q.t !== S.t) { S.t = q.t; memo.donnees = null; }
    // Le code ne reste pas dans la barre d'adresse (captures, partages)
    try { history.replaceState(null, "", location.pathname + location.search); } catch (e) {}
  }
  memo.api = S.api; memo.t = S.t;
  ecrireMemo(memo);
  return memo;
}
function ecrireMemo(m) { try { localStorage.setItem(MEMO, JSON.stringify(m)); } catch (e) {} }
function lireMemo() { try { return JSON.parse(localStorage.getItem(MEMO) || "{}"); } catch (e) { return {}; } }
// Seule une adresse Apps Script est acceptee : un lien piege ne peut
// pas envoyer le code ailleurs. (Adresse complete : essais en local.)
function urlApi() {
  var local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  if (local && /^https?:\/\//.test(S.api)) return S.api;
  return "https://script.google.com/macros/s/" + encodeURIComponent(S.api.replace(/[^A-Za-z0-9_-]/g, "")) + "/exec";
}

// ── Echanges avec Apps Script ────────────────────────────────────────
function charger(cb) {
  fetch(urlApi() + "?api=1&t=" + encodeURIComponent(S.t), { cache: "no-store", redirect: "follow" })
    .then(function (r) { return r.json(); })
    .then(function (r) { cb(r); })
    .catch(function () { cb({ ok: false, error: "reseau" }); });
}
function postData(p, cb) {
  if (S.demo) { if (cb) setTimeout(function () { cb({ ok: true }); }, 150); return; }
  p.t = SECOURS ? SECOURS.t : S.t;
  if (SECOURS) {
    google.script.run
      .withSuccessHandler(function (r) { if (cb) cb(r || { ok: false }); })
      .withFailureHandler(function () { if (cb) cb({ ok: false }); })
      .apiActionDepuisPage(p);
    return;
  }
  // Texte brut : pas de requete prealable, Apps Script l'accepte
  fetch(urlApi(), { method: "POST", body: JSON.stringify(p), redirect: "follow" })
    .then(function (r) { return r.json(); })
    .then(function (r) { if (cb) cb(r); })
    .catch(function () { if (cb) cb({ ok: false }); });
}

// ── Ecrans d'attente et de connexion ─────────────────────────────────
function ecran(html) { si("corps", html); gid("hd").style.display = "none"; }
function attente() {
  ecran('<div class="attente"><div class="rond"></div>Chargement de ton planning&hellip;</div>');
}
function ecranSansLien(incomplet) {
  ecran('<div class="login"><h1>B&eacute;n&eacute;voles</h1>'
    + (incomplet
      ? '<p>Ce lien est <strong>incomplet</strong> : il manque l&rsquo;adresse du planning. Pr&eacute;viens le r&eacute;f&eacute;rent b&eacute;n&eacute;voles.</p>'
      : '<p>Pour voir ton planning, ouvre le <strong>lien personnel</strong> re&ccedil;u par mail.</p>')
    + '</div>');
}
function ecranCode(erreur) {
  var err = erreur === "code_inconnu" ? '<div class="err">Ce code ne correspond &agrave; personne. V&eacute;rifie-le dans ton mail.</div>'
    : erreur ? '<div class="err">Connexion impossible pour le moment. R&eacute;essaie dans un instant.</div>' : "";
  var action = SECOURS ? ' method="GET" action="' + esc(SECOURS.exec || "") + '" target="_top"' : "";
  ecran('<div class="login"><h1>' + (esc(FEST.nom) || "B&eacute;n&eacute;voles") + '</h1>'
    + '<p>Entre le code personnel re&ccedil;u par mail.</p>' + err
    + '<form id="lf"' + action + '><input type="text" name="token" id="tok" placeholder="ex : MAR-CAM-7KQ4HX2P" autocomplete="off" autocapitalize="characters">'
    + '<button type="submit">Voir mon planning</button></form></div>');
  var f = gid("lf");
  if (!SECOURS) f.addEventListener("submit", function (ev) {
    ev.preventDefault();
    var v = gid("tok").value.trim();
    if (!v) return;
    S.t = v;
    var m = lireMemo(); m.t = v; m.donnees = null; ecrireMemo(m);
    demarrer();
  });
}

// ── Mise en place de l'application ───────────────────────────────────
function installer(rep) {
  D = echapperTout(rep.D || {});
  D.benevoles = D.benevoles || []; D.alertes = D.alertes || []; D.presences = D.presences || []; D.couleurs = D.couleurs || {};
  P = echapperTout(rep.P || {});
  CT = echapperTout(rep.CT || {});
  FEST = echapperTout(rep.fest || {});
  ROLE = rep.role || "Benevole";
  if (ROLE !== "Admin" && ROLE !== "Respo") ROLE = "Benevole";
  var navItems = ROLE === "Admin"
    ? [["dash", "Dashboard"], ["terrain", "Terrain"], ["mission", "Mission"], ["creneau", "Cr&eacute;neau"], ["alertes", "Alertes"], ["equipe", "Respo &#10003;"]]
    : ROLE === "Respo" ? [["planning", "Mon planning"], ["equipe", "Mon &eacute;quipe"]]
    : [["planning", "Mon planning"]];
  var sub = ROLE === "Admin" ? "Admin - Acc&egrave;s complet"
    : ROLE === "Respo" ? (P.prenom || "") + " - Respo " + (P.mission || "")
    : (P.prenom || "") + " - B&eacute;n&eacute;vole";
  document.title = desc(FEST.nom || "") + " - B\u00e9n\u00e9voles";
  gid("hd").style.display = "";
  si("hd-t", (FEST.nom || "") + " &middot; B&eacute;n&eacute;voles");
  si("hd-s", sub);
  si("hd-b", ROLE === "Benevole" ? "B&eacute;n&eacute;vole" : ROLE);
  si("nav", navItems.map(function (x, i) {
    return '<button class="nb' + (i === 0 ? " on" : "") + '" id="nb-' + x[0] + '" data-v="' + x[0] + '">' + x[1] + "</button>";
  }).join(""));
  if (!gid("p-planning")) {
    si("corps", ["planning", "equipe", "dash", "terrain", "mission", "creneau", "alertes"]
      .map(function (v) { return '<div id="p-' + v + '" class="pg"></div>'; }).join(""));
  }
  if (!S.vue) S.vue = ROLE === "Admin" ? "dash" : "planning";
  try { V(S.vue); }
  catch (e) { si("p-planning", '<div class="card"><p style="color:#993C1D">Affichage impossible : ' + esc(e.message) + "</p></div>"); }
  afficherEtat();
}
function afficherEtat() {
  var e = gid("etat");
  if (!e) return;
  if (SECOURS) { e.textContent = ""; return; }
  if (S.demo) {
    e.className = "etat demo";
    e.innerHTML = "D&Eacute;MO &middot; donn&eacute;es fictives &middot; voir comme : "
      + [["benevole", "B&eacute;n&eacute;vole"], ["respo", "Respo"], ["admin", "Admin"]].map(function (r) {
        return '<button class="demo-r' + (r[0] === S.demo ? " on" : "") + '" data-demo="' + r[0] + '">' + r[1] + "</button>";
      }).join("");
    return;
  }
  e.className = "etat" + (S.horsLigne ? " hors" : "");
  e.textContent = S.majLe
    ? (S.horsLigne ? "Hors connexion - donn\u00e9es de " : "\u00c0 jour \u00e0 ") + heure(S.majLe)
    : "";
}

function demarrer() {
  if (SECOURS) {
    if (SECOURS.ok) { S.majLe = Date.now(); installer(SECOURS); }
    else ecranCode(SECOURS.error === "sans_code" ? "" : SECOURS.error);
    return;
  }
  var memo = lireLien();
  if (S.demo) { demarrerDemo(); return; }
  if (!S.api) { ecranSansLien(!!S.t); return; }
  if (!S.t) { ecranCode(""); return; }
  // 1) Tout de suite : le dernier planning recu, garde sur le telephone
  if (memo.donnees && memo.donnees.ok) { S.majLe = memo.le || 0; S.horsLigne = true; installer(memo.donnees); }
  else attente();
  // 2) Puis la version a jour
  rafraichir(true);
}

// ── Demo : donnees fictives (demo.json), rien n'est envoye ni garde ──
var DEMO = null;
function changerVueDemo(role) {
  if (!DEMO || !DEMO[role] || role === S.demo) return;
  S.demo = role; S.vue = ""; _PS = {};
  try { history.replaceState(null, "", location.pathname + location.search + "#demo=" + role); } catch (e) {}
  installer(DEMO[role]);
}
function demarrerDemo() {
  attente();
  fetch("demo.json", { cache: "no-store" })
    .then(function (r) { return r.json(); })
    .then(function (d) {
      DEMO = d;
      if (!d[S.demo]) { ecranSansLien(false); return; }
      S.majLe = Date.now();
      installer(d[S.demo]);
    })
    .catch(function () { ecranSansLien(false); });
}

function rafraichir(premiere) {
  if (S.demo) { toast("D\u00e9mo : donn\u00e9es fictives"); return; }
  if (SECOURS) { toast("Recharge la page pour mettre \u00e0 jour"); return; }
  charger(function (r) {
    if (r.ok) {
      S.horsLigne = false; S.majLe = Date.now();
      var m = lireMemo(); m.donnees = r; m.le = S.majLe; ecrireMemo(m);
      installer(r);
      return;
    }
    if (r.error === "code_inconnu") {
      var m2 = lireMemo(); m2.t = ""; m2.donnees = null; ecrireMemo(m2); S.t = "";
      ecranCode("code_inconnu");
      return;
    }
    S.horsLigne = true;
    if (gid("p-planning")) { afficherEtat(); if (!premiere) toast("Pas de connexion", false); }
    else ecranCode("reseau");
  });
}

function deconnecter() {
  if (S.demo) { S.demo = ""; S.vue = ""; location.hash = ""; ecranSansLien(false); return; }
  if (SECOURS) { window.top.location.href = SECOURS.exec || "/"; return; }
  var m = lireMemo(); m.t = ""; m.donnees = null; ecrireMemo(m);
  S.t = ""; S.vue = "";
  ecranCode("");
}

// ── Navigation ───────────────────────────────────────────────────────
document.addEventListener("click", function (ev) {
  var nb = ev.target.closest("[data-v]"); if (nb) V(nb.dataset.v);
  var bn = ev.target.closest("[data-ben]"); if (bn) showBen(bn.dataset.ben);
  var pp = ev.target.closest("[data-pres]");
  if (pp) { var d = pp.dataset; sP(d.pres, d.bid, d.nom, d.mis, d.sit, d.cr, d.ok === "1"); }
  var dm = ev.target.closest("[data-demo]"); if (dm) changerVueDemo(dm.dataset.demo);
  if (ev.target.closest("#hd-lo")) deconnecter();
  if (ev.target.closest("#hd-maj")) { toast("Mise \u00e0 jour\u2026"); rafraichir(false); }
});
// Nouveau lien ouvert dans le meme onglet (ex. : autre role de demo)
window.addEventListener("hashchange", function () { if (location.hash) location.reload(); });
// Retour dans l'appli apres un moment : on remet a jour
document.addEventListener("visibilitychange", function () {
  if (!document.hidden && !SECOURS && !S.demo && S.t && S.api && Date.now() - S.majLe > 60000) rafraichir(true);
});

function V(v) {
  S.vue = v;
  document.querySelectorAll(".pg").forEach(function (p) { p.classList.remove("on"); });
  document.querySelectorAll(".nb").forEach(function (b) { b.classList.remove("on"); });
  var ep = gid("p-" + v); if (ep) ep.classList.add("on");
  var eb = gid("nb-" + v); if (eb) eb.classList.add("on");
  window.scrollTo(0, 0);
  var fns = { planning: rPlan, equipe: function () { rEq(""); }, dash: rDash,
    terrain: function () { rTerrain("", ""); }, mission: function () { rMission(""); },
    creneau: function () { rCreneau(""); }, alertes: rAlertes };
  if (fns[v]) fns[v]();
}

// ── Ecrans (repris de la webapp Apps Script) ─────────────────────────
function conf() { return D.benevoles.filter(function (b) { return b.statut === "Confirm\u00e9" || b.statut === "En attente" || b.statut === "Nouveau"; }); }
function avS(m) {
  var s = (m || "").toLowerCase();
  if (s.indexOf("bar") !== -1) return "background:#1e3a5f;color:#93c5fd";
  if (s.indexOf("curit") !== -1) return "background:#7f1d1d;color:#fca5a5";
  if (s.indexOf("safe") !== -1) return "background:#1e3a8a;color:#93c5fd";
  if (s.indexOf("bill") !== -1) return "background:#14532d;color:#86efac";
  if (s.indexOf("mont") !== -1) return "background:#44403c;color:#d6d3d1";
  if (s.indexOf("run") !== -1 || s.indexOf("logis") !== -1) return "background:#4c1d95;color:#c4b5fd";
  if (s.indexOf("accueil") !== -1) return "background:#1c4966;color:#7dd3fc";
  if (s.indexOf("comm") !== -1 || s.indexOf("photo") !== -1) return "background:#5b21b6;color:#c4b5fd";
  if (s.indexOf("tech") !== -1) return "background:#44403c;color:#d6d3d1";
  return "background:#EEEDFE;color:#3D2E8C";
}
function chip(c) {
  if (c.indexOf("Nuit") !== -1) return '<span class="cn">' + c + "</span>";
  if (c.indexOf("Soir") !== -1) return '<span class="cs">' + c + "</span>";
  if (c.indexOf("AM") !== -1) return '<span class="ca">' + c + "</span>";
  return '<span class="cm">' + c + "</span>";
}
function mEmoji(m) {
  var s = (m || "").toLowerCase();
  if (s.indexOf("bar") !== -1) return "\ud83c\udf79";
  if (s.indexOf("bill") !== -1) return "\ud83c\udfab";
  if (s.indexOf("curit") !== -1 || s.indexOf("safe") !== -1) return "\ud83d\udee1\ufe0f";
  if (s.indexOf("accueil") !== -1) return "\ud83d\udc4b";
  if (s.indexOf("tech") !== -1) return "\ud83c\udf9b\ufe0f";
  if (s.indexOf("mont") !== -1) return "\ud83d\udd27";
  if (s.indexOf("comm") !== -1 || s.indexOf("photo") !== -1) return "\ud83d\udcf8";
  if (s.indexOf("logis") !== -1 || s.indexOf("run") !== -1) return "\ud83d\ude9a";
  if (s.indexOf("resta") !== -1) return "\ud83c\udf7d\ufe0f";
  if (s.indexOf("deco") !== -1) return "\ud83c\udfa8";
  if (s.indexOf("stand") !== -1) return "\ud83c\udfd5\ufe0f";
  return "\u2b50";
}
function hexToRgba(hex, a) {
  hex = (hex || "").replace("#", "");
  if (hex.length === 3) hex = hex.split("").map(function (c) { return c + c; }).join("");
  if (!/^[0-9a-fA-F]{6}$/.test(hex)) return "rgba(61,46,140," + a + ")";
  return "rgba(" + parseInt(hex.substring(0, 2), 16) + "," + parseInt(hex.substring(2, 4), 16) + "," + parseInt(hex.substring(4, 6), 16) + "," + a + ")";
}
function mCouleur(m) {
  var c = (D.couleurs && D.couleurs[m]) || "";
  return /^#[0-9a-fA-F]{3}([0-9a-fA-F]{3})?$/.test(c) ? c : "#3D2E8C";
}
function pied(t) { return "<footer>HUB B&eacute;n&eacute;voles" + (t ? " &middot; " + t : "") + "</footer>"; }

function renderCreneauxGroupes(affs) {
  if (!Array.isArray(affs) || !affs.length) return '<em style="color:#999">Aucun cr&eacute;neau assign&eacute; pour le moment \ud83d\ude34</em>';
  var byJour = {}, ordre = [];
  affs.forEach(function (a) { if (!byJour[a.jour]) { byJour[a.jour] = []; ordre.push(a.jour); } byJour[a.jour].push(a); });
  return ordre.map(function (jour) {
    var items = byJour[jour].map(function (a) {
      var col = mCouleur(a.mission);
      return '<div style="display:flex;align-items:center;gap:10px;padding:9px 10px;border-radius:9px;margin-bottom:6px;border-left:4px solid ' + col + ";background:" + hexToRgba(col, 0.08) + '">'
        + '<div style="font-size:18px;line-height:1;width:32px;height:32px;border-radius:50%;display:flex;align-items:center;justify-content:center;flex-shrink:0;background:' + hexToRgba(col, 0.18) + '">' + mEmoji(a.mission) + "</div>"
        + '<div style="flex:1;min-width:0">'
        + '<div style="font-weight:700;font-size:12px;color:#1a1a2e;letter-spacing:.2px">' + a.creneau + "</div>"
        + '<div style="display:inline-block;font-size:10px;font-weight:700;color:#1a1a2e;margin-top:3px;padding:2px 7px;border-radius:10px;background:' + hexToRgba(col, 0.35) + '">' + a.mission + "</div>"
        + "</div></div>";
    }).join("");
    return '<div style="margin-bottom:12px">'
      + '<div style="font-size:10px;font-weight:700;color:#3D2E8C;text-transform:uppercase;letter-spacing:.5px;margin-bottom:6px">\ud83d\udcc5 ' + jour + "</div>"
      + items + "</div>";
  }).join("");
}

function rPlan() {
  if (!P.benId) { si("p-planning", "<div class='sep'></div><div class='card'><p style='color:#888'>Vue admin.</p></div>"); return; }
  var bc = P.statut === "Confirm\u00e9" ? "bg" : P.statut === "En attente" ? "ba" : "bgr";
  var crs = renderCreneauxGroupes(P.affectations);
  var pres = D.presences.filter(function (p) { return p.id === P.benId; });
  var presH = pres.length ? '<div class="card"><h2>Pr&eacute;sences</h2>' + pres.map(function (p) { return '<div class="row"><span class="lbl">' + p.creneau + '</span><span class="val">' + p.statut + "</span></div>"; }).join("") + "</div>" : "";
  var respoH = ROLE === "Respo" ? '<div class="ib">Responsable de <strong>' + P.mission + '</strong> <button class="nb" data-v="equipe" style="background:none;border:none;color:#3D2E8C;font-weight:700;cursor:pointer;font-size:11px">Mon &eacute;quipe &rarr;</button></div>' : "";
  var attH = P.statut === "En attente" ? '<div class="al-a" style="margin-bottom:8px"><strong>Planning en cours de validation</strong></div>' : "";
  var h = "<div class='sep'></div>" + respoH + attH
    + '<div class="card">'
    + '<div style="display:flex;align-items:center;gap:12px;margin-bottom:12px">'
    + '<div class="av" style="width:44px;height:44px;font-size:14px;' + avS(P.mission) + '">' + ini(P.prenom, P.nom) + "</div>"
    + '<div><div style="font-size:16px;font-weight:700">' + P.prenom + " " + P.nom + "</div>"
    + '<span class="bdg ' + bc + '">' + P.statut + "</span>"
    + (ROLE === "Respo" ? '<span class="bdg rb" style="margin-left:4px">Respo</span>' : "") + "</div></div>"
    + '<div class="row"><span class="lbl">Mission</span><span class="val">' + (P.mission || "A confirmer") + "</span></div>"
    + '<div class="row"><span class="lbl">Site</span><span class="val">' + (P.site || "&mdash;") + "</span></div>"
    + '<div class="row"><span class="lbl">T&eacute;l.</span><span class="val"><a href="tel:' + P.tel + '">' + P.tel + "</a></span></div>"
    + (P.regime && P.regime.indexOf("Omnivore") === -1 ? '<div class="row"><span class="lbl">R&eacute;gime</span><span class="val">' + P.regime.substring(0, 30) + "</span></div>" : "") + "</div>"
    + '<div class="card"><h2>\ud83d\uddd3\ufe0f Mes cr&eacute;neaux</h2><div style="padding:4px 0">' + crs + "</div></div>"
    + presH
    + '<div class="card"><h2>Contact</h2>'
    + '<div class="row"><span class="lbl">R&eacute;f&eacute;rent</span><span class="val">' + (CT.nom || "&mdash;") + "</span></div>"
    + '<div class="row"><span class="lbl">T&eacute;l.</span><span class="val"><a href="tel:' + (CT.tel || "") + '">' + (CT.tel || "&mdash;") + "</a></span></div>"
    + '<div class="row"><span class="lbl">Email</span><span class="val" style="font-size:10px"><a href="mailto:' + (CT.email || "") + '">' + (CT.email || "&mdash;") + "</a></span></div></div>"
    + pied();
  si("p-planning", h);
}

function hk(c) { var mm = /^(\d+)h/.exec(c); var h = mm ? parseInt(mm[1], 10) : 0; return h < 6 ? h + 24 : h; }

function rEq(curM) {
  curM = curM || (ROLE === "Respo" ? P.mission : "") || "";
  var missions = [];
  conf().forEach(function (b) { (b.affectations || []).forEach(function (a) { if (a.mission && missions.indexOf(a.mission) < 0) missions.push(a.mission); }); });
  missions.sort();
  var mSel = ROLE === "Admin" ? '<select id="eq-m"><option value="">--- Mission ---</option>' + missions.map(function (x) { return '<option value="' + x + '" ' + (x === curM ? "selected" : "") + ">" + x + "</option>"; }).join("") + "</select>" : "";
  if (!curM) {
    si("p-equipe", "<div class='sep'></div>" + mSel + '<p style="color:#888;padding:20px;text-align:center">S&eacute;lectionne une mission</p>');
    var sm = gid("eq-m"); if (sm) sm.addEventListener("change", function () { rEq(this.value); });
    return;
  }
  var team = conf().filter(function (b) { return Array.isArray(b.affectations) && b.affectations.some(function (a) { return a.mission === curM; }); });
  var byJour = {}, ordre = [];
  team.forEach(function (b) {
    (b.affectations || []).filter(function (a) { return a.mission === curM; }).forEach(function (a) {
      if (!byJour[a.jour]) { byJour[a.jour] = []; ordre.push(a.jour); }
      var entry = byJour[a.jour].filter(function (e) { return e.b.id === b.id; })[0];
      if (!entry) { entry = { b: b, creneaux: [] }; byJour[a.jour].push(entry); }
      entry.creneaux.push(a.creneau);
    });
  });
  var DAYORD = ["lun", "mar", "mer", "jeu", "ven", "sam", "dim"];
  function jk(j) { var jl = (j || "").toLowerCase(); for (var i = 0; i < DAYORD.length; i++) { if (jl.indexOf(DAYORD[i]) === 0) return i; } return 99; }
  ordre.sort(function (a, b) { return jk(a) - jk(b); });
  // Pointages deja faits (cle : benevole|jour), puis ceux de cette visite
  var pm = {};
  D.presences.filter(function (p) { return p.mission === curM; }).forEach(function (p) { pm[p.id + "|" + p.creneau] = p.statut.indexOf("Present") !== -1; });
  Object.keys(_PS).forEach(function (k) { pm[k] = _PS[k]; });
  var totalPers = 0, totalDone = 0;
  var joursH = ordre.map(function (jour) {
    var membres = byJour[jour].slice().sort(function (x, y) {
      return Math.min.apply(null, x.creneaux.map(hk)) - Math.min.apply(null, y.creneaux.map(hk));
    });
    var lignes = membres.map(function (m) {
      var b = m.b; var key = b.id + "|" + jour; var p = pm[key]; totalPers++; if (pm.hasOwnProperty(key)) totalDone++;
      var bg = p === true ? "#E1F5EE" : p === false ? "#FAECE7" : "#F5F4F0";
      var crChips = m.creneaux.slice().sort(function (x, y) { return hk(x) - hk(y); }).map(function (c) { return '<span class="cm" style="margin:2px 4px 2px 0">' + c + "</span>"; }).join("");
      var rid = b.id + "_" + jour.replace(/[^A-Za-z0-9]/g, "");
      var attrs = ' data-pres="' + rid + '" data-bid="' + b.id + '" data-nom="' + b.prenom + " " + b.nom + '" data-mis="' + curM + '" data-sit="' + (b.site || "") + '" data-cr="' + jour + '"';
      return '<div style="background:' + bg + ';padding:8px;border-radius:6px;margin-bottom:5px" id="rp_' + rid + '">'
        + '<div style="display:flex;align-items:center;gap:9px;margin-bottom:5px">'
        + '<div class="av" style="width:30px;height:30px;font-size:10px;' + avS(curM) + '">' + ini(b.prenom, b.nom) + "</div>"
        + '<div style="flex:1"><div class="pn">' + b.prenom + " " + b.nom + "</div>"
        + '<div class="ps"><a href="tel:' + b.tel + '" style="color:#3D2E8C">' + b.tel + "</a></div></div>"
        + '<button class="bp ' + (p === true ? "on" : "") + '"' + attrs + ' data-ok="1">&#10003;</button>'
        + '<button class="ba2 ' + (p === false ? "on" : "") + '"' + attrs + ' data-ok="0">&#10005;</button>'
        + "</div>"
        + '<div style="padding-left:39px">' + crChips + "</div>"
        + "</div>";
    }).join("") || '<p style="color:#888;font-size:12px;padding:8px;text-align:center">Aucun b&eacute;n&eacute;vole</p>';
    return '<details class="jourdrawer" style="margin-bottom:8px;border:.5px solid #E0DDD5;border-radius:8px;overflow:hidden;background:#fff">'
      + '<summary style="padding:10px 12px;background:#2D1F7A;color:#fff;font-weight:700;font-size:12px;display:flex;justify-content:space-between;align-items:center">'
      + "<span>\ud83d\udcc5 " + jour + "</span>"
      + '<span style="opacity:.85;font-weight:600">' + membres.length + " pers.</span>"
      + "</summary>"
      + '<div style="padding:8px">' + lignes + "</div>"
      + "</details>";
  }).join("") || '<p style="color:#888;font-size:12px;padding:20px;text-align:center">Aucun cr&eacute;neau sur cette mission</p>';
  si("p-equipe", "<div class='sep'></div>" + mSel
    + '<div class="card"><div style="display:flex;justify-content:space-between;align-items:baseline">'
    + '<span style="font-size:10px;font-weight:700;color:#3D2E8C;text-transform:uppercase;letter-spacing:.4px">' + curM + "</span>"
    + '<span style="font-size:10px;color:#888">' + totalDone + "/" + totalPers + " point&eacute;s</span></div></div>"
    + joursH
    + pied("Respo"));
  var sm2 = gid("eq-m"); if (sm2) sm2.addEventListener("change", function () { rEq(this.value); });
}

// Pointage d'un benevole pour un jour. Les valeurs arrivent des
// attributs data-*, que le navigateur rend deja en texte brut.
function sP(rid, benId, nom, mis, site, jour, present) {
  var eId = esc(benId), eJour = esc(jour);
  _PS[eId + "|" + eJour] = present;
  var row = gid("rp_" + rid);
  if (row) {
    row.style.background = present ? "#E1F5EE" : "#FAECE7";
    var btns = row.querySelectorAll("button");
    if (btns[0]) btns[0].className = "bp" + (present ? " on" : "");
    if (btns[1]) btns[1].className = "ba2" + (!present ? " on" : "");
  }
  toast(present ? "Pr\u00e9sence confirm\u00e9e" : "Absence enregistr\u00e9e", present);
  postData({ action: "recordPresence", benId: benId, nom: nom, mission: mis, site: site, creneau: jour, present: present },
    function (r) {
      if (!r.ok) { toast(r.error === "interdit" ? "Pointage refus\u00e9" : "Pas enregistr\u00e9 : r\u00e9essaie", false); return; }
      D.presences = D.presences.filter(function (p) { return !(p.id === eId && p.creneau === eJour); });
      D.presences.push({ id: eId, nom: esc(nom), mission: esc(mis), site: esc(site), creneau: eJour, statut: present ? "Present" : "Absent" });
    });
}

function rDash() {
  var bens = D.benevoles, c = conf();
  var att = bens.filter(function (b) { return b.statut === "En attente"; });
  var crit = D.alertes.filter(function (a) { return a.prio.indexOf("CRITIQUE") !== -1; });
  var pP = D.presences.filter(function (p) { return p.statut.indexOf("Present") !== -1; }).length;
  var pA = D.presences.filter(function (p) { return p.statut.indexOf("Absent") !== -1; }).length;
  var nconf = c.filter(function (b) { return b.statut === "Confirm\u00e9"; }).length;
  var reg = {};
  c.forEach(function (b) { if (b.regime && b.regime.indexOf("Omnivore") === -1) reg[b.regime.substring(0, 25)] = (reg[b.regime.substring(0, 25)] || 0) + 1; });
  var regH = Object.keys(reg).length ? Object.keys(reg).map(function (r) { return '<div class="row"><span class="lbl">' + r + '</span><span class="val">' + reg[r] + " pers.</span></div>"; }).join("") : '<p style="color:#888;font-size:12px;padding:8px 0">Tous omnivores</p>';
  var alH = D.alertes.length ? D.alertes.slice(0, 4).map(alerteHtml.bind(null, true)).join("") : '<p style="color:#888;font-size:12px;padding:8px 0;text-align:center">Aucune alerte</p>';
  var presH = D.presences.length ? '<div class="card"><h2>Pr&eacute;sences terrain</h2><div class="g2" style="margin:0"><div style="text-align:center;padding:8px;background:#E1F5EE;border-radius:8px"><div style="font-size:18px;font-weight:700;color:#0F6E56">' + pP + '</div><div style="font-size:10px;color:#0F6E56">Pr&eacute;sents</div></div><div style="text-align:center;padding:8px;background:#FAECE7;border-radius:8px"><div style="font-size:18px;font-weight:700;color:#712B13">' + pA + '</div><div style="font-size:10px;color:#712B13">Absents</div></div></div></div>' : "";
  var bq = "border-radius:8px;padding:10px;font-size:11px;font-weight:700;cursor:pointer;width:100%;";
  var h = "<div class='sep'></div>"
    + (crit.length ? '<div class="al-c" style="margin-bottom:8px"><div class="al-lb" style="color:#FF3417">' + crit.length + " alerte(s) critique(s)</div></div>" : "")
    + '<div class="g2">'
    + '<div class="stat"><div class="sn" style="color:#0F6E56">' + nconf + '</div><div class="sl">Confirm&eacute;s</div></div>'
    + '<div class="stat"><div class="sn" style="color:#BA7517">' + att.length + '</div><div class="sl">En attente</div></div>'
    + '<div class="stat"><div class="sn" style="color:#993C1D">' + crit.length + '</div><div class="sl">Alertes</div></div>'
    + '<div class="stat"><div class="sn" style="color:#3D2E8C">' + bens.length + '</div><div class="sl">Total</div></div></div>'
    + presH
    + '<div class="card"><h2>Alertes</h2>' + alH + "</div>"
    + '<div class="card"><h2>R&eacute;gimes sp&eacute;ciaux</h2>' + regH + "</div>"
    + '<div class="card"><h2>Acc&egrave;s rapides</h2><div class="g2" style="margin:0">'
    + '<button class="nb" data-v="terrain" style="background:#EEEDFE;border:.5px solid #AFA9EC;color:#3D2E8C;' + bq + '">Terrain</button>'
    + '<button class="nb" data-v="mission" style="background:#EEEDFE;border:.5px solid #AFA9EC;color:#3D2E8C;' + bq + '">Mission</button>'
    + '<button class="nb" data-v="alertes" style="background:#EEEDFE;border:.5px solid #AFA9EC;color:#3D2E8C;' + bq + '">Alertes</button>'
    + '<button class="nb" data-v="equipe" style="background:#E1F5EE;border:.5px solid #5DCAA5;color:#0F6E56;' + bq + '">Respo &#10003;</button>'
    + "</div></div>" + pied();
  si("p-dash", h);
}

function alerteHtml(court, a) {
  var critique = a.prio.indexOf("CRITIQUE") !== -1;
  return '<div class="' + (critique ? "al-c" : "al-a") + '"><div class="al-lb" style="color:' + (critique ? "#FF3417" : "#854F0B") + '">'
    + (critique ? "CRITIQUE" : "ATTENTION") + (court ? "" : " &middot; " + a.type) + "</div>"
    + '<div style="color:#374151;font-size:11px;margin-top:2px">' + (court ? a.desc.substring(0, 90) : a.desc) + "</div>"
    + (!court && a.action ? '<div style="font-size:10px;color:#6b7280;margin-top:4px">&rarr; ' + a.action + "</div>" : "")
    + "</div>";
}

function personne(b, m, pad) {
  return '<div class="person" style="padding:' + pad + ';cursor:pointer" data-ben="' + b.id + '">'
    + '<div class="av" style="width:30px;height:30px;font-size:9px;' + avS(m) + '">' + ini(b.prenom, b.nom) + "</div>"
    + '<div style="flex:1"><div class="pn">' + b.prenom + " " + b.nom + (b.statut === "En attente" ? ' <span class="bdg ba" style="font-size:8px">Att.</span>' : "") + "</div>"
    + '<div class="ps">' + b.site + "</div></div>"
    + '<a href="tel:' + b.tel + '" style="font-size:11px;font-weight:600;color:#3D2E8C" onclick="event.stopPropagation()">' + b.tel + "</a></div>";
}

function rTerrain(site, q) {
  site = site || ""; var qb = q || ""; q = desc(qb).toLowerCase();
  var data = conf().filter(function (b) { return (!site || b.site === site) && (!q || desc(b.prenom + " " + b.nom + " " + (b.mission || "")).toLowerCase().indexOf(q) !== -1); });
  var listH = data.length ? data.map(function (b) {
    var rc = b.role === "Respo" ? '<span class="bdg rb" style="margin-left:4px;font-size:8px">R</span>' : "";
    var sc = b.statut === "En attente" ? '<span class="bdg ba" style="margin-left:4px;font-size:8px">Att.</span>' : "";
    return '<div class="person" data-ben="' + b.id + '" style="cursor:pointer">'
      + '<div class="av" style="width:34px;height:34px;font-size:11px;' + avS(b.mission) + '">' + ini(b.prenom, b.nom) + "</div>"
      + '<div style="flex:1;min-width:0"><div class="pn">' + b.prenom + " " + b.nom + rc + sc + "</div>"
      + '<div class="ps">' + (b.mission || "&mdash;") + " &middot; " + (b.site || "&mdash;") + "</div>"
      + (b.creneaux.length ? '<div style="margin-top:3px">' + b.creneaux.map(chip).join("") + "</div>" : "") + "</div>"
      + '<a href="tel:' + b.tel + '" style="font-size:11px;font-weight:600;flex-shrink:0;color:#3D2E8C" onclick="event.stopPropagation()">' + b.tel + "</a></div>";
  }).join("") : '<p style="color:#888;font-size:12px;padding:12px 0;text-align:center">Aucun b&eacute;n&eacute;vole</p>';
  si("p-terrain", "<div class='sep'></div>"
    + '<select id="t-s"><option value="">Tous (' + conf().length + ")</option>"
    + conf().map(function (b) { return b.site; }).filter(function (s, i, a) { return s && a.indexOf(s) === i; }).sort().map(function (s) { return '<option value="' + s + '" ' + (site === s ? "selected" : "") + ">" + s + "</option>"; }).join("") + "</select>"
    + '<input type="search" id="t-q" placeholder="Chercher nom, mission..." value="' + esc(desc(qb)) + '">'
    + '<div class="card">' + listH + "</div>" + pied());
  var st = gid("t-s"); if (st) st.addEventListener("change", function () { rTerrain(this.value, gid("t-q").value); });
  var sq = gid("t-q");
  if (sq) {
    sq.addEventListener("input", function () { rTerrain(gid("t-s").value, esc(this.value)); var n = gid("t-q"); n.focus(); n.setSelectionRange(n.value.length, n.value.length); });
  }
}

function rMission(curM) {
  curM = curM || "";
  var missions = [];
  conf().forEach(function (b) { if (b.mission && missions.indexOf(b.mission) < 0) missions.push(b.mission); });
  missions.sort();
  var opts = '<option value="">--- Mission ---</option>' + missions.map(function (x) { return '<option value="' + x + '" ' + (x === curM ? "selected" : "") + ">" + x + "</option>"; }).join("");
  var ct = '<p style="color:#888;font-size:12px;padding:20px 0;text-align:center">S&eacute;lectionne une mission</p>';
  if (curM) {
    var team = conf().filter(function (b) { return b.mission === curM; });
    var byCr = {};
    team.forEach(function (b) { b.creneaux.forEach(function (cr) { if (!byCr[cr]) byCr[cr] = []; byCr[cr].push(b); }); });
    var crH = Object.keys(byCr).sort().map(function (cr) {
      var bs = byCr[cr], n = bs.length;
      var bc = n >= 4 ? '<span class="ok">' + n + " OK</span>" : n >= 2 ? '<span class="lm">' + n + " Lim.</span>" : '<span class="ko">' + n + " !</span>";
      var pH = bs.map(function (b) { return personne(b, curM, "7px 12px"); }).join("");
      return '<div style="margin-bottom:8px"><div class="ch">' + cr + " " + bc + "</div><div class='mb'>" + pH + "</div></div>";
    }).join("");
    ct = '<div class="ib">' + curM + " &middot; " + team.length + " b&eacute;n&eacute;voles</div>" + crH;
  }
  si("p-mission", "<div class='sep'></div><select id='m-s'>" + opts + "</select>" + ct + pied());
  var ms = gid("m-s"); if (ms) ms.addEventListener("change", function () { rMission(this.value); });
}

function rCreneau(curJ) {
  curJ = curJ || "";
  var JJ = [["Lun", "Lundi"], ["Mar", "Mardi"], ["Mer", "Mercredi"], ["Jeu", "Jeudi"], ["Ven", "Vendredi"], ["Sam", "Samedi"], ["Dim", "Dimanche"]];
  var opts = '<option value="">--- Jour ---</option>' + JJ.map(function (j) { return '<option value="' + j[0] + '" ' + (j[0] === curJ ? "selected" : "") + ">" + j[1] + "</option>"; }).join("");
  var ct = '<p style="color:#888;font-size:12px;padding:20px 0;text-align:center">S&eacute;lectionne un jour</p>';
  if (curJ) {
    var jFull = (JJ.filter(function (j) { return j[0] === curJ; })[0] || [curJ, curJ])[1];
    var byMcr = {};
    conf().forEach(function (b) {
      b.creneaux.filter(function (c) { return c.indexOf(curJ) !== -1; }).forEach(function (cr) {
        var k = (b.mission || "Non affect\u00e9") + "|" + cr;
        if (!byMcr[k]) byMcr[k] = { m: b.mission || "Non affect\u00e9", cr: cr, bens: [] };
        byMcr[k].bens.push(b);
      });
    });
    var total = Object.keys(byMcr).reduce(function (a, k) { return a + byMcr[k].bens.length; }, 0);
    var mis = {};
    Object.keys(byMcr).forEach(function (k) { var en = byMcr[k]; if (!mis[en.m]) mis[en.m] = { crs: [] }; mis[en.m].crs.push(en); });
    var dayH = Object.keys(mis).sort().map(function (m) {
      var crsH = mis[m].crs.sort(function (a, b) { return a.cr.localeCompare(b.cr); }).map(function (entry) {
        var n = entry.bens.length;
        var bc = n >= 4 ? '<span class="ok">' + n + "</span>" : n >= 2 ? '<span class="lm">' + n + "</span>" : '<span class="ko">' + n + "</span>";
        var pH = entry.bens.map(function (b) { return personne(b, m, "6px 12px"); }).join("");
        return '<div class="ch">' + entry.cr + " " + bc + "</div><div class='mb'>" + pH + "</div>";
      }).join("");
      return '<div style="margin-bottom:12px"><div class="mh">' + m + "</div>" + crsH + "</div>";
    }).join("");
    ct = '<div class="dh">' + jFull + " &middot; " + total + " b&eacute;n&eacute;voles</div>" + dayH;
  }
  si("p-creneau", "<div class='sep'></div><select id='c-s'>" + opts + "</select>" + ct + pied());
  var cs = gid("c-s"); if (cs) cs.addEventListener("change", function () { rCreneau(this.value); });
}

function rAlertes() {
  var alH = D.alertes.length ? D.alertes.map(alerteHtml.bind(null, false)).join("") : '<p style="color:#888;font-size:12px;padding:20px;text-align:center">Aucune alerte</p>';
  si("p-alertes", "<div class='sep'></div><div class='card'><h2>Alertes (" + D.alertes.length + ")</h2>" + alH + "</div>" + pied());
}

function showBen(id) {
  var b = D.benevoles.filter(function (x) { return x.id === id; })[0]; if (!b) return;
  var bc = b.statut === "Confirm\u00e9" ? "bg" : b.statut === "En attente" ? "ba" : "bgr";
  var crs = Array.isArray(b.creneaux) && b.creneaux.length ? b.creneaux.map(chip).join("") : '<em style="color:#999">Aucun cr&eacute;neau</em>';
  var curPg = document.querySelector(".pg.on"); var prev = curPg ? curPg.id.replace("p-", "") : "dash";
  document.querySelectorAll(".pg").forEach(function (p) { p.classList.remove("on"); });
  document.querySelectorAll(".nb").forEach(function (nb) { nb.classList.remove("on"); });
  var h = "<div class='sep'></div>"
    + '<button class="nb" data-v="' + prev + '" style="background:none;border:none;color:#3D2E8C;font-weight:700;cursor:pointer;margin-bottom:10px;display:block;font-size:11px">&larr; Retour</button>'
    + '<div class="card">'
    + '<div style="display:flex;align-items:center;gap:12px;margin-bottom:12px">'
    + '<div class="av" style="width:44px;height:44px;font-size:14px;' + avS(b.mission) + '">' + ini(b.prenom, b.nom) + "</div>"
    + '<div><div style="font-size:16px;font-weight:700">' + b.prenom + " " + b.nom + '</div><span class="bdg ' + bc + '">' + b.statut + "</span></div></div>"
    + '<div class="row"><span class="lbl">ID</span><span class="val" style="color:#999;font-size:10px">' + b.id + "</span></div>"
    + '<div class="row"><span class="lbl">Mission</span><span class="val">' + (b.mission || "&mdash;") + "</span></div>"
    + '<div class="row"><span class="lbl">Site</span><span class="val">' + (b.site || "&mdash;") + "</span></div>"
    + '<div class="row"><span class="lbl">T&eacute;l.</span><span class="val"><a href="tel:' + b.tel + '">' + b.tel + "</a></span></div>"
    + (String(b.mineur || "").toUpperCase().indexOf("OUI") !== -1 ? '<div class="row"><span class="lbl">Mineur</span><span class="val" style="color:#EF9F27">Oui &#9888;</span></div>' : "") + "</div>"
    + '<div class="card"><h2>Cr&eacute;neaux</h2><div style="padding:4px 0">' + crs + "</div></div>"
    + pied();
  var cible = ROLE === "Admin" ? "p-dash" : "p-equipe";
  si(cible, h); gid(cible).classList.add("on");
}

demarrer();
})();
