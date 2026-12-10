// Board Feet, Angles and Spacing tabs.
(function () {
  const { MM_PER_IN, parseNumber, formatInches, formatFeetInches, trimDecimal, spacing } = window.WC;
  const App = window.WCApp;
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = {
    get(k, d) { try { const v = localStorage.getItem('wc.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem('wc.' + k, JSON.stringify(v)); } catch {} },
  };

  // Accept 3 5/8, 3.625, 5/8, 3 5/8", 92 mm, 8/4 ...
  const num = (text) => parseNumber(String(text || '').replace(/(″|"|”|in|mm|'|′|°|\$|%)/gi, '').replace(/,/g, '').trim());
  const deg = (r) => (r * 180) / Math.PI;
  const rad = (d) => (d * Math.PI) / 180;
  const fmtDeg = (d) => (isFinite(d) ? trimDecimal(d, 1) + '°' : '—');
  const money = (n) => '$' + n.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

  // A length in the current unit -> display text
  function fmtLen(v) {
    if (!isFinite(v)) return '—';
    if (App.unit() === 'mm') return trimDecimal(v, 1) + ' mm';
    const f = formatInches(v, App.denom());
    return (f.approx ? '≈' : '') + f.text + '″';
  }
  function subLen(v) {
    if (!isFinite(v)) return '';
    if (App.unit() === 'mm') { const f = formatInches(v / MM_PER_IN, App.denom()); return (f.approx ? '≈' : '') + f.text + '″'; }
    return trimDecimal(v, 3) + '″ · ' + trimDecimal(v * MM_PER_IN, 1) + ' mm';
  }

  // Inputs remember their text
  function bindInputs(root, key, onChange) {
    const saved = store.get(key, {});
    $$('input[data-f]', root).forEach((i) => {
      if (saved[i.dataset.f] != null) i.value = saved[i.dataset.f];
      i.addEventListener('input', () => { save(); onChange(); });
    });
    function save() { const o = {}; $$('input[data-f]', root).forEach((i) => (o[i.dataset.f] = i.value)); store.set(key, o); }
    return save;
  }
  // Segmented control helper
  function seg(root, name, key, def, onChange) {
    const el = $(`.seg[data-seg="${name}"]`, root);
    let val = store.get(key, def);
    const paint = () => $$('button', el).forEach((b) => b.classList.toggle('on', b.dataset.v === String(val)));
    el.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-v]'); if (!b) return;
      val = b.dataset.v; store.set(key, val); paint(); onChange(val);
    });
    paint();
    return () => val;
  }
  const unitLabel = () => (App.unit() === 'mm' ? 'mm' : 'in');

  // Convert length fields when the unit changes
  function convertFields(inputs, to) {
    inputs.forEach((i) => {
      const v = num(i.value); if (!isFinite(v)) return;
      if (to === 'mm') i.value = trimDecimal(v * MM_PER_IN, 1);
      else { const inches = v / MM_PER_IN; const f = formatInches(inches, 64); i.value = f.approx ? trimDecimal(inches, 3) : f.text; }
      i.dispatchEvent(new Event('input'));
    });
  }
  let lastUnit = App.unit();

  // ======================= BOARD FEET =======================
  const board = $('#view-board');
  board.innerHTML = `
    <header class="tabhead"><h1>Board Feet</h1></header>
    <div class="scroller">
      <div class="answer">
        <div class="big"><span id="bfTotal">0</span><small> bd ft</small></div>
        <div class="sub" id="bfSub">&nbsp;</div>
      </div>
      <div class="card">
        <label class="row"><span>Thickness <em>in</em></span><input data-f="t" inputmode="decimal" placeholder="4/4 or 1" autocomplete="off"></label>
        <label class="row"><span>Width <em>in</em></span><input data-f="w" inputmode="decimal" placeholder="6" autocomplete="off"></label>
        <div class="row"><span>Length</span><span class="pair"><input data-f="l" inputmode="decimal" placeholder="8" autocomplete="off">
          <span class="seg mini" data-seg="lunit"><button data-v="ft">ft</button><button data-v="in">in</button></span></span></div>
        <label class="row"><span>How many</span><input data-f="q" inputmode="numeric" placeholder="1" autocomplete="off"></label>
        <label class="row"><span>Price <em>$ / bd ft</em></span><input data-f="p" inputmode="decimal" placeholder="optional" autocomplete="off"></label>
        <div class="row"><span>Waste</span><span class="seg mini" data-seg="waste"><button data-v="0">0%</button><button data-v="10">10%</button><button data-v="15">15%</button><button data-v="20">20%</button></span></div>
      </div>
      <p class="hint">Thickness takes quarters too: 4/4 = 1″, 8/4 = 2″, 5/4 = 1 1/4″.</p>
      <button class="wide" id="bfAdd">Add to lumber list</button>
      <div id="bfList"></div>
    </div>`;
  let bfList = store.get('bfList', []);
  const bfVals = () => {
    const f = (k) => $(`input[data-f="${k}"]`, board).value;
    const t = num(f('t')), w = num(f('w')), lRaw = num(f('l'));
    const q = f('q').trim() === '' ? 1 : num(f('q'));
    const p = num(f('p'));
    const lenIn = getLUnit() === 'ft' ? lRaw * 12 : lRaw;
    const each = (t * w * lenIn) / 144;
    const waste = +getWaste() / 100;
    const total = each * q * (1 + waste);
    return { t, w, lenIn, q, p, each, total, waste };
  };
  function bfRender() {
    const v = bfVals();
    const ok = isFinite(v.total) && v.total > 0;
    $('#bfTotal').textContent = ok ? trimDecimal(v.total, 2) : '0';
    const bits = [];
    if (ok) {
      if (v.q !== 1 || v.waste) bits.push(trimDecimal(v.each, 2) + ' per board');
      if (v.waste) bits.push('incl. ' + Math.round(v.waste * 100) + '% waste');
      if (isFinite(v.p) && v.p > 0) bits.push('<b>' + money(v.total * v.p) + '</b>');
      bits.push(trimDecimal(v.total * 0.00235974, 3) + ' m³');
    }
    $('#bfSub').innerHTML = bits.length ? bits.join(' &nbsp;·&nbsp; ') : 'Enter thickness, width and length';
    $('#bfAdd').disabled = !ok;
    // list
    if (!bfList.length) { $('#bfList').innerHTML = ''; return; }
    const sumBf = bfList.reduce((a, r) => a + r.total, 0);
    const sumCost = bfList.reduce((a, r) => a + (r.cost || 0), 0);
    $('#bfList').innerHTML = `<div class="card list">
      ${bfList.map((r, i) => `<div class="li"><div><b>${r.q} × ${esc(r.label)}</b><small>${trimDecimal(r.total, 2)} bd ft${r.cost ? ' · ' + money(r.cost) : ''}</small></div><button class="x" data-del="${i}" aria-label="Remove">✕</button></div>`).join('')}
      <div class="li total"><div><b>Total ${trimDecimal(sumBf, 2)} bd ft</b>${sumCost ? '<small>' + money(sumCost) + '</small>' : ''}</div><button class="link" id="bfClear">Clear</button></div>
    </div>`;
  }
  const getLUnit = seg(board, 'lunit', 'bfLUnit', 'ft', bfRender);
  const getWaste = seg(board, 'waste', 'bfWaste', '0', bfRender);
  bindInputs(board, 'bfInputs', bfRender);
  $('#bfAdd').addEventListener('click', () => {
    const v = bfVals(); if (!(v.total > 0)) return;
    const f = (k) => $(`input[data-f="${k}"]`, board).value.trim();
    const label = `${f('t')}″ × ${f('w')}″ × ${f('l')}${getLUnit() === 'ft' ? '′' : '″'}`;
    bfList.push({ label, q: v.q, total: v.total, cost: isFinite(v.p) && v.p > 0 ? v.total * v.p : 0 });
    store.set('bfList', bfList); bfRender();
  });
  $('#bfList').addEventListener('click', (e) => {
    const d = e.target.closest('[data-del]');
    if (d) { bfList.splice(+d.dataset.del, 1); store.set('bfList', bfList); bfRender(); }
    if (e.target.id === 'bfClear') { bfList = []; store.set('bfList', bfList); bfRender(); }
  });
  bfRender();

  // ======================= ANGLES =======================
  const ang = $('#view-angles');
  ang.innerHTML = `
    <header class="tabhead"><h1>Angles</h1></header>
    <div class="modebar"><span class="seg" data-seg="amode"><button data-v="frame">Frame</button><button data-v="box">Tilted box</button><button data-v="tri">Triangle</button></span></div>
    <div class="scroller">
      <div class="answer"><div class="big" id="angBig">—</div><div class="sub" id="angSub">&nbsp;</div></div>

      <div data-mode="frame box">
        <div class="card">
          <label class="row"><span>Number of sides</span><input data-f="n" inputmode="numeric" placeholder="4" autocomplete="off"></label>
          <div class="chips" id="nChips">${[3, 4, 5, 6, 8, 10, 12].map((n) => `<button data-n="${n}">${n}</button>`).join('')}</div>
        </div>
      </div>
      <div data-mode="box">
        <div class="card">
          <label class="row"><span>Side tilt <em>° from vertical</em></span><input data-f="tilt" inputmode="decimal" placeholder="15" autocomplete="off"></label>
        </div>
        <p class="hint">0° is a straight-sided box. Planters and tapered boxes are usually 5° to 30°.</p>
      </div>
      <div data-mode="tri">
        <div class="card">
          <label class="row"><span>Rise <em class="u"></em></span><input data-f="rise" data-len inputmode="decimal" placeholder="6" autocomplete="off"></label>
          <label class="row"><span>Run <em class="u"></em></span><input data-f="run" data-len inputmode="decimal" placeholder="12" autocomplete="off"></label>
        </div>
        <p class="hint">Rise is the height, run is the flat distance. Works for braces, ramps, rafters and stair stringers.</p>
      </div>
      <div class="card info" id="angInfo"></div>
    </div>`;
  const aIn = (k) => num($(`input[data-f="${k}"]`, ang).value);
  function angRender() {
    const mode = getAMode();
    $$('[data-mode]', ang).forEach((el) => (el.hidden = !el.dataset.mode.split(' ').includes(mode)));
    $$('.u', ang).forEach((e) => (e.textContent = unitLabel()));
    const big = $('#angBig'), sub = $('#angSub'), info = $('#angInfo');
    const n = Math.round(aIn('n'));
    const nOk = n >= 3 && n <= 100;
    $$('#nChips button').forEach((b) => b.classList.toggle('on', +b.dataset.n === n));
    if (mode === 'frame') {
      if (!nOk) { big.textContent = '—'; sub.textContent = 'Enter the number of sides (3 or more)'; info.innerHTML = ''; return; }
      const miter = 180 / n;
      big.innerHTML = fmtDeg(miter) + '<small> miter</small>';
      sub.textContent = 'Each corner is ' + fmtDeg(180 - 360 / n) + ' · blade at 90° (no bevel)';
      info.innerHTML = `<p>Set the miter saw to <b>${fmtDeg(miter)}</b> and cut both ends of every piece.</p>
        <p>If your saw or miter gauge reads 90° at square, set it to <b>${fmtDeg(90 - miter)}</b> instead.</p>`;
    } else if (mode === 'box') {
      const tilt = aIn('tilt');
      if (!nOk || !isFinite(tilt) || tilt < 0 || tilt >= 90) { big.textContent = '—'; sub.textContent = nOk ? 'Enter a side tilt from 0° to 89°' : 'Enter the number of sides (3 or more)'; info.innerHTML = ''; return; }
      const half = rad(180 / n), s = rad(tilt);
      const bevel = deg(Math.asin(Math.cos(s) * Math.sin(half)));
      const miter = deg(Math.atan(Math.sin(s) * Math.tan(half)));
      big.innerHTML = fmtDeg(bevel) + '<small> bevel</small> &nbsp;' + fmtDeg(miter) + '<small> miter</small>';
      sub.textContent = n + ' sides, tilted ' + fmtDeg(tilt) + ' from vertical';
      info.innerHTML = `<p>Tilt the blade to <b>${fmtDeg(bevel)}</b> and set the miter to <b>${fmtDeg(miter)}</b>. Both are measured from 0° (a square cut).</p>
        <p>Also rip the top and bottom edges at <b>${fmtDeg(tilt)}</b> so they sit flat.</p>
        <p class="muted">Cut a test joint in scrap first: saw scales are rarely exact.</p>`;
    } else {
      const rise = aIn('rise'), run = aIn('run');
      if (!(rise > 0) || !(run > 0)) { big.textContent = '—'; sub.textContent = 'Enter the rise and the run'; info.innerHTML = ''; return; }
      const a = deg(Math.atan2(rise, run));
      const diag = Math.hypot(rise, run);
      big.innerHTML = fmtDeg(a) + '<small> from flat</small>';
      sub.textContent = 'Diagonal ' + fmtLen(diag);
      const pitch = (rise / run) * 12;
      info.innerHTML = `<p>Diagonal length: <b>${fmtLen(diag)}</b> <span class="muted">(${esc(subLen(diag))})</span></p>
        <p>Angle at the bottom: <b>${fmtDeg(a)}</b> · angle at the top: <b>${fmtDeg(90 - a)}</b></p>
        <p>Slope: <b>${trimDecimal(pitch, 2)} in 12</b> · ${trimDecimal((rise / run) * 100, 1)}% grade</p>
        <p class="muted">For a brace cut each end at ${fmtDeg(a)} and ${fmtDeg(90 - a)} on the miter saw.</p>`;
    }
  }
  const getAMode = seg(ang, 'amode', 'angMode', 'frame', angRender);
  bindInputs(ang, 'angInputs', angRender);
  $('#nChips').addEventListener('click', (e) => {
    const b = e.target.closest('[data-n]'); if (!b) return;
    const i = $('input[data-f="n"]', ang); i.value = b.dataset.n; i.dispatchEvent(new Event('input'));
  });
  angRender();

  // ======================= SPACING =======================
  const sp = $('#view-spacing');
  sp.innerHTML = `
    <header class="tabhead"><h1>Spacing</h1><button class="unit" id="spUnit"><span data-u="in">in</span><span class="swap">⇄</span><span data-u="mm">mm</span></button></header>
    <div class="scroller">
      <div class="answer"><div class="big" id="spBig">—</div><div class="sub" id="spSub">&nbsp;</div></div>
      <div class="card">
        <label class="row"><span>Total space <em class="u"></em></span><input data-f="total" data-len inputmode="decimal" placeholder="36" autocomplete="off"></label>
        <label class="row"><span>Width of each item <em class="u"></em></span><input data-f="item" data-len inputmode="decimal" placeholder="3/4" autocomplete="off"></label>
        <div class="row"><span>I know the</span><span class="seg mini" data-seg="spmode"><button data-v="count">count</button><button data-v="gap">max gap</button></span></div>
        <label class="row" data-sp="count"><span>Number of items</span><input data-f="count" inputmode="numeric" placeholder="5" autocomplete="off"></label>
        <label class="row" data-sp="gap"><span>Max gap <em class="u"></em></span><input data-f="maxgap" data-len inputmode="decimal" placeholder="4" autocomplete="off"></label>
        <div class="row col"><span>Ends</span><span class="seg mini" data-seg="ends"><button data-v="gap">gap at both ends</button><button data-v="flush">items at both ends</button></span></div>
      </div>
      <p class="hint" id="spHint"></p>
      <div class="card list" id="spList"></div>
    </div>`;
  const sIn = (k) => num($(`input[data-f="${k}"]`, sp).value);
  function spRender() {
    $$('.u', sp).forEach((e) => (e.textContent = unitLabel()));
    $$('#spUnit [data-u]').forEach((s) => s.classList.toggle('on', s.dataset.u === App.unit()));
    const mode = getSpMode(), ends = getEnds() === 'gap';
    $$('[data-sp]', sp).forEach((el) => (el.hidden = el.dataset.sp !== mode));
    $('#spHint').textContent = ends
      ? 'Gap at both ends: equal space before the first item, between items, and after the last (shelves in a cabinet, balusters between posts).'
      : 'Items at both ends: the first and last item sit flush with the ends (slats on a gate, fence boards).';
    const total = sIn('total'), item = $(`input[data-f="item"]`, sp).value.trim() === '' ? 0 : sIn('item');
    const big = $('#spBig'), sub = $('#spSub'), list = $('#spList');
    const fail = (msg) => { big.textContent = '—'; sub.textContent = msg; list.innerHTML = ''; list.hidden = true; };
    if (!(total > 0)) return fail('Enter the total space');
    if (!(item >= 0)) return fail('Enter the width of each item');
    let count;
    if (mode === 'count') {
      count = Math.round(sIn('count'));
      if (!(count >= 1)) return fail('Enter how many items');
    } else {
      const g = sIn('maxgap');
      if (!(g > 0)) return fail('Enter the largest gap you want');
      count = Math.max(ends ? 1 : 2, Math.ceil(ends ? (total - g) / (item + g) - 1e-9 : (total + g) / (item + g) - 1e-9));
    }
    if (!ends && count < 2) return fail('Need at least 2 items when they sit at both ends');
    const r = spacing(total, item, count, ends);
    if (!r || r.gap < 0) return fail('Those items are wider than the space (' + fmtLen(count * item) + ' of items)');
    big.innerHTML = esc(fmtLen(r.gap)) + '<small> gap</small>';
    sub.textContent = count + ' items · ' + (count - 1 + (ends ? 2 : 0)) + ' gaps · ' + fmtLen(r.onCenter) + ' on center';
    list.hidden = false;
    list.innerHTML = '<div class="li head"><b>Mark from the left end</b></div>' + r.starts.map((s, i) =>
      `<div class="li"><div><b>#${i + 1}</b> <span class="muted">left edge</span> ${esc(fmtLen(s))}</div><div class="muted">center ${esc(fmtLen(r.centers[i]))}</div></div>`).join('');
  }
  const getSpMode = seg(sp, 'spmode', 'spMode', 'count', spRender);
  const getEnds = seg(sp, 'ends', 'spEnds', 'gap', spRender);
  bindInputs(sp, 'spInputs', spRender);
  $('#spUnit').addEventListener('click', () => App.setUnit(App.unit() === 'in' ? 'mm' : 'in'));

  // Unit or precision changed anywhere
  document.addEventListener('wc-unit', () => {
    const u = App.unit();
    if (u !== lastUnit) { convertFields($$('input[data-len]'), u); lastUnit = u; }
    bfRender(); angRender(); spRender();
  });
  spRender();
})();
