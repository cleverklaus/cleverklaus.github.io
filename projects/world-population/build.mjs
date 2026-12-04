// Builds data.json for the world population dashboard.
//
// Usage (Node 18+, needs d3-geo:  npm i d3-geo):
//   node build.mjs <population-indicators.csv> <locations.csv> <world-110m.json> [out.json]
//
// Inputs
//   population-indicators.csv, locations.csv
//       UN World Population Prospects 2024 (CC BY 3.0 IGO), as packaged in
//       github.com/datasets/world-population-prospects
//   world-110m.json
//       Natural Earth 1:110m country boundaries as TopoJSON,
//       from github.com/vega/vega-datasets (data/world-110m.json)
//
// Output: one JSON file with, for each country, its SVG outline (Natural Earth
// projection, 960 x 500) and yearly population, fertility rate and median age
// for 1950 to 2100. Values are stored as integers to keep the file small:
//   p = population in thousands, f = fertility x 100, a = median age x 10.

import { readFileSync, writeFileSync } from "node:fs";
import { geoNaturalEarth1, geoPath, geoCentroid } from "d3-geo";

const [popFile, locFile, topoFile, outFile = "data.json"] = process.argv.slice(2);
if (!popFile || !locFile || !topoFile) {
  console.error("Usage: node build.mjs <population-indicators.csv> <locations.csv> <world-110m.json> [out.json]");
  process.exit(1);
}

// --- CSV ---------------------------------------------------------------
function parseLine(line) {
  const out = [];
  let cur = "", quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') quoted = false;
      else cur += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { out.push(cur); cur = ""; }
    else cur += c;
  }
  out.push(cur);
  return out;
}
function readCsv(file) {
  const [head, ...rows] = readFileSync(file, "utf8").trim().split(/\r?\n/);
  const cols = parseLine(head);
  return rows.map((r) => Object.fromEntries(parseLine(r).map((v, i) => [cols[i], v])));
}

// Shorter names for the longest UN country names.
const SHORT = {
  "United States of America": "United States",
  "Russian Federation": "Russia",
  "Iran (Islamic Republic of)": "Iran",
  "Venezuela (Bolivarian Republic of)": "Venezuela",
  "Bolivia (Plurinational State of)": "Bolivia",
  "Viet Nam": "Vietnam",
  "Republic of Korea": "South Korea",
  "Dem. People's Republic of Korea": "North Korea",
  "United Republic of Tanzania": "Tanzania",
  "Democratic Republic of the Congo": "DR Congo",
  "Syrian Arab Republic": "Syria",
  "Lao People's Democratic Republic": "Laos",
  "Republic of Moldova": "Moldova",
  "State of Palestine": "Palestine",
  "Micronesia (Fed. States of)": "Micronesia",
  "China, Hong Kong SAR": "Hong Kong",
  "China, Macao SAR": "Macao",
  "China, Taiwan Province of China": "Taiwan",
  "Brunei Darussalam": "Brunei",
  "Kosovo (under UNSC res. 1244)": "Kosovo",
  "Falkland Islands (Malvinas)": "Falkland Islands",
};

// --- population data ---------------------------------------------------
const locations = new Map(
  readCsv(locFile).filter((l) => l.loc_type === "Country/Area").map((l) => [Number(l.loc_id), l])
);
const YEARS = Array.from({ length: 151 }, (_, i) => 1950 + i);
const series = new Map(); // loc_id -> { p: [], f: [], a: [] }
let world = null;
for (const r of readCsv(popFile)) {
  const id = Number(r.loc_id);
  const isWorld = id === 900;
  if (!isWorld && !locations.has(id)) continue;
  const s = series.get(id) ?? { p: [], f: [], a: [] };
  s.p.push(Math.round(Number(r.population) / 1000));
  s.f.push(Math.round(Number(r.fertility_rate) * 100));
  s.a.push(Math.round(Number(r.median_age) * 10));
  series.set(id, s);
}
world = series.get(900);
for (const [id, s] of series) {
  if (s.p.length !== YEARS.length) throw new Error(`Location ${id} has ${s.p.length} years, expected ${YEARS.length}`);
}

// --- map ---------------------------------------------------------------
const topo = JSON.parse(readFileSync(topoFile, "utf8"));
const [sx, sy] = topo.transform.scale;
const [tx, ty] = topo.transform.translate;
const arcs = topo.arcs.map((arc) => {
  let x = 0, y = 0;
  return arc.map(([dx, dy]) => { x += dx; y += dy; return [x * sx + tx, y * sy + ty]; });
});
function ring(indices) {
  const pts = [];
  for (const i of indices) {
    const a = i >= 0 ? arcs[i] : arcs[~i].slice().reverse();
    pts.push(...(pts.length ? a.slice(1) : a));
  }
  return pts;
}
function toGeometry(g) {
  if (g.type === "Polygon") return { type: "Polygon", coordinates: g.arcs.map(ring) };
  if (g.type === "MultiPolygon") return { type: "MultiPolygon", coordinates: g.arcs.map((p) => p.map(ring)) };
  throw new Error("Unexpected geometry " + g.type);
}

// Natural Earth leaves three shapes without a standard code (-99). Match them by
// location. The UN counts Somaliland within Somalia and Northern Cyprus within Cyprus.
function resolveId(geom, id) {
  if (id !== -99) return id;
  const [lon, lat] = geoCentroid({ type: "Feature", geometry: geom });
  if (lon > 19 && lon < 23 && lat > 41 && lat < 44) return 412; // Kosovo
  if (lon > 31 && lon < 35 && lat > 34 && lat < 36.5) return 196; // Northern Cyprus -> Cyprus
  if (lon > 42 && lon < 49 && lat > 7 && lat < 12) return 706; // Somaliland -> Somalia
  return null;
}

const features = topo.objects.countries.geometries
  .map((g) => {
    const geometry = toGeometry(g);
    return { id: resolveId(geometry, g.id), geometry };
  })
  .filter((f) => f.id !== null && f.id !== 10 && f.id !== 260); // drop Antarctica and French Southern Territories

const projection = geoNaturalEarth1().fitExtent(
  [[4, 4], [956, 496]],
  { type: "FeatureCollection", features: features.map((f) => ({ type: "Feature", geometry: f.geometry })) }
);
const path = geoPath(projection).digits(1);

// A country can have several shapes (Cyprus, Somalia): join their outlines.
const outlines = new Map();
for (const f of features) {
  const d = path({ type: "Feature", geometry: f.geometry });
  if (d) outlines.set(f.id, (outlines.get(f.id) ?? "") + d);
}

const countries = [];
for (const [id, loc] of locations) {
  const s = series.get(id);
  if (!s) continue;
  countries.push({
    i: id,
    c: loc.iso3,
    n: SHORT[loc.location] ?? loc.location,
    d: outlines.get(id) ?? null,
    p: s.p, f: s.f, a: s.a,
  });
}
countries.sort((a, b) => a.n.localeCompare(b.n));

const missingOutline = countries.filter((c) => !c.d).length;
const unmatched = [...outlines.keys()].filter((id) => !locations.has(id));
writeFileSync(
  outFile,
  JSON.stringify({
    years: [YEARS[0], YEARS[YEARS.length - 1]],
    firstProjection: 2024,
    world: { p: world.p, f: world.f, a: world.a },
    countries,
  })
);
console.log(`${countries.length} countries, ${countries.length - missingOutline} with a map outline, unmatched shapes: ${unmatched.join(",") || "none"}`);
console.log(`Wrote ${outFile}`);
