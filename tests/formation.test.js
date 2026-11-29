"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const F = require("../docs/formation.js");

const db = JSON.parse(fs.readFileSync(path.join(__dirname, "../docs/data/formation.json"), "utf8"));
const byId = Object.fromEntries(db.items.map((i) => [i.id, i]));
const CATS = db.categories.map((c) => c.id);
let n = 0;
function t(name, fn) { fn(); n++; }

// ── intégrité des fiches ─────────────────────────────────────────────────────
t("catégories attendues", () => assert.deepEqual(CATS, ["CPU", "GPU", "MB", "RAM", "SSD", "PSU", "COOL"]));
t("identifiants uniques", () => assert.equal(new Set(db.items.map((i) => i.id)).size, db.items.length));
t("chaque catégorie a des fiches et des champs", () => {
  for (const c of CATS) { assert.ok(db.items.some((i) => i.cat === c), c); assert.ok(F.FIELDS[c], c); }
});
t("champs communs", () => {
  for (const i of db.items) {
    assert.ok(CATS.includes(i.cat), i.id);
    for (const k of ["name", "brand", "gen", "tier", "search"]) assert.ok(i[k], i.id + " sans " + k);
  }
});
t("concurrents existants, même catégorie, pas soi-même", () => {
  for (const i of db.items) for (const r of i.rivals || []) {
    assert.ok(byId[r], i.id + " → " + r); assert.equal(byId[r].cat, i.cat, i.id + " → " + r); assert.notEqual(r, i.id);
  }
});
t("modèles canoniques au format de la veille", () => {
  const re = { CPU: /^CPU:(Ryzen [3579] \d{4}[A-Z0-9]*|Core Ultra [579] \d{3}[KF]*|Core i[3579]-\d{4,5}[KFST]*)$/,
    GPU: /^GPU:(RTX \d{4}( Ti)?( Super)?|RX \d{3,4}( XTX| XT| GRE)?|Arc [AB]\d{3})$/, MB: /^MB:[A-Z]\d{3}E?$/, RAM: /^RAM:DDR[45]-\d+Go-\d{4}$/ };
  for (const i of db.items) for (const m of i.models || []) assert.match(m, re[i.cat], i.id + " " + m);
});
t("processeurs : socket connu, perfs et cœurs cohérents", () => {
  const sockets = new Set(db.items.filter((i) => i.cat === "MB").map((i) => i.socket));
  for (const i of db.items.filter((x) => x.cat === "CPU")) {
    assert.ok(sockets.has(i.socket), i.id);
    assert.ok(i.threads >= i.cores && i.cores > 0, i.id);
    assert.ok(i.perf.gaming > 0 && i.perf.gaming <= 110 && i.perf.mt > 0 && i.perf.mt <= 110, i.id);
    if (i.base_ghz) assert.ok(i.boost_ghz > i.base_ghz, i.id);
  }
});
t("cartes graphiques : indice et VRAM", () => {
  for (const i of db.items.filter((x) => x.cat === "GPU")) {
    assert.ok(i.perf.raster > 0 && i.perf.raster <= 100, i.id); assert.ok(i.vram_gb >= 8 && i.bus_bit >= 128, i.id);
  }
  assert.equal(Math.max(...db.items.filter((x) => x.cat === "GPU").map((x) => x.perf.raster)), 100);
});
t("champs détaillés évaluables sans erreur", () => {
  for (const i of db.items) for (const [, f] of F.FIELDS[i.cat]) f(i);
  for (const i of db.items) assert.ok(F.summary(i).length > 5, i.id);
});
t("guides : blocs valides", () => {
  for (const g of db.guides) {
    assert.ok(g.id && g.title && g.blocks.length, g.id);
    for (const b of g.blocks) if (b.table) for (const r of b.table.rows) assert.equal(r.length, b.table.head.length, g.id + " " + r[0]);
  }
});

