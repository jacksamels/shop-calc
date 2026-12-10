(function () {
  const { MM_PER_IN, parseNumber, formatInches, formatFeetInches, trimDecimal, evaluate } = window.WC;
  const $ = (id) => document.getElementById(id);
  const store = {
    get(k, d) { try { const v = localStorage.getItem('wc.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem('wc.' + k, JSON.stringify(v)); } catch {} },
  };

  // ---------- Tabs ----------
  document.getElementById('tabbar').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-view]');
    if (!b) return;
    document.querySelectorAll('#tabbar button').forEach((x) => x.classList.toggle('active', x === b));
    document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === 'view-' + b.dataset.view));
  });

  // ---------- Calculator state ----------
  // tokens: {type:'num', text, mm?} | {type:'op', op}
  // A number token is a LENGTH if it starts the expression or follows + or −.
  // Numbers after × or ÷ are plain counts (24″ × 3 = 72″), so they never get converted.
  let unit = store.get('unit', 'in');
  let denom = store.get('denom', 16);
  let tokens = [];
  let fresh = false; // true right after "=": typing a digit starts a new calculation
  let history = store.get('history', []);

  const isOp = (t) => t && t.type === 'op';
  const last = () => tokens[tokens.length - 1];
  const isLength = (i) => i === 0 || (isOp(tokens[i - 1]) && (tokens[i - 1].op === '+' || tokens[i - 1].op === '−'));

  function tokenValue(t, i) {
    if (t.mm != null && isLength(i)) return unit === 'in' ? t.mm / MM_PER_IN : t.mm;
    return parseNumber(t.text);
  }

  function toMm(v) { return unit === 'in' ? v * MM_PER_IN : v; }

  function lengthText(mm) {
    // Text shown inside the expression for a converted or computed length.
    if (unit === 'mm') return trimDecimal(mm, 2);
    const inches = mm / MM_PER_IN;
    const f = formatInches(inches, 64);
    return f.approx ? trimDecimal(inches, 4) : f.text;
  }

  function current() {
    const vals = tokens.map((t, i) => (t.type === 'num' ? { type: 'num', value: tokenValue(t, i) } : t));
    // Drop an unfinished trailing number (like "3 " or "5/") so the live result still shows.
    while (vals.length && vals[vals.length - 1].type === 'num' && !isFinite(vals[vals.length - 1].value)) vals.pop();
    return evaluate(vals);
  }

  // ---------- Input ----------
  function press(k) {
    if (/^\d$/.test(k)) return typeDigit(k);
    switch (k) {
      case '.': return typeDot();
      case 'frac': return typeFrac();
      case 'space': return typeSpace();
      case '+': case '−': case '×': case '÷': return typeOp(k);
      case '=': return equals();
      case 'C': tokens = []; fresh = false; return;
      case 'back': return backspace();
    }
  }

  function numToken() {
    if (fresh) { tokens = []; fresh = false; }
    let t = last();
    if (!t || isOp(t)) { t = { type: 'num', text: '' }; tokens.push(t); }
    if (t.mm != null) { t.text = ''; delete t.mm; } // typing over a converted value starts it fresh
    return t;
  }

  function typeDigit(d) {
    const t = numToken();
    if (t.text === '0') t.text = d; else t.text += d;
  }
  function typeDot() {
    const t = numToken();
    if (/[.\/ ]/.test(t.text)) return;
    t.text = (t.text || '0') + '.';
  }
  function typeFrac() {
    const t = numToken();
    if (!/\d$/.test(t.text) || /[.\/]/.test(t.text)) return;
    t.text += '/';
  }
  function typeSpace() {
    const t = numToken();
    if (!/^\d+$/.test(t.text)) return; // only after a whole number: "3 " then "5/8"
    t.text += ' ';
  }
  function typeOp(op) {
    fresh = false;
    const t = last();
    if (!t) { // start from the last answer if there is nothing typed
      return;
    }
    if (isOp(t)) { t.op = op; return; }
    if (!isFinite(parseNumber(t.text)) && t.mm == null) return;
    tokens.push({ type: 'op', op });
  }
  function backspace() {
    fresh = false;
    const t = last();
    if (!t) return;
    if (isOp(t)) { tokens.pop(); return; }
    if (t.mm != null) { tokens.pop(); return; }
    t.text = t.text.slice(0, -1);
    if (!t.text) tokens.pop();
  }
  function equals() {
    if (tokens.length < 2) return;
    const v = current();
    if (!isFinite(v)) return;
    const exprText = exprString();
    const mm = toMm(v);
    history.unshift({ expr: exprText, mm, unit, at: Date.now() });
    history = history.slice(0, 50);
    store.set('history', history);
    tokens = [{ type: 'num', text: lengthText(mm), mm }];
    fresh = true;
  }

  // ---------- Unit switch ----------
  function setUnit(u) {
    if (u === unit) return;
    // Lock every length in mm before switching so nothing drifts.
    tokens.forEach((t, i) => {
      if (t.type !== 'num' || !isLength(i)) return;
      const v = tokenValue(t, i);
      if (!isFinite(v)) return;
      t.mm = toMm(v);
    });
    unit = u;
    store.set('unit', unit);
    tokens.forEach((t, i) => { if (t.type === 'num' && isLength(i) && t.mm != null) t.text = lengthText(t.mm); });
    document.dispatchEvent(new CustomEvent('wc-unit', { detail: unit }));
  }

  // ---------- Rendering ----------
  const mark = () => (unit === 'in' ? '″' : ' mm');

  function exprString() {
    return tokens.map((t, i) => {
      if (isOp(t)) return ' ' + t.op + ' ';
      return t.text + (isLength(i) && t.text && !/[ \/]$/.test(t.text) ? mark() : '');
    }).join('');
  }

  function describe(mm) {
    // Returns {main, approx, alt[]} for a length in mm, according to the current unit.
    const inches = mm / MM_PER_IN;
    const f = formatInches(inches, denom);
    const inchLine = f.text + '″';
    const decIn = trimDecimal(inches, 4) + '″';
    const ft = Math.abs(inches) >= 12 ? formatFeetInches(inches, denom) : null;
    const mmLine = trimDecimal(mm, 2) + ' mm';
    if (unit === 'in') {
      return { main: inchLine, approx: f.approx, alt: [decIn, ft, mmLine].filter(Boolean) };
    }
    return { main: mmLine, approx: false, alt: [(f.approx ? '≈ ' : '') + inchLine, decIn, ft].filter(Boolean) };
  }

  function render() {
    $('expr').textContent = tokens.length > 1 || fresh ? exprString() || ' ' : ' ';
    const v = current();
    const res = $('result');
    if (!tokens.length || !isFinite(v)) {
      const divZero = tokens.some((t, i) => isOp(t) && t.op === '÷' && tokens[i + 1] && parseNumber(tokens[i + 1].text) === 0);
      res.textContent = divZero ? 'Can’t ÷ 0' : (unit === 'in' ? '0″' : '0 mm');
      $('alt').innerHTML = '&nbsp;';
    } else {
      const d = describe(toMm(v));
      res.innerHTML = (d.approx ? '<span class="approx">≈</span>' : '') + bigWhole(d.main);
      $('alt').innerHTML = d.alt.map(escapeHtml).join(' &nbsp;·&nbsp; ');
    }
    if (fresh) $('expr').textContent = (history[0] ? history[0].expr + ' =' : ' ');
    // highlight the pending operator
    document.querySelectorAll('.keys .op').forEach((b) => b.classList.toggle('armed', isOp(last()) && last().op === b.dataset.k));
    document.querySelectorAll('#unitBtn [data-u]').forEach((s) => s.classList.toggle('on', s.dataset.u === unit));
    document.querySelectorAll('#precision button').forEach((b) => b.classList.toggle('on', +b.dataset.denom === denom));
    fitResult();
  }


  // Whole number drawn twice as large as the fraction (or decimals): 3 5/8″ -> big 3, normal 5/8″
  function bigWhole(text) {
    const mm = text.match(/^(.*) mm$/); // mm: the whole number, decimals included, stays one size
    if (mm) return '<span class="w">' + escapeHtml(mm[1]) + '</span><span class="f">mm</span>';
    const m = text.match(/^(-?\d+)?(\s?)(.*)$/);
    const whole = m[1] || '', rest = m[3] || '';
    return (whole ? '<span class="w">' + escapeHtml(whole) + '</span>' : '') +
      (rest ? '<span class="f">' + escapeHtml(rest) + '</span>' : '');
  }

  // Shrink the result only when a long number would not fit the screen width.
  function fitResult() {
    const el = $('result'), box = $('display'), ex = $('expr');
    const fit = () => {
      el.style.fontSize = '';
      const availW = box.clientWidth - 8;
      const availH = box.clientHeight - (ex.hidden ? 0 : ex.offsetHeight) - $('alt').offsetHeight - 28;
      return Math.min(1, availW / el.offsetWidth, availH / el.offsetHeight);
    };
    ex.hidden = false;
    let scale = fit();
    if (scale < 0.7) { ex.hidden = true; scale = fit(); } // small screens: drop the expression line before shrinking the answer too much
    if (scale < 1) el.style.fontSize = (parseFloat(getComputedStyle(el).fontSize) * scale) + 'px';
  }
  window.addEventListener('resize', fitResult);

  function escapeHtml(s) { return String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c])); }

  // ---------- History ----------
  function renderHistory() {
    const ul = $('historyList');
    if (!history.length) { ul.innerHTML = '<li class="empty">No calculations yet</li>'; return; }
    ul.innerHTML = history.map((h, i) => {
      const inches = h.mm / MM_PER_IN;
      const f = formatInches(inches, denom);
      const ans = h.unit === 'in' ? (f.approx ? '≈' : '') + f.text + '″  (' + trimDecimal(h.mm, 2) + ' mm)'
                                  : trimDecimal(h.mm, 2) + ' mm  (' + (f.approx ? '≈' : '') + f.text + '″)';
      return '<li data-i="' + i + '"><small>' + escapeHtml(h.expr) + ' =</small>' + escapeHtml(ans) + '</li>';
    }).join('');
  }

  // ---------- Wiring ----------
  $('keys').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-k]');
    if (!b) return;
    press(b.dataset.k);
    render();
  });
  $('unitBtn').addEventListener('click', () => { setUnit(unit === 'in' ? 'mm' : 'in'); render(); });
  $('precision').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-denom]');
    if (!b) return;
    denom = +b.dataset.denom; store.set('denom', denom); render();
    document.dispatchEvent(new CustomEvent('wc-unit', { detail: unit }));
  });
  $('historyBtn').addEventListener('click', () => { renderHistory(); $('historySheet').hidden = false; });
  $('closeHistory').addEventListener('click', () => { $('historySheet').hidden = true; });
  $('clearHistory').addEventListener('click', () => { history = []; store.set('history', history); renderHistory(); });
  $('historyList').addEventListener('click', (e) => {
    const li = e.target.closest('li[data-i]');
    if (!li) return;
    const h = history[+li.dataset.i];
    tokens = [{ type: 'num', text: lengthText(h.mm), mm: h.mm }];
    fresh = true;
    $('historySheet').hidden = true;
    render();
  });

  // Hardware keyboard support (handy when testing on a computer)
  document.addEventListener('keydown', (e) => {
    if (e.target.closest('input') || !document.getElementById('view-calc').classList.contains('active')) return;
    const map = { '*': '×', 'x': '×', '/': 'frac', '-': '−', '+': '+', '=': '=', 'Enter': '=', 'Backspace': 'back', 'Escape': 'C', '.': '.', ' ': 'space', 'd': '÷' };
    const k = /^\d$/.test(e.key) ? e.key : map[e.key];
    if (!k) return;
    e.preventDefault(); press(k); render();
  });

  // Shared with the other tabs (tabs.js)
  window.WCApp = { unit: () => unit, denom: () => denom, setUnit: (u) => { setUnit(u); render(); } };

  render();

  // ---------- Offline ----------
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
