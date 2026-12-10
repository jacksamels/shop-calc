// Pure helpers for lengths, fractions and expression evaluation.
// Works in the browser (attaches to window.WC) and in Node (module.exports) for tests.
(function (root) {
  const MM_PER_IN = 25.4;

  function gcd(a, b) { while (b) { [a, b] = [b, a % b]; } return a; }

  // Parse "3", "3.5", "5/8", "3 5/8", "-1 1/2". Returns NaN when incomplete or invalid.
  function parseNumber(text) {
    if (text == null) return NaN;
    let s = String(text).trim();
    if (!s) return NaN;
    let sign = 1;
    if (s[0] === '-') { sign = -1; s = s.slice(1).trim(); }
    let m;
    if ((m = s.match(/^(\d+)\s+(\d+)\/(\d+)$/))) {
      const d = +m[3];
      if (!d) return NaN;
      return sign * (+m[1] + +m[2] / d);
    }
    if ((m = s.match(/^(\d+)\/(\d+)$/))) {
      const d = +m[2];
      if (!d) return NaN;
      return sign * (+m[1] / d);
    }
    if (/^(\d+\.?\d*|\.\d+)$/.test(s)) return sign * parseFloat(s);
    return NaN;
  }

  // Round inches to the nearest 1/denom and return parts.
  function toFraction(inches, denom) {
    const sign = inches < 0 ? -1 : 1;
    const ticks = Math.round(Math.abs(inches) * denom);
    const whole = Math.floor(ticks / denom);
    let num = ticks % denom;
    let den = denom;
    if (num) { const g = gcd(num, den); num /= g; den /= g; }
    const rounded = sign * ticks / denom;
    const exact = Math.abs(rounded - inches) < 1e-9;
    return { sign: ticks === 0 ? 1 : sign, whole, num, den, rounded, exact };
  }

  function fractionText(f) {
    let t = '';
    if (f.whole || !f.num) t += f.whole;
    if (f.num) t += (t ? ' ' : '') + f.num + '/' + f.den;
    return (f.sign < 0 ? '-' : '') + t;
  }

  // "3 5/8" (no unit mark). approx flag tells the UI to show ≈.
  function formatInches(inches, denom) {
    const f = toFraction(inches, denom);
    return { text: fractionText(f), approx: !f.exact };
  }

  // 73.5 -> 6' 1 1/2"
  function formatFeetInches(inches, denom) {
    const f = toFraction(inches, denom);
    const total = Math.abs(f.rounded);
    const feet = Math.floor(total / 12 + 1e-9);
    const rest = total - feet * 12;
    const rf = toFraction(rest, denom);
    const sign = f.sign < 0 ? '-' : '';
    return sign + feet + "′ " + fractionText(rf) + '″';
  }

  function trimDecimal(n, places) {
    if (!isFinite(n)) return '—';
    const f = Math.pow(10, places);
    const s = (Math.round((n + Math.sign(n) * 1e-9) * f) / f).toFixed(places);
    return s.includes('.') ? s.replace(/\.?0+$/, '') : s;
  }

  // Evaluate tokens: [{type:'num', value}, {type:'op', op:'+'}...]
  // Standard precedence: × ÷ before + −. Trailing operator is ignored.
  function evaluate(tokens) {
    const t = tokens.slice();
    while (t.length && t[t.length - 1].type === 'op') t.pop();
    if (!t.length) return NaN;
    // first pass: × ÷
    const terms = [];
    const ops = [];
    let cur = t[0].value;
    for (let i = 1; i < t.length; i += 2) {
      const op = t[i].op, v = t[i + 1].value;
      if (op === '×') cur *= v;
      else if (op === '÷') cur = v === 0 ? NaN : cur / v;
      else { terms.push(cur); ops.push(op); cur = v; }
    }
    terms.push(cur);
    let r = terms[0];
    for (let i = 0; i < ops.length; i++) r = ops[i] === '+' ? r + terms[i + 1] : r - terms[i + 1];
    return r;
  }

  // Spacing helper (used later by the Spacing tab).
  // Evenly space `count` items of width `itemW` across `total`.
  // gapsAtEnds: true -> count+1 equal gaps (gap at both ends), false -> count-1 gaps (items flush to the ends).
  function spacing(total, itemW, count, gapsAtEnds) {
    const gaps = gapsAtEnds ? count + 1 : count - 1;
    if (count < 1 || gaps < 1) return null;
    const gap = (total - count * itemW) / gaps;
    const starts = [];
    for (let i = 0; i < count; i++) starts.push((gapsAtEnds ? gap : 0) + i * (itemW + gap));
    return { gap, starts, centers: starts.map(s => s + itemW / 2), onCenter: itemW + gap };
  }

  const api = { MM_PER_IN, parseNumber, toFraction, formatInches, formatFeetInches, trimDecimal, evaluate, spacing };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.WC = api;
})(typeof window !== 'undefined' ? window : globalThis);
