(function () {
  var root = document.documentElement;
  root.classList.remove('no-js');

  // Illustrative demand: orders = 100 - 10 * price, unit cost = 2.
  var COST = 2, A = 100, B = 10;
  var X0 = 44, X1 = 456, Y0 = 268, Y1 = 28;      // plot box in SVG units
  var PMIN = 2, PMAX = 10, PROFIT_MAX = 180;

  function orders(p) { return Math.max(0, A - B * p); }
  function profit(p) { return (p - COST) * orders(p); }
  function sx(p) { return X0 + (p - PMIN) / (PMAX - PMIN) * (X1 - X0); }
  function sy(v) { return Y0 - v / PROFIT_MAX * (Y0 - Y1); }

  var line = document.getElementById('curve-line');
  var dot = document.getElementById('curve-dot');
  var guide = document.getElementById('curve-guide');
  var ring = document.getElementById('curve-opt');
  var slider = document.getElementById('price');
  if (!line || !slider) return;

  var d = '';
  for (var p = PMIN; p <= PMAX + 0.001; p += 0.1) {
    d += (d ? 'L' : 'M') + sx(p).toFixed(1) + ' ' + sy(profit(p)).toFixed(1);
  }
  line.setAttribute('d', d);

  var best = (A / B + COST) / 2;                  // profit-maximising price
  ring.setAttribute('cx', sx(best));
  ring.setAttribute('cy', sy(profit(best)));

  var outOrders = document.getElementById('out-orders');
  var outProfit = document.getElementById('out-profit');
  var outElast = document.getElementById('out-elast');
  var verdict = document.getElementById('verdict');
  var priceLabel = document.getElementById('price-label');

  function update() {
    var price = parseFloat(slider.value);
    var q = orders(price), pr = profit(price);
    var e = q > 0 ? -B * price / q : null;

    dot.setAttribute('cx', sx(price));
    dot.setAttribute('cy', sy(pr));
    guide.setAttribute('x1', sx(price));
    guide.setAttribute('x2', sx(price));
    guide.setAttribute('y1', sy(pr));

    priceLabel.textContent = '€' + price.toFixed(2);
    outOrders.textContent = Math.round(q);
    outProfit.textContent = '€' + Math.round(pr);
    outElast.textContent = e === null ? 'n/a' : e.toFixed(2).replace('-', '−');

    slider.setAttribute('aria-valuetext', '€' + price.toFixed(2));
    if (Math.abs(price - best) < 0.15) {
      verdict.textContent = 'Profit peaks here. A further price rise loses more in orders than it gains per order.';
    } else if (price < best) {
      verdict.textContent = 'Below the peak. Demand can absorb a higher price, so profit still rises.';
    } else {
      verdict.textContent = 'Past the peak. Orders fall faster than margin per order grows.';
    }
  }

  slider.addEventListener('input', update);
  update();
})();
