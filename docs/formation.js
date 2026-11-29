/* Onglet Formation : fiches pédagogiques des composants (navigateur + Node pour les fonctions pures). */
"use strict";
(function (root) {
  const MAX_COMPARE = 3;
  const num = (v, d) => (v == null ? "—" : Number(v).toLocaleString("fr-FR", { maximumFractionDigits: d == null ? 1 : d }));
  const eur = (v) => (v == null ? "—" : v.toLocaleString("fr-FR", { style: "currency", currency: "EUR" }));
  const usd = (v) => (v == null ? "—" : v.toLocaleString("fr-FR") + " $");
  const yes = (b) => (b == null ? "—" : b ? "oui" : "non");

  function normalizeText(s) {
    return String(s == null ? "" : s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
      .replace(/[^a-z0-9]+/g, " ").trim();
  }

  // ── calculs ────────────────────────────────────────────────────────────────
  const latencyNs = (cl, speed) => (cl && speed ? Math.round((cl * 2000 / speed) * 100) / 100 : null);
  const bandwidthGBs = (speed) => (speed ? Math.round(speed * 8 * 2 / 100) / 10 : null); // double canal, 64 bits par canal
  const PCIE_LANE_GBS = { "3.0": 0.985, "4.0": 1.969, "5.0": 3.938 };
  function pcieTable() {
    return Object.entries(PCIE_LANE_GBS).map(([gen, g]) =>
      ({ gen, x1: Math.round(g * 10) / 10, x4: Math.round(g * 4 * 10) / 10, x8: Math.round(g * 8 * 10) / 10, x16: Math.round(g * 16 * 10) / 10 }));
  }

  // Métriques classables par catégorie ; lower = plus petit est meilleur.
  const METRICS = {
    CPU: [{ key: "gaming", label: "Jeu", unit: "indice", get: (i) => i.perf && i.perf.gaming },
      { key: "mt", label: "Multithread", unit: "indice", get: (i) => i.perf && i.perf.mt }],
    GPU: [{ key: "raster", label: "Jeu 1440p", unit: "indice", get: (i) => i.perf && i.perf.raster }],
    RAM: [{ key: "latency", label: "Latence", unit: "ns", lower: true, get: (i) => latencyNs(i.cl, i.speed) },
      { key: "bandwidth", label: "Débit double canal", unit: "Go/s", get: (i) => bandwidthGBs(i.speed) }],
    SSD: [{ key: "read", label: "Lecture séquentielle", unit: "Mo/s", get: (i) => i.read }],
    COOL: [{ key: "cooling", label: "Refroidissement", unit: "indice", get: (i) => i.cooling }],
    MB: [], PSU: [],
  };
  const metricsFor = (cat) => METRICS[cat] || [];

  function ranks(items, metric) {
    const vals = items.map((i) => ({ id: i.id, v: metric.get(i) })).filter((x) => x.v != null);
    vals.sort((a, b) => (metric.lower ? a.v - b.v : b.v - a.v));
    const out = {};
    vals.forEach((x, n) => {
      const prev = n && vals[n - 1].v === x.v ? out[vals[n - 1].id].rank : n + 1; // ex aequo : même rang
      out[x.id] = { rank: prev, total: vals.length };
    });
    return out;
  }

  // Meilleur prix actuel parmi les annonces du catalogue de la veille (modèles canoniques).
  function livePrice(item, catalogItems) {
    if (!item.models || !item.models.length || !catalogItems) return null;
    const set = new Set(item.models);
    const hits = catalogItems.filter((c) => set.has(c.model) && typeof c.effective_eur === "number");
    if (!hits.length) return null;
    const best = (cond) => {
      const l = hits.filter((c) => c.condition === cond);
      if (!l.length) return null;
      const b = l.reduce((a, c) => (c.effective_eur < a.effective_eur ? c : a));
      return { eur: b.effective_eur, url: b.url, title: b.title, count: l.length };
    };
    const n = best("new"), u = best("used");
    const all = [n, u].filter(Boolean);
    return { new: n, used: u, min: Math.min(...all.map((x) => x.eur)), count: hits.length };
  }

  // Euros par point d'indice (prix neuf de préférence, sinon occasion).
  function valuePerPoint(item, price) {
    const m = metricsFor(item.cat)[0];
    if (!m || m.lower || !price) return null;
    const v = m.get(item), p = price.new ? price.new.eur : price.used ? price.used.eur : null;
    return v && p ? Math.round((p / v) * 100) / 100 : null;
  }

  function filterItems(items, q) {
    q = q || {};
    const words = normalizeText(q.text).split(" ").filter(Boolean);
    return items.filter((i) => (!q.cat || i.cat === q.cat) && (!q.brand || i.brand === q.brand) &&
      (!q.gen || i.gen === q.gen) && (!q.socket || i.socket === q.socket) &&
      words.every((w) => (" " + normalizeText([i.brand, i.name, i.family, i.gen, i.arch, i.chip, i.socket, i.tier].join(" ")) + " ").includes(w)));
  }

  function sortItems(items, key, prices) {
    const out = items.slice();
    const metric = (k) => metricsFor(out[0] && out[0].cat).find((m) => m.key === k);
    const last = (a, b, f) => { const x = f(a), y = f(b); return x == null ? (y == null ? 0 : 1) : y == null ? -1 : null; };
    const by = (f, desc) => (a, b) => { const l = last(a, b, f); return l != null ? l : (f(a) - f(b)) * (desc ? -1 : 1); };
    if (!key || key === "default") return out;
    if (key.startsWith("perf:")) { const m = metric(key.slice(5)); if (m) out.sort(by(m.get, !m.lower)); }
    else if (key === "msrp") out.sort(by((i) => i.msrp_usd, false));
    else if (key === "year") out.sort(by((i) => (i.year ? Number(String(i.year).replace("-", ".")) : null), true));
    else if (key === "name") out.sort((a, b) => a.name.localeCompare(b.name, "fr"));
    else if (key === "price") out.sort(by((i) => (prices[i.id] ? prices[i.id].min : null), false));
    else if (key === "value") out.sort(by((i) => valuePerPoint(i, prices[i.id]), false));
    return out;
  }

  // Concurrents avec l'écart de la première métrique.
  function rivals(item, byId) {
    const m = metricsFor(item.cat)[0];
    return (item.rivals || []).map((id) => byId[id]).filter(Boolean).map((r) => {
      const a = m && m.get(item), b = m && m.get(r);
      let diff = null;
      if (a && b) diff = Math.round(((m.lower ? a / b : b / a) - 1) * 100);
      return { item: r, diff };
    });
  }

  // Compatibilité déterministe tirée des fiches (socket, mémoire, alimentation, PCIe).
  function compat(item, all) {
    const out = [];
    if (item.cat === "CPU") {
      const chips = all.filter((c) => c.cat === "MB" && c.socket === item.socket);
      out.push({ label: "Socket " + item.socket, items: chips });
      if (item.ddr) out.push({ label: "Mémoire officielle : " + item.ddr });
      if (!item.igpu) out.push({ label: "Pas de graphique intégré : carte graphique obligatoire.", warn: true });
      if (item.socket === "AM5" && /^Ryzen 9000/.test(item.gen)) out.push({ label: "Sur carte série 600 (B650, X670…) : BIOS récent requis." });
      if (item.socket === "AM4" && /^Ryzen 5000/.test(item.gen)) out.push({ label: "Sur carte série 400 (B450, X470) : BIOS récent requis." });
      if (item.tdp_max_w) out.push({ label: "Puissance turbo maximale " + item.tdp_max_w + " W : prévoir un ventirad à la hauteur." });
    } else if (item.cat === "MB") {
      const cpus = all.filter((c) => c.cat === "CPU" && c.socket === item.socket)
        .sort((a, b) => (b.perf.gaming || 0) - (a.perf.gaming || 0));
      out.push({ label: "Processeurs " + item.socket + " répertoriés", items: cpus });
      out.push({ label: "Mémoire : " + item.ddr });
      if (item.bios) out.push({ label: item.bios });
    } else if (item.cat === "GPU") {
      if (item.psu_w) out.push({ label: "Alimentation conseillée par le fabricant : " + item.psu_w + " W." });
      if (item.power) out.push({ label: "Connecteur d'alimentation : " + item.power + "." });
      if (/x8/.test(item.pcie || "")) out.push({ label: "Interface PCIe " + item.pcie + " : sur une carte mère PCIe 3.0, perte de débit (sensible quand la VRAM sature).", warn: true });
      if (item.brand === "Intel") out.push({ label: "Resizable BAR à activer dans le BIOS (indispensable pour Arc).", warn: true });
      out.push({ label: "Longueur et épaisseur variables selon le fabricant : à vérifier face au boîtier." });
    } else if (item.cat === "RAM") {
      out.push({ label: "Plateformes : " + item.platforms });
      out.push({ label: item.gen === "DDR4" ? "Uniquement sur carte mère DDR4 (AM4, certaines LGA1700)." : "Uniquement sur carte mère DDR5 (AM5, LGA1851, certaines LGA1700)." });
      out.push({ label: "Profil " + item.profile + " à activer dans le BIOS." });
    } else if (item.cat === "SSD") {
      out.push({ label: /SATA/.test(item.iface) ? "Port SATA et câble d'alimentation SATA." : "Emplacement M.2 ; débit maximal seulement sur un M.2 " + item.gen + " (fonctionne aussi, plus lentement, sur une génération antérieure)." });
    } else if (item.cat === "COOL") {
      if (item.height_mm) out.push({ label: "Hauteur " + item.height_mm + " mm : à comparer au dégagement processeur du boîtier." });
      if (item.rad_mm) out.push({ label: "Radiateur " + item.rad_mm + " mm : emplacement " + item.type.replace("AIO ", "") + " requis dans le boîtier." });
      out.push({ label: "Sockets : " + item.sockets + "." });
    } else if (item.cat === "PSU") {
      out.push({ label: "Dimensionnement : processeur + carte graphique + 100 W, puis 20 % de marge (règle du configurateur)." });
    }
    return out;
  }

  // Une ligne de caractéristiques clés pour la liste.
  function summary(i) {
    switch (i.cat) {
      case "CPU": return (i.cores_detail ? i.cores_detail + " (" + i.cores + " cœurs)" : i.cores + " cœurs") + " / " + i.threads + " threads · " +
        num(i.boost_ghz) + " GHz · L3 " + (i.l3_mb == null ? "—" : i.l3_mb + " Mo") + " · " + i.tdp_w + " W · " + i.socket;
      case "GPU": return i.vram_gb + " Go " + i.mem + " " + i.bus_bit + " bits · " + i.tdp_w + " W · PCIe " + i.pcie;
      case "MB": return i.socket + " · " + i.ddr + " · overclocking processeur : " + yes(i.cpu_oc);
      case "RAM": return num(latencyNs(i.cl, i.speed), 2) + " ns · " + num(bandwidthGBs(i.speed)) + " Go/s en double canal · " + i.profile;
      case "SSD": return i.iface + " · " + num(i.read, 0) + " / " + num(i.write, 0) + " Mo/s · " + i.dram + " · " + i.nand;
      case "PSU": return i.eff + " · " + i.watts + (i.warranty_y ? " · garantie " + i.warranty_y + " ans" : "");
      case "COOL": return i.type + " · " + (i.height_mm ? i.height_mm + " mm" : i.rad_mm + " mm") + " · " + i.fans;
      default: return "";
    }
  }

  // Champs détaillés : [libellé, valeur].
  const FIELDS = {
    CPU: [["Marque", (i) => i.brand], ["Gamme", (i) => i.family], ["Génération", (i) => i.gen], ["Architecture", (i) => i.arch],
      ["Gravure", (i) => i.node], ["Socket", (i) => i.socket], ["Sortie", (i) => i.year],
      ["Cœurs", (i) => (i.cores_detail ? i.cores + " (" + i.cores_detail + ")" : i.cores)], ["Threads", (i) => i.threads],
      ["Fréquence de base", (i) => (i.base_ghz ? num(i.base_ghz) + " GHz" : "—")], ["Fréquence turbo", (i) => num(i.boost_ghz) + " GHz"],
      ["Cache L3", (i) => (i.l3_mb == null ? "—" : i.l3_mb + " Mo")],
      ["TDP / puissance de base", (i) => i.tdp_w + " W"], ["Puissance turbo maximale", (i) => (i.tdp_max_w ? i.tdp_max_w + " W" : "—")],
      ["Graphique intégré", (i) => i.igpu || "aucun"], ["Mémoire", (i) => i.ddr], ["PCIe", (i) => i.pcie],
      ["Prix de lancement", (i) => usd(i.msrp_usd)]],
    GPU: [["Marque", (i) => i.brand], ["Génération", (i) => i.gen], ["Architecture", (i) => i.arch], ["Puce", (i) => i.chip],
      ["Gravure", (i) => i.node], ["Sortie", (i) => i.year], ["Unités de calcul", (i) => i.units],
      ["VRAM", (i) => i.vram_gb + " Go " + i.mem], ["Bus mémoire", (i) => i.bus_bit + " bits"], ["Consommation (TGP)", (i) => i.tdp_w + " W"],
      ["Alimentation conseillée", (i) => (i.psu_w ? i.psu_w + " W" : "—")], ["Interface", (i) => "PCIe " + i.pcie],
      ["Connecteur", (i) => i.power], ["Définition visée", (i) => i.target], ["Technologies", (i) => i.tech], ["Prix de lancement", (i) => usd(i.msrp_usd)]],
    MB: [["Marque du chipset", (i) => i.brand], ["Génération", (i) => i.gen], ["Socket", (i) => i.socket], ["Sortie", (i) => i.year],
      ["Processeurs", (i) => i.cpus], ["Mémoire", (i) => i.ddr], ["PCIe carte graphique", (i) => i.pcie_gpu || "—"],
      ["PCIe M.2", (i) => i.pcie_m2 || "—"], ["Overclocking processeur", (i) => yes(i.cpu_oc)], ["Overclocking mémoire (XMP/EXPO)", (i) => yes(i.mem_oc)],
      ["USB4 / Thunderbolt", (i) => i.usb4]],
    RAM: [["Génération", (i) => i.gen], ["Fréquence", (i) => i.speed + " MT/s"], ["Latence CAS", (i) => "CL" + i.cl],
      ["Latence réelle", (i) => num(latencyNs(i.cl, i.speed), 2) + " ns"], ["Débit (double canal)", (i) => num(bandwidthGBs(i.speed)) + " Go/s"],
      ["Tension", (i) => num(i.volt, 2) + " V"], ["Profil", (i) => i.profile], ["Plateformes", (i) => i.platforms]],
    SSD: [["Marque", (i) => i.brand], ["Interface", (i) => i.iface], ["Sortie", (i) => i.year], ["Contrôleur", (i) => i.controller || "—"],
      ["Cache", (i) => i.dram], ["Mémoire flash", (i) => i.nand], ["Lecture séquentielle", (i) => num(i.read, 0) + " Mo/s"],
      ["Écriture séquentielle", (i) => num(i.write, 0) + " Mo/s"], ["Endurance (1 To)", (i) => (i.tbw_1to ? i.tbw_1to + " To écrits" : "—")],
      ["Garantie", (i) => (i.warranty_y ? i.warranty_y + " ans" : "—")]],
    PSU: [["Marque", (i) => i.brand], ["Rendement", (i) => i.eff], ["Norme", (i) => i.atx], ["Câbles", (i) => i.modular],
      ["Puissances", (i) => i.watts], ["Ventilateur", (i) => i.fan || "—"], ["Garantie", (i) => (i.warranty_y ? i.warranty_y + " ans" : "—")], ["Gamme depuis", (i) => i.year]],
    COOL: [["Marque", (i) => i.brand], ["Type", (i) => i.type], ["Hauteur", (i) => (i.height_mm ? i.height_mm + " mm" : "—")],
      ["Radiateur", (i) => (i.rad_mm ? i.rad_mm + " mm" : "—")], ["Ventilateurs", (i) => i.fans], ["Caloducs", (i) => i.heatpipes || "—"],
      ["Sockets", (i) => i.sockets], ["Prix indicatif", (i) => usd(i.msrp_usd)], ["Sortie", (i) => i.year]],
  };
  const FILTERS = { CPU: ["brand", "gen", "socket"], GPU: ["brand", "gen"], MB: ["brand", "socket"], RAM: ["gen"], SSD: ["gen", "brand"], PSU: ["brand"], COOL: ["gen", "brand"] };
  const FILTER_LABEL = { brand: "Marque", gen: "Génération", socket: "Socket" };

  // Routes : #formation, #formation/cpu, #formation/cpu/<id>, #formation/compare/<id>,<id>
  function parseRoute(hash) {
    const parts = String(hash || "").replace(/^#/, "").split("/");
    if (parts[0] !== "formation") return null;
    if (parts[1] === "compare") return { view: "compare", ids: (parts[2] || "").split(",").filter(Boolean).slice(0, MAX_COMPARE) };
    if (!parts[1]) return { view: "home" };
    const cat = parts[1].toUpperCase();
    return parts[2] ? { view: "detail", cat, id: decodeURIComponent(parts[2]) } : { view: "list", cat };
  }
  const routeOf = (cat, id) => "#formation/" + cat.toLowerCase() + (id ? "/" + id : "");

  const api = { MAX_COMPARE, normalizeText, latencyNs, bandwidthGBs, pcieTable, metricsFor, ranks, livePrice, valuePerPoint,
    filterItems, sortItems, rivals, compat, summary, FIELDS, parseRoute, routeOf };
  if (typeof module !== "undefined" && module.exports) { module.exports = api; return; }
  root.Formation = api;
  if (typeof document === "undefined" || !document.getElementById("tab-formation")) return;

  // ── interface ──────────────────────────────────────────────────────────────
  let db = null, catalog = null, prices = {}, byId = {}, loading = null;
  const compareSel = [];
  const listState = {};

  function el(tag, attrs, ...children) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === "class") n.className = v; else n.setAttribute(k, v);
    }
    for (const c of children) if (c != null) n.append(c instanceof Node ? c : document.createTextNode(String(c)));
    return n;
  }
  const a = (href, text, cls) => el("a", { href, class: cls }, text);
  function ext(url, text) {
    const safe = /^https:\/\//.test(url || "") ? url : "#";
    return el("a", { href: safe, target: "_blank", rel: "noopener noreferrer" }, text);
  }
  const view = () => document.getElementById("fm-view");
  const catInfo = (id) => db.categories.find((c) => c.id === id);
  const itemsOf = (cat) => db.items.filter((i) => i.cat === cat);

  function load() {
    if (loading) return loading;
    const get = (u) => fetch(u, { cache: "no-store" }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); });
    loading = get("data/formation.json").then((d) => {
      db = d; byId = Object.fromEntries(d.items.map((i) => [i.id, i]));
      return get("data/catalog.json").then((c) => { catalog = c.items || []; }).catch(() => { catalog = null; });
    }).then(() => {
      prices = {};
      for (const i of db.items) { const p = livePrice(i, catalog); if (p) prices[i.id] = p; }
    });
    return loading;
  }

  function renderNav(route) {
    const nav = document.getElementById("fm-nav");
    nav.replaceChildren();
    const cur = route.view === "home" ? "" : route.cat || "";
    nav.append(a("#formation", "Les bases", "fm-pill" + (cur === "" && route.view !== "compare" ? " active" : "")));
    for (const c of db.categories) nav.append(a(routeOf(c.id), c.label, "fm-pill" + (cur === c.id ? " active" : "")));
    if (compareSel.length) nav.append(a("#formation/compare/" + compareSel.join(","), "Comparer (" + compareSel.length + ")",
      "fm-pill fm-compare-pill" + (route.view === "compare" ? " active" : "")));
  }

  function table(head, rows) {
    return el("div", { class: "table-wrap" }, el("table", { class: "fm-table" },
      el("thead", {}, el("tr", {}, ...head.map((h) => el("th", {}, h)))),
      el("tbody", {}, ...rows.map((r) => el("tr", {}, ...r.map((c) => el("td", {}, c)))))));
  }

  function renderHome() {
    const box = view();
    const cards = el("div", { class: "cards fm-cards" });
    for (const c of db.categories) {
      cards.append(el("a", { class: "card fm-card", href: routeOf(c.id) },
        el("h3", {}, c.label), el("p", { class: "sub" }, itemsOf(c.id).length + " fiches"), el("p", {}, c.intro.split(". ")[0] + ".")));
    }
    box.append(el("p", { class: "sub" }, "Toutes les fiches sont classées et reliées : performances, génération, concurrence, compatibilité et prix actuels de la veille."), cards);
    for (const g of db.guides) {
      const d = el("details", { class: "fm-guide", id: "fm-guide-" + g.id }, el("summary", {}, el("h3", {}, g.title)));
      for (const b of g.blocks) {
        if (b.p) d.append(el("p", {}, b.p));
        if (b.table) d.append(table(b.table.head, b.table.rows));
        if (b.pcie) d.append(table(["Génération", "x1", "x4 (SSD)", "x8", "x16 (carte graphique)"],
          pcieTable().map((r) => ["PCIe " + r.gen, ...[r.x1, r.x4, r.x8, r.x16].map((v) => num(v) + " Go/s")])));
      }
      box.append(d);
    }
    box.append(el("p", { class: "meta fm-disclaimer" }, db.disclaimer + " Fiches à jour au " + new Date(db.updated).toLocaleDateString("fr-FR") + "."));
  }

  function bar(value, max, lower) {
    if (value == null) return el("span", { class: "meta" }, "—");
    const pct = Math.max(4, Math.round((lower ? max / value : value / max) * 100));
    return el("div", { class: "fm-bar", title: num(value, 2) }, el("span", { style: "width:" + Math.min(100, pct) + "%" }), el("b", {}, num(value, 2)));
  }

  function priceCell(id) {
    const p = prices[id];
    if (!p) return el("span", { class: "meta" }, catalog ? "—" : "indisponible");
    return el("span", {}, eur(p.min), el("span", { class: "meta" }, " (" + p.count + ")"));
  }

  function toggleCompare(id, on) {
    const k = compareSel.indexOf(id);
    if (on && k < 0) { if (compareSel.length >= MAX_COMPARE) compareSel.shift(); compareSel.push(id); }
    if (!on && k >= 0) compareSel.splice(k, 1);
  }

  function renderList(cat) {
    const info = catInfo(cat);
    if (!info) { location.hash = "#formation"; return; }
    const all = itemsOf(cat), metrics = metricsFor(cat);
    const st = listState[cat] || (listState[cat] = { text: "", brand: "", gen: "", socket: "", sort: metrics.length ? "perf:" + metrics[0].key : "default" });
    const rk = Object.fromEntries(metrics.map((m) => [m.key, ranks(all, m)]));
    const max = Object.fromEntries(metrics.map((m) => {
      const v = all.map(m.get).filter((x) => x != null);
      return [m.key, m.lower ? Math.min(...v) : Math.max(...v)];
    }));
    const box = view();
    box.append(el("h3", {}, info.label), el("p", { class: "fm-intro" }, info.intro));

    const filters = el("div", { class: "filters" });
    const text = el("input", { type: "search", class: "search", placeholder: "rechercher", autocomplete: "off", id: "fm-text" });
    text.value = st.text;
    filters.append(el("label", {}, "Recherche ", text));
    const selects = {};
    for (const f of FILTERS[cat] || []) {
      const s = el("select", { "data-filter": f }, el("option", { value: "" }, "Toutes"));
      for (const v of [...new Set(all.map((i) => i[f]).filter(Boolean))]) s.append(el("option", { value: v }, v));
      s.value = st[f];
      selects[f] = s;
      filters.append(el("label", {}, FILTER_LABEL[f] + " ", s));
    }
    const sort = el("select", { id: "fm-sort" });
    const opts = [...metrics.map((m) => ["perf:" + m.key, m.label + (m.lower ? " (plus bas d'abord)" : " (meilleur d'abord)")]),
      ...(metrics.length ? [] : [["default", "Ordre des gammes"]]),
      ["year", "Plus récent"], ["name", "Nom"]];
    if (all.some((i) => i.msrp_usd)) opts.push(["msrp", "Prix de lancement"]);
    if (all.some((i) => i.models)) opts.push(["price", "Prix actuel"]);
    if (metrics.length && !metrics[0].lower && all.some((i) => i.models)) opts.push(["value", "Rapport performance/prix actuel"]);
    for (const [v, l] of opts) sort.append(el("option", { value: v }, l));
    sort.value = st.sort;
    filters.append(el("label", {}, "Tri ", sort));
    const count = el("p", { class: "meta", id: "fm-count" });
    box.append(filters, count);

    const head = el("tr", {}, el("th", { class: "num", title: "Comparer" }, "⇄"), el("th", {}, "Composant"),
      ...metrics.map((m) => el("th", {}, m.label + " (" + m.unit + ")")),
      el("th", { class: "num fm-msrp" }, "Lancement"), el("th", { class: "num" }, "Prix actuel"));
    const tbody = el("tbody", { id: "fm-body" });
    box.append(el("div", { class: "table-wrap" }, el("table", { class: "fm-table fm-list" }, el("thead", {}, head), tbody)));
    if (catalog && all.some((i) => i.models)) box.append(el("p", { class: "meta" }, "Prix actuel : meilleur prix port compris parmi les annonces récentes de la veille, neuf ou occasion (nombre d'annonces entre parenthèses)."));

    function rows() {
      const list = sortItems(filterItems(all, { text: st.text, brand: st.brand, gen: st.gen, socket: st.socket }), st.sort, prices);
      count.textContent = list.length + " fiche" + (list.length > 1 ? "s" : "") + " sur " + all.length;
      tbody.replaceChildren();
      for (const i of list) {
        const cb = el("input", { type: "checkbox", "aria-label": "Comparer " + i.name, "data-compare": i.id });
        cb.checked = compareSel.includes(i.id);
        cb.addEventListener("change", () => { toggleCompare(i.id, cb.checked); renderNav({ view: "list", cat }); rows(); });
        const name = el("td", {}, a(routeOf(cat, i.id), i.name, "fm-name"), el("div", { class: "meta" }, [i.gen, i.tier].filter(Boolean).join(" · ")),
          el("div", { class: "fm-sum" }, summary(i)));
        const cells = metrics.map((m) => {
          const r = rk[m.key][i.id];
          return el("td", { class: "fm-metric" }, bar(m.get(i), max[m.key], m.lower), r ? el("div", { class: "meta" }, "#" + r.rank + " / " + r.total) : null);
        });
        tbody.append(el("tr", { "data-id": i.id }, el("td", { class: "num" }, cb), name, ...cells,
          el("td", { class: "num fm-msrp" }, usd(i.msrp_usd)), el("td", { class: "num" }, i.models ? priceCell(i.id) : el("span", { class: "meta" }, "—"))));
      }
    }
    text.addEventListener("input", () => { st.text = text.value; rows(); });
    for (const [f, s] of Object.entries(selects)) s.addEventListener("change", () => { st[f] = s.value; rows(); });
    sort.addEventListener("change", () => { st.sort = sort.value; rows(); });
    rows();
  }

  function showListings(i) {
    const t = document.getElementById("s-text"), c = document.getElementById("s-cat");
    if (t) { t.value = i.search || i.name; }
    if (c) c.value = i.cat;
    if (t) t.dispatchEvent(new Event("input"));
    location.hash = "#all";
    const sec = document.getElementById("all");
    if (sec && sec.scrollIntoView) setTimeout(() => sec.scrollIntoView(), 0);
  }

  function renderDetail(cat, id) {
    const i = byId[id];
    if (!i || i.cat !== cat) { view().append(el("p", { class: "empty" }, "Fiche introuvable. "), a(routeOf(cat), "Retour à la liste")); return; }
    const info = catInfo(cat), all = itemsOf(cat), metrics = metricsFor(cat), box = view();
    box.append(el("p", {}, a(routeOf(cat), "← " + info.label)));
    const h = el("h3", { class: "fm-title" }, i.name);
    for (const b of [i.tier, i.gen]) if (b) h.append(el("span", { class: "badge fm-badge" }, b));
    box.append(h);

    const left = el("div", {}), right = el("div", {});
    left.append(el("h4", {}, "Caractéristiques"), el("div", { class: "table-wrap" }, el("table", { class: "fm-table fm-specs" },
      el("tbody", {}, ...FIELDS[cat].map(([l, f]) => el("tr", {}, el("th", {}, l), el("td", {}, f(i) == null ? "—" : f(i))))))));

    if (metrics.length) {
      const perf = el("div", { class: "fm-block" }, el("h4", {}, "Performances et classement"));
      for (const m of metrics) {
        const vals = all.map(m.get).filter((x) => x != null);
        const r = ranks(all, m)[i.id];
        perf.append(el("div", { class: "fm-perf" }, el("span", {}, m.label + " (" + m.unit + ")"),
          bar(m.get(i), m.lower ? Math.min(...vals) : Math.max(...vals), m.lower),
          el("span", { class: "meta" }, r ? "classé " + r.rank + "e sur " + r.total : "")));
      }
      right.append(perf);
    }

    const pb = el("div", { class: "fm-block" }, el("h4", {}, "Prix"));
    pb.append(el("p", {}, "Prix de lancement : " + usd(i.msrp_usd) + (i.msrp_usd ? " (prix conseillé US, hors taxes)" : "")));
    const p = prices[i.id];
    if (i.models) {
      if (p) {
        for (const [cond, lbl] of [["new", "Neuf"], ["used", "Occasion"]]) {
          if (p[cond]) pb.append(el("p", {}, lbl + " : ", ext(p[cond].url, eur(p[cond].eur)), el("span", { class: "meta" }, " · " + p[cond].count + " annonce" + (p[cond].count > 1 ? "s" : ""))));
        }
        const v = valuePerPoint(i, p);
        if (v) pb.append(el("p", { class: "meta" }, "Soit " + eur(v) + " par point d'indice « " + metrics[0].label + " »."));
      } else pb.append(el("p", { class: "meta" }, catalog ? "Aucune annonce récente reconnue pour ce modèle." : "Annonces de la veille indisponibles."));
    }
    const go = el("button", { type: "button", class: "fm-btn", id: "fm-listings" }, "Voir les annonces");
    go.addEventListener("click", () => showListings(i));
    pb.append(el("p", {}, go));
    right.append(pb);
    box.append(el("div", { class: "fm-grid" }, left, right));

    if ((i.pros && i.pros.length) || (i.cons && i.cons.length) || i.note) {
      const pc = el("div", { class: "fm-block" }, el("h4", {}, "À retenir"));
      const ul = el("ul", { class: "fm-pc" });
      for (const t of i.pros || []) ul.append(el("li", { class: "fm-pro" }, t));
      for (const t of i.cons || []) ul.append(el("li", { class: "fm-con" }, t));
      pc.append(ul);
      if (i.note) pc.append(el("p", { class: "meta" }, i.note));
      box.append(pc);
    }

    const rv = rivals(i, byId);
    if (rv.length) {
      const m = metrics[0];
      const rows = rv.map(({ item: r, diff }) => [a(routeOf(r.cat, r.id), r.name), r.gen || "",
        m ? (diff == null ? "—" : (diff > 0 ? "+" : "") + diff + " %") : r.tier || "", usd(r.msrp_usd), r.models ? priceCell(r.id) : "—"]);
      const cmp = a("#formation/compare/" + [i.id, ...rv.map((x) => x.item.id)].slice(0, MAX_COMPARE).join(","), "Comparer côte à côte");
      box.append(el("div", { class: "fm-block" }, el("h4", {}, "Concurrence"),
        table(["Concurrent", "Génération", m ? m.label + " (écart)" : "Positionnement", "Lancement", "Prix actuel"], rows), el("p", {}, cmp)));
    }

    const cp = compat(i, db.items);
    if (cp.length) {
      const blk = el("div", { class: "fm-block" }, el("h4", {}, "Compatibilité"));
      const ul = el("ul", { class: "fm-compat" });
      for (const c of cp) {
        const li = el("li", { class: c.warn ? "fm-warn" : null }, c.label);
        if (c.items) {
          li.append(c.items.length ? " : " : " : aucune fiche.");
          c.items.forEach((x, k) => { if (k) li.append(", "); li.append(a(routeOf(x.cat, x.id), x.name)); });
        }
        ul.append(li);
      }
      blk.append(ul);
      box.append(blk);
    }
  }

  function renderCompare(ids) {
    const list = ids.map((id) => byId[id]).filter(Boolean);
    const box = view();
    box.append(el("h3", {}, "Comparaison"));
    if (!list.length) { box.append(el("p", { class: "empty" }, "Coche jusqu'à " + MAX_COMPARE + " composants dans les listes pour les comparer.")); return; }
    const cats = [...new Set(list.map((i) => i.cat))];
    if (cats.length > 1) box.append(el("p", { class: "ai-warn" }, "Composants de catégories différentes : seuls les champs communs sont comparables."));
    const cat = cats[0], metrics = metricsFor(cat);
    const rows = [];
    for (const m of metrics) {
      const vals = list.map((i) => (i.cat === cat ? m.get(i) : null));
      const ok = vals.filter((v) => v != null);
      const best = ok.length ? (m.lower ? Math.min(...ok) : Math.max(...ok)) : null;
      rows.push([m.label + " (" + m.unit + ")", ...vals.map((v) => (v == null ? "—" : el(v === best && ok.length > 1 ? "strong" : "span", {}, num(v, 2))))]);
    }
    for (const [l, f] of FIELDS[cat]) rows.push([l, ...list.map((i) => (i.cat === cat ? f(i) : "—"))]);
    rows.push(["Prix actuel", ...list.map((i) => (i.models ? priceCell(i.id) : "—"))]);
    const head = ["", ...list.map((i) => a(routeOf(i.cat, i.id), i.name))];
    box.append(table(head, rows));
    const clear = el("button", { type: "button", class: "fm-btn" }, "Vider la comparaison");
    clear.addEventListener("click", () => { compareSel.length = 0; location.hash = routeOf(cat); });
    box.append(el("p", {}, clear));
  }

  function render() {
    const route = parseRoute(location.hash);
    if (!route) return;
    const box = view();
    box.replaceChildren(el("p", { class: "meta" }, "Chargement des fiches…"));
    load().then(() => {
      if (JSON.stringify(parseRoute(location.hash)) !== JSON.stringify(route)) return; // route changée entre-temps
      if (route.view === "compare") { compareSel.splice(0, compareSel.length, ...route.ids.filter((id) => byId[id])); }
      renderNav(route);
      box.replaceChildren();
      if (route.view === "home") renderHome();
      else if (route.view === "list") renderList(route.cat);
      else if (route.view === "detail") renderDetail(route.cat, route.id);
      else renderCompare(route.ids);
      if (route.view !== "list" && typeof scrollTo === "function") scrollTo(0, 0);
    }).catch((e) => { loading = null; box.replaceChildren(el("p", { class: "empty" }, "Fiches indisponibles (" + e.message + ").")); });
  }

  addEventListener("hashchange", render);
  render();
})(typeof window !== "undefined" ? window : this);