// ── calculs ──────────────────────────────────────────────────────────────────
t("latence ns", () => { assert.equal(F.latencyNs(30, 6000), 10); assert.equal(F.latencyNs(16, 3200), 10); assert.equal(F.latencyNs(16, 3600), 8.89); });
t("débit double canal", () => { assert.equal(F.bandwidthGBs(6000), 96); assert.equal(F.bandwidthGBs(3200), 51.2); });
t("table PCIe", () => {
  const r = F.pcieTable();
  assert.deepEqual(r.map((x) => x.gen), ["3.0", "4.0", "5.0"]);
  assert.equal(r[1].x16, 31.5); assert.equal(r[2].x4, 15.8);
});
t("rangs avec ex aequo", () => {
  const items = [{ id: "a", v: 10 }, { id: "b", v: 30 }, { id: "c", v: 30 }, { id: "d", v: null }];
  const r = F.ranks(items, { get: (i) => i.v });
  assert.deepEqual([r.b.rank, r.c.rank, r.a.rank, r.d], [1, 1, 3, undefined]); assert.equal(r.a.total, 3);
  const low = F.ranks(items, { get: (i) => i.v, lower: true });
  assert.equal(low.a.rank, 1);
});
t("le 9850X3D est 1er en jeu", () => {
  const cpus = db.items.filter((i) => i.cat === "CPU");
  assert.equal(F.ranks(cpus, F.metricsFor("CPU")[0])["r7-9850x3d"].rank, 1);
});
t("prix actuel : neuf et occasion séparés", () => {
  const cat = [{ model: "GPU:RTX 5070", condition: "new", effective_eur: 600, url: "https://a" },
    { model: "GPU:RTX 5070", condition: "new", effective_eur: 549, url: "https://b" },
    { model: "GPU:RTX 5070", condition: "used", effective_eur: 450, url: "https://c" },
    { model: "GPU:RTX 5070 Ti", condition: "new", effective_eur: 10, url: "https://d" }];
  const p = F.livePrice(byId["rtx-5070"], cat);
  assert.equal(p.new.eur, 549); assert.equal(p.new.count, 2); assert.equal(p.used.eur, 450); assert.equal(p.min, 450); assert.equal(p.count, 3);
  assert.equal(F.livePrice(byId["rtx-5070"], []), null);
  assert.equal(F.livePrice(byId["ssd-990-pro"], cat), null);
  assert.equal(F.livePrice(byId["rtx-5070"], null), null);
  assert.equal(F.valuePerPoint(byId["rtx-5070"], p), 12.2); // 549 / 45
  assert.equal(F.valuePerPoint(byId["ddr5-6000-cl30"], p), null); // métrique « plus bas meilleur »
});
t("filtre texte, marque, socket", () => {
  assert.ok(F.filterItems(db.items, { cat: "CPU", text: "granite ridge" }).every((i) => /Zen 5/.test(i.arch)));
  assert.ok(F.filterItems(db.items, { cat: "CPU", socket: "AM4" }).every((i) => i.socket === "AM4"));
  assert.ok(F.filterItems(db.items, { cat: "GPU", brand: "Intel" }).length === 3);
  assert.deepEqual(F.filterItems(db.items, { cat: "CPU", text: "9800X3D" }).map((i) => i.id), ["r7-9800x3d"]);
});
t("tris", () => {
  const gpus = db.items.filter((i) => i.cat === "GPU");
  assert.equal(F.sortItems(gpus, "perf:raster", {})[0].id, "rtx-5090");
  assert.equal(F.sortItems(gpus, "msrp", {})[0].id, "arc-b570");
  const ram = db.items.filter((i) => i.cat === "RAM");
  assert.equal(F.sortItems(ram, "perf:latency", {})[0].id, "ddr4-3600-cl16");
  const prices = { "rtx-5070": { min: 500, new: { eur: 500 } }, "rtx-4060": { min: 250, new: { eur: 250 } } };
  const byPrice = F.sortItems(gpus, "price", prices);
  assert.deepEqual(byPrice.slice(0, 2).map((i) => i.id), ["rtx-4060", "rtx-5070"]);
  const byValue = F.sortItems(gpus, "value", prices);
  assert.equal(byValue[0].id, "rtx-5070"); // 500/45 = 11,1 < 250/22 = 11,4
  assert.equal(F.sortItems([], "perf:raster", {}).length, 0);
});
t("concurrents et écarts", () => {
  const r = F.rivals(byId["rx-9070-xt"], byId);
  const ti = r.find((x) => x.item.id === "rtx-5070-ti");
  assert.equal(ti.diff, 2); // 56 / 55
  assert.equal(F.rivals(byId["psu-corsair-rmx"], byId)[0].diff, null);
});
t("compatibilité processeur ↔ chipsets", () => {
  const c = F.compat(byId["r7-9800x3d"], db.items);
  const chips = c.find((x) => x.items).items.map((x) => x.name);
  assert.ok(chips.includes("B650") && chips.includes("X870E") && !chips.includes("B550"));
  assert.ok(c.some((x) => /série 600/.test(x.label)));
  assert.ok(F.compat(byId["i5-14400f"], db.items).some((x) => x.warn && /graphique/.test(x.label)));
  const mb = F.compat(byId["mb-b550"], db.items).find((x) => x.items).items;
  assert.equal(mb[0].id, "r7-5800x3d"); assert.ok(mb.every((x) => x.socket === "AM4"));
});
t("compatibilité carte graphique", () => {
  assert.ok(F.compat(byId["arc-b580"], db.items).some((x) => /Resizable BAR/.test(x.label)));
  assert.ok(F.compat(byId["rtx-4060"], db.items).some((x) => /PCIe 3\.0/.test(x.label)));
  assert.ok(!F.compat(byId["rtx-5090"], db.items).some((x) => /PCIe 3\.0/.test(x.label)));
});
t("routes", () => {
  assert.equal(F.parseRoute(""), null); assert.equal(F.parseRoute("#config"), null);
  assert.deepEqual(F.parseRoute("#formation"), { view: "home" });
  assert.deepEqual(F.parseRoute("#formation/gpu"), { view: "list", cat: "GPU" });
  assert.deepEqual(F.parseRoute("#formation/cpu/r7-9800x3d"), { view: "detail", cat: "CPU", id: "r7-9800x3d" });
  assert.deepEqual(F.parseRoute("#formation/compare/a,b,c,d"), { view: "compare", ids: ["a", "b", "c"] });
  assert.equal(F.routeOf("CPU", "x"), "#formation/cpu/x");
});

console.log("formation: all " + n + " tests passed");
