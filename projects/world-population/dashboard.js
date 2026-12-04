(function () {
  "use strict";

  var FIRST_YEAR = 1950;
  var LAST_ESTIMATE = 2023;

  // Each measure: where its numbers live, how to divide the stored integers, and the colour classes.
  var METRICS = {
    pop: {
      key: "p", div: 1, label: "Population", rank: "Ten most populous",
      edges: [1000, 5000, 10000, 25000, 50000, 100000, 250000, 1000000],
      names: ["Under 1M", "1M to 5M", "5M to 10M", "10M to 25M", "25M to 50M", "50M to 100M", "100M to 250M", "250M to 1B", "Over 1B"],
    },
    fert: {
      key: "f", div: 100, label: "Births per woman", rank: "Ten highest",
      edges: [1.5, 2.1, 3, 4, 5, 6],
      names: ["Under 1.5", "1.5 to 2.1", "2.1 to 3", "3 to 4", "4 to 5", "5 to 6", "Over 6"],
    },
    age: {
      key: "a", div: 10, label: "Median age", rank: "Ten oldest",
      edges: [20, 25, 30, 35, 40, 45],
      names: ["Under 20", "20 to 25", "25 to 30", "30 to 35", "35 to 40", "40 to 45", "Over 45"],
    },
  };

  var state = { metric: "pop", year: 2026, selected: 0, hover: null, timer: null };
  var data, byId = {}, paths = {};

  var $ = function (id) { return document.getElementById(id); };
  var map = $("map"), tip = $("tip"), legend = $("legend"), rankEl = $("rank"), trend = $("trend");

  // ---------- formatting ----------
  function fmtPop(thousands, short) {
    var v = thousands * 1000;
    if (v >= 1e9) return short ? (v / 1e9).toFixed(1).replace(/\.0$/, "") + "B" : (v / 1e9).toFixed(2) + " billion";
    if (v >= 1e6) return (v / 1e6).toFixed(v >= 1e7 || short ? 0 : 1) + (short ? "M" : " million");
    if (v >= 1e3) return Math.round(v / 1e3) + (short ? "k" : " thousand");
    return String(Math.round(v));
  }
  function fmtValue(metric, raw, short) {
    if (metric === "pop") return fmtPop(raw, short);
    var v = raw / METRICS[metric].div;
    return metric === "fert" ? v.toFixed(2) : v.toFixed(1) + (short ? "" : " years");
  }
  function valueAt(c, metric, year) {
    return c[METRICS[metric].key][year - FIRST_YEAR];
  }

  // ---------- colour ----------
  var STOPS = [[227, 232, 251], [109, 122, 235], [27, 34, 133]];
  function ramp(i, n) {
    var t = n === 1 ? 0 : i / (n - 1), seg = t < 0.5 ? 0 : 1, u = seg ? (t - 0.5) * 2 : t * 2;
    var a = STOPS[seg], b = STOPS[seg + 1];
    return "rgb(" + [0, 1, 2].map(function (k) { return Math.round(a[k] + (b[k] - a[k]) * u); }).join(",") + ")";
  }
  function classOf(metric, raw) {
    var m = METRICS[metric], v = raw / m.div, i = 0;
    while (i < m.edges.length && v >= m.edges[i]) i++;
    return i;
  }

  // ---------- setup ----------
  function build() {
    var sea = '<rect class="sea" width="960" height="500" rx="6"></rect>';
    var shapes = data.countries.filter(function (c) { return c.d; }).map(function (c) {
      return '<path data-id="' + c.i + '" d="' + c.d + '"><title>' + c.n + "</title></path>";
    }).join("");
    map.innerHTML = sea + shapes;
    data.countries.forEach(function (c) { byId[c.i] = c; });
    map.querySelectorAll("path").forEach(function (p) { paths[p.getAttribute("data-id")] = p; });

    var sel = $("country");
    sel.innerHTML = '<option value="0">World</option>' + data.countries.map(function (c) {
      return '<option value="' + c.i + '">' + c.n + "</option>";
    }).join("");

    map.addEventListener("pointermove", onMove);
    map.addEventListener("pointerleave", function () { setHover(null); });
    map.addEventListener("click", function (e) {
      var p = e.target.closest("path");
      if (p) select(Number(p.getAttribute("data-id")));
    });
    sel.addEventListener("change", function () { select(Number(sel.value)); });
    document.querySelectorAll('input[name="metric"]').forEach(function (r) {
      r.addEventListener("change", function () { state.metric = r.value; render(); });
    });
    $("year").addEventListener("input", function (e) { state.year = Number(e.target.value); render(); });
    $("play").addEventListener("click", togglePlay);
    var lastW = 0;
    window.addEventListener("resize", function () {
      var w = Math.round(trend.getBoundingClientRect().width);
      if (w !== lastW) { lastW = w; renderTrend(); }
    });
  }

  // ---------- interaction ----------
  function select(id) {
    state.selected = id;
    $("country").value = String(id);
    render();
  }
  function setHover(id, ev) {
    if (state.hover && paths[state.hover]) paths[state.hover].classList.remove("is-hover");
    state.hover = id;
    if (!id) { tip.hidden = true; return; }
    var p = paths[id];
    p.classList.add("is-hover");
    if (p.parentNode.lastChild !== p) map.appendChild(p); // keep the outline above neighbours
    if (state.selected && paths[state.selected]) map.appendChild(paths[state.selected]);
    drawTip(id, ev);
  }
  function onMove(e) {
    var p = e.target.closest && e.target.closest("path");
    var id = p && !p.classList.contains("nodata") ? Number(p.getAttribute("data-id")) : null;
    if (id !== state.hover) setHover(id, e); else if (id) placeTip(e);
  }
  function drawTip(id, ev) {
    var c = byId[id], rows = ["pop", "fert", "age"].map(function (m) {
      return '<div class="row' + (m === state.metric ? " on" : "") + '"><span>' + METRICS[m].label + "</span><span>" +
        fmtValue(m, valueAt(c, m, state.year)) + "</span></div>";
    }).join("");
    tip.innerHTML = "<strong>" + c.n + " in " + state.year + "</strong>" + rows;
    tip.hidden = false;
    placeTip(ev);
  }
  function placeTip(ev) {
    if (!ev) return;
    var box = map.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
    var x = ev.clientX - box.left + 14, y = ev.clientY - box.top + 14;
    if (x + w > box.width) x = ev.clientX - box.left - w - 14;
    if (y + h > box.height) y = ev.clientY - box.top - h - 14;
    tip.style.left = Math.max(0, x) + "px";
    tip.style.top = Math.max(0, y) + "px";
  }
  function togglePlay() {
    var btn = $("play");
    if (state.timer) { stop(); return; }
    if (state.year >= 2100) state.year = FIRST_YEAR;
    btn.textContent = "Pause";
    btn.setAttribute("aria-pressed", "true");
    state.timer = setInterval(function () {
      state.year += 1;
      render();
      if (state.year >= 2100) stop();
    }, 130);
  }
  function stop() {
    clearInterval(state.timer);
    state.timer = null;
    $("play").textContent = "Play";
    $("play").setAttribute("aria-pressed", "false");
  }

  // ---------- drawing ----------
  function render() {
    var m = METRICS[state.metric], year = state.year, n = m.names.length;
    $("year").value = year;
    $("year-out").textContent = year;
    var per = $("period");
    per.textContent = year <= LAST_ESTIMATE ? "UN estimate" : "UN projection";
    per.classList.toggle("is-estimate", year <= LAST_ESTIMATE);

    var i = year - FIRST_YEAR;
    $("kpi-pop").textContent = fmtPop(data.world.p[i]);
    $("kpi-fert").textContent = (data.world.f[i] / 100).toFixed(2);
    $("kpi-age").textContent = (data.world.a[i] / 10).toFixed(1) + " years";

    $("map-title").textContent = m.label + " by country, " + year;
    data.countries.forEach(function (c) {
      var p = paths[c.i];
      if (!p) return;
      p.style.fill = ramp(classOf(state.metric, valueAt(c, state.metric, year)), n);
      p.classList.toggle("is-selected", c.i === state.selected);
    });
    if (state.selected && paths[state.selected]) map.appendChild(paths[state.selected]);

    legend.innerHTML = m.names.map(function (name, k) {
      return '<li><i style="background:' + ramp(k, n) + '"></i>' + name + "</li>";
    }).join("");

    renderRank();
    renderTrend();
    if (state.hover) drawTip(state.hover);
  }

  function renderRank() {
    var m = METRICS[state.metric], year = state.year;
    $("rank-title").textContent = m.rank + ", " + year;
    var list = data.countries.map(function (c) { return { c: c, v: valueAt(c, state.metric, year) }; })
      .sort(function (a, b) { return b.v - a.v; }).slice(0, 10);
    var top = list[0].v || 1;
    rankEl.innerHTML = list.map(function (r, k) {
      return '<li><button type="button" data-id="' + r.c.i + '" aria-pressed="' + (r.c.i === state.selected) + '">' +
        '<span class="pos">' + (k + 1) + '</span><span><span class="name">' + r.c.n + '</span>' +
        '<span class="bar"><b style="width:' + Math.max(2, (r.v / top) * 100).toFixed(1) + '%"></b></span></span>' +
        '<span class="val">' + fmtValue(state.metric, r.v, true) + "</span></button></li>";
    }).join("");
    rankEl.querySelectorAll("button").forEach(function (b) {
      b.addEventListener("click", function () { select(Number(b.getAttribute("data-id"))); });
    });
  }

  function niceMax(v) {
    var pow = Math.pow(10, Math.floor(Math.log10(v))), f = v / pow;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * pow;
  }

  function renderTrend() {
    var m = METRICS[state.metric], c = state.selected ? byId[state.selected] : { n: "World", p: data.world.p, f: data.world.f, a: data.world.a };
    var vals = c[m.key], W = Math.max(300, Math.round(trend.getBoundingClientRect().width) || 720), H = 250, L = 52, R = 14, T = 20, B = 30;
    trend.setAttribute("viewBox", "0 0 " + W + " " + H);
    var max = niceMax(Math.max.apply(null, vals)), steps = 4;
    var x = function (yr) { return L + ((yr - FIRST_YEAR) / 150) * (W - L - R); };
    var y = function (v) { return T + (1 - v / max) * (H - T - B); };
    var out = "";

    out += '<rect class="proj-zone" x="' + x(LAST_ESTIMATE + 0.5) + '" y="' + T + '" width="' + (W - R - x(LAST_ESTIMATE + 0.5)) + '" height="' + (H - T - B) + '"></rect>';
    out += '<text class="zone-label" x="' + (W - R - 6) + '" y="' + (T + 14) + '" text-anchor="end">UN projection</text>';
    for (var s = 0; s <= steps; s++) {
      var tv = (max / steps) * s, ty = y(tv);
      out += '<line class="grid-line" x1="' + L + '" x2="' + (W - R) + '" y1="' + ty + '" y2="' + ty + '"></line>';
      var lab = state.metric === "pop" ? fmtPop(tv, true) : (state.metric === "age" ? Math.round(tv / m.div) : (tv / m.div).toFixed(1));
      out += '<text class="tick" x="' + (L - 8) + '" y="' + (ty + 4) + '" text-anchor="end">' + lab + "</text>";
    }
    [1950, 2000, 2050, 2100].forEach(function (yr) {
      out += '<text class="tick" x="' + x(yr) + '" y="' + (H - 8) + '" text-anchor="' + (yr === 1950 ? "start" : yr === 2100 ? "end" : "middle") + '">' + yr + "</text>";
    });

    var pt = function (k) { return x(FIRST_YEAR + k).toFixed(1) + " " + y(vals[k]).toFixed(1); };
    var est = [], proj = [];
    for (var k = 0; k < vals.length; k++) {
      if (FIRST_YEAR + k <= LAST_ESTIMATE) est.push(pt(k));
      if (FIRST_YEAR + k >= LAST_ESTIMATE) proj.push(pt(k));
    }
    out += '<polyline class="est" points="' + est.join(" ") + '"></polyline>';
    out += '<polyline class="proj" points="' + proj.join(" ") + '"></polyline>';

    var cy = y(vals[state.year - FIRST_YEAR]), cx = x(state.year);
    out += '<line class="now-line" x1="' + cx + '" x2="' + cx + '" y1="' + T + '" y2="' + (H - B) + '"></line>';
    out += '<circle class="now-dot" cx="' + cx + '" cy="' + cy + '" r="5.5"></circle>';
    var anchor = cx > W - 140 ? "end" : "start", dx = anchor === "end" ? -10 : 10;
    out += '<text class="now-label" x="' + (cx + dx) + '" y="' + Math.max(T + 12, cy - 10) + '" text-anchor="' + anchor + '">' +
      fmtValue(state.metric, vals[state.year - FIRST_YEAR], true) + "</text>";
    trend.innerHTML = out;

    $("trend-title").textContent = c.n + ": " + m.label.toLowerCase() + ", 1950 to 2100";
    var first = vals[0], last = vals[vals.length - 1], peakIdx = vals.indexOf(Math.max.apply(null, vals));
    $("trend-sum").textContent = c.n + " goes from " + fmtValue(state.metric, first) + " in 1950 to " +
      fmtValue(state.metric, vals[LAST_ESTIMATE - FIRST_YEAR]) + " in 2023 (UN estimate) and " + fmtValue(state.metric, last) +
      " in 2100 (UN projection)." + (peakIdx > 0 && peakIdx < vals.length - 1 ? " The highest value is in " + (FIRST_YEAR + peakIdx) + "." : "");
  }

  // ---------- start ----------
  fetch("data.json")
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (d) {
      data = d;
      build();
      // Shapes with no matching country data (none today) are drawn grey.
      Object.keys(paths).forEach(function (id) { if (!byId[id]) paths[id].classList.add("nodata"); });
      select(0);
    })
    .catch(function () {
      map.insertAdjacentHTML("afterend", '<p class="notice">The population data could not be loaded. Reload the page to try again.</p>');
    });
})();
