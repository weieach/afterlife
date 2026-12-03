(() => {
  'use strict';

  const $ = (sel) => document.querySelector(sel);
  const STORE = window.STORE;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  /* ---------- text: one language, the browser's (Chinese if it prefers Chinese, else English);
     only the logo shows both, as everywhere on the site ---------- */

  const CONTENT = window.SURVEY_CONTENT;
  // The 中文 / EN switch in the header (and the survey's) keeps its choice under LANG_KEY, which
  // wins over the browser's. ?lang=zh or ?lang=en in the address overrides both, to preview.
  const LANG_KEY = 'afterlife-lang';
  const KEEP_MONEY = 'afterlife-store-keep-money'; // one reload's worth (sessionStorage): see MONEY_KEYS
  const asked = new URLSearchParams(location.search).get('lang');
  const chosen = (() => { try { return localStorage.getItem(LANG_KEY); } catch (_) { return null; } })();
  const LANG = asked === 'zh' || asked === 'en' ? asked
    : chosen === 'zh' || chosen === 'en' ? chosen
    : /^zh\b/i.test(navigator.languages?.[0] || navigator.language || '') ? 'zh' : 'en';
  document.documentElement.lang = LANG === 'zh' ? 'zh-CN' : 'en';
  // switching: kept, and the page drawn again in it. The money is normally gone on a reload
  // (below), but not this one: KEEP_MONEY tells the next load to keep it.
  document.querySelectorAll('.lang-switch [data-lang]').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.dataset.lang === LANG));
    btn.addEventListener('click', () => {
      if (btn.dataset.lang === LANG) return;
      let kept = false;
      try { localStorage.setItem(LANG_KEY, btn.dataset.lang); kept = true; } catch (_) { /* storage unavailable */ }
      try { sessionStorage.setItem(KEEP_MONEY, '1'); } catch (_) { /* storage unavailable */ }
      const url = new URL(location.href);
      url.searchParams.delete('lang');
      if (!kept) url.searchParams.set('lang', btn.dataset.lang); // storage off: the address carries it
      location.replace(url.href);
    });
  });
  const lookup = (obj, path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), obj);

  function t(path, l = 'en', vars) {
    let s = lookup(CONTENT[l] || {}, path);
    if (s == null) s = lookup(CONTENT.en, path);
    if (s == null) return path;
    if (vars && typeof s === 'string') s = s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
    return s;
  }
  const pair = (path, vars) => [t(path, 'en', vars), t(path, 'zh', vars)]; // the paper models' sheets keep both
  const say = (path, vars) => t(path, LANG, vars); // a string in the page's language

  // the text in the page's language, as the element's own text (so it takes the element's main
  // style, not the second-line look the bilingual layout gives its English)
  function fillOne(node, text, lang = LANG) {
    node.classList.remove('bi');
    node.lang = lang === 'zh' ? 'zh-CN' : 'en';
    node.textContent = text;
    return node;
  }
  // both languages, Chinese over English: the logo only
  function fillBoth(node, en, zh) {
    const parts = [[zh !== en && zh, 'zh'], [en, 'en']].filter(([text]) => text).map(([text, l]) => {
      const span = document.createElement('span');
      span.className = `bi__${l}`;
      span.lang = l === 'zh' ? 'zh-CN' : 'en';
      span.textContent = text;
      return span;
    });
    node.classList.add('bi');
    node.replaceChildren(...parts);
    return node;
  }
  const fill = (node, path, vars) => fillOne(node, say(path, vars));

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  /* ---------- the catalogue (the survey's items, cutouts and category colours) ---------- */

  const IMAGES = window.SURVEY_IMAGES || {};
  const COLORS = IMAGES.colors || {};
  const zhNames = new Map((CONTENT.zh?.items || []).map((it) => [it.id, it.name]));
  const catalogue = new Map((CONTENT.en.items || []).map((it, i) => [it.id, { ...it, order: i, zh: zhNames.get(it.id) || '' }]));

  function cutoutUrl(id) {
    const item = catalogue.get(id);
    const file = IMAGES.files?.[id];
    if (!item || !file) return null;
    const folder = IMAGES.folders?.[item.category];
    return new URL((IMAGES.base || '') + (folder ? `${folder}/` : '') + file, document.baseURI).href;
  }

  // the deeper shade of a category colour, for text (as in the gallery)
  function deepen(hex) {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
    const sat = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
    const hue = !d ? 0 : max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return `hsl(${Math.round(hue * 60 + 360) % 360} ${Math.round(Math.min(1, sat * 1.15 + 0.1) * 100)}% ${Math.round(l * 52)}%)`;
  }

  // "$2.00" for prices; whole amounts without the cents ("$1,000,000,000"), else with them
  const cents = new Intl.NumberFormat('en-US', { style: 'currency', currency: STORE.currency || 'USD' });
  const whole = new Intl.NumberFormat('en-US', { style: 'currency', currency: STORE.currency || 'USD', maximumFractionDigits: 0 });
  const money = (x) => cents.format(x);
  const amount = (x) => (Number.isInteger(Math.round(x * 100) / 100) ? whole : cents).format(x);
  const digits = (x) => new Intl.NumberFormat('en-US').format(x); // 1,000,000,000
  const priceOf = (id) => STORE.prices[id] ?? STORE.categoryPrices[catalogue.get(id)?.category] ?? 2;

  // Everything the page, the PDF and the fire need to know about one good.
  function good(id, count = 0) {
    const item = catalogue.get(id);
    const color = COLORS[item.category] || '#f2f2f2';
    return { id, en: item.name, zh: item.zh, category: item.category, color, deep: deepen(color), src: cutoutUrl(id), price: priceOf(id), count, model: STORE.models[id] || null };
  }

  /* ---------- the selection: the most-picked items in published wishlists ---------- */

  // Each item's number of picks, ties going to the one picked most recently, then catalogue order.
  // Write-ins, retired items and items without a cutout can't be sold.
  function rank(rows) {
    const tally = new Map();
    for (const r of rows) {
      const at = Date.parse(r.created_at) || 0;
      for (const id of new Set((r.picks || []).map((p) => p.id))) {
        const item = catalogue.get(id);
        if (!item || item.retired || !IMAGES.files?.[id]) continue;
        const s = tally.get(id) || { count: 0, last: 0 };
        s.count += 1;
        s.last = Math.max(s.last, at);
        tally.set(id, s);
      }
    }
    const top = [...tally]
      .sort(([a, x], [b, y]) => y.count - x.count || y.last - x.last || catalogue.get(a).order - catalogue.get(b).order)
      .slice(0, STORE.size)
      .map(([id, s]) => good(id, s.count));
    // too few answers yet: the rest from the fallback list
    for (const id of STORE.fallback) {
      if (top.length >= STORE.size) break;
      if (catalogue.has(id) && !top.some((g) => g.id === id)) top.push(good(id));
    }
    return top;
  }

  /* ---------- balance: $0 until the promo is claimed ---------- */

  // The money doesn't outlast the page: every load starts at $0 with the promo to come, and no
  // money in the machine or on the ground (the cart and the 2D / 3D view are still kept). Only a
  // language switch, which reloads the page, keeps it (KEEP_MONEY, set just before).
  const MONEY_KEYS = ['afterlife-store-balance', 'afterlife-store-promo', 'afterlife-store-credit', 'afterlife-store-loose'];
  let keepMoney = false;
  try { keepMoney = !!sessionStorage.getItem(KEEP_MONEY); sessionStorage.removeItem(KEEP_MONEY); } catch (_) { /* unavailable */ }
  if (!keepMoney) {
    try { MONEY_KEYS.forEach((key) => localStorage.removeItem(key)); } catch (_) { /* unavailable: nothing was kept */ }
  }

  const BALANCE_KEY = 'afterlife-store-balance';
  const PROMO_KEY = 'afterlife-store-promo'; // '' (not yet shown) | 'rejected' | 'claimed'
  const GIFT = 1e9; // the promo: a billion hell dollars
  const read = (key) => { try { return localStorage.getItem(key); } catch (_) { return null; } };
  const write = (key, value) => { try { localStorage.setItem(key, value); } catch (_) { /* storage unavailable */ } };
  const toCents = (x) => Math.round(x * 100) / 100;

  let balance = Math.max(0, Number(read(BALANCE_KEY)) || 0);
  let promoState = read(PROMO_KEY) || '';
  let shown = balance; // what the header shows while it counts up or down
  let countRaf = 0;

  function setBalance(value) {
    balance = Math.max(0, toCents(value));
    write(BALANCE_KEY, String(balance));
    countTo(balance);
  }

  // the header's figure runs to the new balance (at once when motion is reduced)
  function countTo(target) {
    cancelAnimationFrame(countRaf);
    const from = shown, start = performance.now(), ms = calm.matches ? 0 : 1400;
    const box = $('#balance');
    box.classList.toggle('is-up', target > from);
    const tick = (now) => {
      const p = ms ? Math.min(1, (now - start) / ms) : 1;
      const e = 1 - Math.pow(1 - p, 3);
      shown = p < 1 ? from + (target - from) * e : target;
      $('#balance-value').textContent = p < 1 ? whole.format(Math.round(shown)) : amount(shown);
      if (p < 1) countRaf = requestAnimationFrame(tick);
      else box.classList.remove('is-up');
    };
    countRaf = requestAnimationFrame(tick);
  }

  /* ---------- pieces of the cart card ---------- */

  let goods = []; // the five on sale (rank())

  function thumb(g, cls) {
    const box = el('span', `thumb ${cls}`);
    box.setAttribute('aria-hidden', 'true');
    box.style.setProperty('--cat', g.color);
    if (g.src) {
      const img = el('img');
      img.alt = '';
      img.draggable = false;
      img.src = g.src;
      box.append(img);
    }
    return box;
  }

  // a good's name, in the page's language
  const nameOf = (g) => (LANG === 'zh' && g.zh ? g.zh : g.en);
  function names(g, cls) {
    const wrap = el('span', cls);
    const zh = LANG === 'zh' && g.zh;
    const one = el('span', `${cls}__en`, nameOf(g)); // the name's main size and colour, in either language
    one.lang = zh ? 'zh-CN' : 'en';
    wrap.append(one);
    return wrap;
  }


  // the header's cart button: how many goods are in the vending machine's cart; it shows and
  // hides the card
  function renderCartButton() {
    const n = [...vended.values()].reduce((a, b) => a + b, 0);
    fill($('#cart-btn'), 'store.cart', { n });
  }
  function bumpCart() {
    const btn = $('#cart-btn');
    btn.classList.remove('is-bumped');
    void btn.offsetWidth; // restart the animation
    btn.classList.add('is-bumped');
  }

  // Tab stays inside the promo or the fire
  function trapFocus(e, root) {
    const focusable = [...root.querySelectorAll('button, a[href], input')].filter((n) => !n.disabled && n.offsetParent);
    if (!focusable.length) return;
    const first = focusable[0], last = focusable[focusable.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
  addEventListener('keydown', (e) => {
    const burning = !$('#burn').hidden;
    const promoOpen = !$('#promo').hidden;
    if (e.key === 'Escape' && promoOpen) rejectPromo();
    if (e.key === 'Tab') {
      if (promoOpen) trapFocus(e, $('#promo'));
      else if (burning) trapFocus(e, $('#burn'));
    }
  });

  /* ---------- sending: the paper models' text, and the burn ---------- */

  const sheetText = () => ({
    brand: pair('brand'),
    steps: pair('store.sheetSteps'),
    safety: pair('store.sheetSafety'),
  });


  // One cutout per good in the order, burnt with the survey's own effect (survey/burn.js): each
  // catches fire round its outline and chars at the edges, then they burn right through one by
  // one, as picks do when the survey moves on.
  const burnBox = $('#burn');
  let fire = null;
  const BURN_FOR = 2600; // ms alight before they start burning through
  const BURN_OUT = 2200; // ms to burn right through (the survey's own)
  const BURN_GAP = 350; // ms between one burning through and the next

  function burnGoods(order, onDone) {
    const pile = $('#burn-pile');
    let stopped = false, finished = false;
    const finish = () => { if (!finished && !stopped) { finished = true; onDone(); } };
    const narrow = innerWidth < 600;
    const box = Math.min(narrow ? 130 : 190, (innerWidth - 64) / Math.min(order.length, narrow ? 2 : 5) - 32);
    const items = order.slice(0, 10).map((g) => ({ g, wrap: el('div', 'burn__item') }));
    pile.replaceChildren(...items.map((it) => it.wrap));

    Promise.all(items.map(({ g, wrap }) => window.STORE_MODEL.loadImage(g.src).then((img) => {
      if (stopped || !img) return null;
      const fit = Math.min(box / img.naturalWidth, box / img.naturalHeight);
      const w = Math.round(img.naturalWidth * fit), h = Math.round(img.naturalHeight * fit);
      Object.assign(wrap.style, { width: `${w}px`, height: `${h}px` });
      if (calm.matches) { wrap.append(Object.assign(img, { className: 'burn__img' })); return null; }
      const [canvas, flames, burnOut] = window.SURVEY_BURN.create(img, w, h, false);
      canvas.className = 'burn__img';
      Object.assign(canvas.style, { width: `${w}px`, height: `${h}px` });
      wrap.append(canvas);
      if (flames) wrap.append(flames);
      return burnOut || null;
    }))).then((burnOuts) => {
      if (stopped) return;
      if (calm.matches) { // reduced motion: they fade away instead
        setTimeout(() => { items.forEach((it) => it.wrap.classList.add('is-gone')); setTimeout(finish, 600); }, 800);
        return;
      }
      setTimeout(() => {
        Promise.all(items.map((it, i) => new Promise((resolve) => setTimeout(() => {
          if (stopped) return resolve();
          const out = burnOuts[i];
          const gone = () => { it.wrap.classList.add('is-gone'); resolve(); };
          if (out) out(BURN_OUT).then(gone);
          else { gone(); } // the cutout couldn't be read: it just fades
        }, i * BURN_GAP)))).then(finish);
      }, BURN_FOR);
    });

    return {
      finish() { // Skip: they fade, and it's done
        items.forEach((it) => it.wrap.classList.add('is-gone'));
        setTimeout(finish, 300);
      },
      stop() {
        stopped = true;
        pile.replaceChildren(); // the burn's own loop ends once its canvas is gone
      },
    };
  }

  function finishBurn() {
    fill($('#burn-title'), 'store.delivered');
    fill($('#burn-desc'), 'store.deliveredDesc');
    $('#burn-skip').hidden = true;
    $('#burn-done').hidden = false;
    $('#burn-done').focus();
  }

  // the full-screen burn, for what the vending machine's cart sends
  function startBurn(order) {
    burnBox.hidden = false;
    document.documentElement.classList.add('is-locked');
    fill($('#burn-title'), 'store.burning');
    $('#burn-desc').replaceChildren();
    $('#burn-skip').hidden = false;
    $('#burn-done').hidden = true;
    $('#burn-skip').focus();
    fire = burnGoods(order, finishBurn);
  }
  $('#burn-skip').addEventListener('click', () => { fire?.finish(); });
  $('#burn-done').addEventListener('click', () => {
    fire?.stop();
    fire = null;
    burnBox.hidden = true;
    document.documentElement.classList.remove('is-locked');
    $('#cart-btn').focus();
  });

  /* ---------- the promo: a billion hell dollars ---------- */

  // After 3s on the page (counting only while the tab is in view and nothing else is open),
  // first visit only: a full-screen offer with fireworks bursting from the hell bank note.
  // Claimed, it goes into the balance; turned down, it comes back when the empty purse is clicked.
  const promo = $('#promo');
  const fwCanvas = $('#fireworks');
  let fireworks = null;
  let promoFocus = null;
  let promoDue = false;

  const noteSrc = cutoutUrl('hell-money');
  $('#promo-note').src = noteSrc;

  function renderPromoText() {
    fill($('#promo-body'), 'promo.body', { amount: digits(GIFT) });
  }

  function showFireworks(origin, opts) {
    fireworks?.stop();
    fwCanvas.hidden = false;
    fireworks = window.STORE_FIREWORKS.start(fwCanvas, origin, {
      ...opts,
      onEnd: () => { fwCanvas.hidden = true; fireworks = null; },
    });
  }

  function openPromo() {
    if (!promo.hidden || promoState === 'claimed') return;
    promoFocus = document.activeElement;
    promo.hidden = false;
    promo.prepend(fwCanvas); // inside the promo, behind its text: the bursts come from behind the note
    document.documentElement.classList.add('is-locked');
    requestAnimationFrame(() => promo.classList.add('is-open'));
    // the bursts start as the note lands (promo__note's entrance, store.css)
    setTimeout(() => { if (!promo.hidden) showFireworks($('#promo-note')); }, calm.matches ? 0 : 450);
    $('#promo-claim').focus();
  }

  function closePromo() {
    if (promo.hidden) return;
    fireworks?.stop();
    fireworks = null;
    fwCanvas.hidden = true;
    document.body.append(fwCanvas);
    promo.classList.remove('is-open');
    promo.hidden = true;
    if (burnBox.hidden) document.documentElement.classList.remove('is-locked');
    const back = promoFocus && promoFocus !== document.body && promoFocus.isConnected ? promoFocus : $('#cart-btn');
    back.focus?.();
  }

  function rejectPromo() {
    if (promoState !== 'claimed') {
      promoState = 'rejected';
      write(PROMO_KEY, promoState);
    }
    closePromo();
  }

  function claimPromo() {
    if (promoState === 'claimed') return;
    promoState = 'claimed';
    write(PROMO_KEY, promoState);
    setBalance(balance + GIFT);
  }

  // the promo comes up 3s after the page opens (or after a debug reset)
  let promoTimer = 0;
  function schedulePromo() {
    clearTimeout(promoTimer);
    promoDue = false;
    promoTimer = setTimeout(() => { promoDue = true; maybePromo(); }, 3000);
  }

  // Debugging (products.js `debug`): the ↺ button left of the balance starts the visit over:
  // $0, no money on the ground, nothing in the machine, the promo neither claimed nor turned
  // down, and the promo again in 3s.
  function resetForDebug() {
    closePromo();
    removeMoney();
    setLoose(0);
    fireworks?.stop();
    fwCanvas.hidden = true;
    promoState = '';
    try { localStorage.removeItem(PROMO_KEY); } catch (_) { /* storage unavailable */ }
    cancelAnimationFrame(countRaf);
    balance = shown = 0;
    write(BALANCE_KEY, '0');
    $('#balance').classList.remove('is-up');
    $('#balance-value').textContent = amount(0);
    credit = 0; // and nothing in the vending machine
    vended = new Map();
    saveMachine();
    renderMachineCart();
    vmStep('list');
    schedulePromo();
  }
  if (STORE.debug) {
    const reset = $('#balance-reset');
    reset.hidden = false;
    reset.title = say('store.reset');
    reset.setAttribute('aria-label', say('store.reset'));
    reset.addEventListener('click', resetForDebug);
  }

  function maybePromo() {
    if (!promoDue || promoState || document.hidden || !burnBox.hidden) return;
    openPromo();
  }

  $('#promo-claim').addEventListener('click', () => {
    claimPromo();
    closePromo();
  });
  $('#promo-reject').addEventListener('click', rejectPromo);

  document.addEventListener('visibilitychange', maybePromo);

  /* ---------- the vending machine (machine.js): the whole page ---------- */

  function renderMachine() {
    window.STORE_MACHINE.render($('#vm-scene'), goods, {
      money,
      onBuy: vend,
      onReturn: returnChange,
      onReturnHover: (btn, on) => (on ? hintReturn(btn) : hideTip()),
      returnLabel: say('store.returnChange'),
      label: (g) => `${say('store.vend')}: ${nameOf(g)}, ${money(g.price)}`,
      text: { coins: say('store.slotCoins'), notes: say('store.slotNotes'), lift: say('store.slotLift'), soldOut: say('store.soldOut') },
    });
    // hovering the note slot: where the money goes, or how much is in
    const slot = document.querySelector('.vm__note-slot');
    slot?.addEventListener('pointerenter', () => {
      if (credit > 0) showTip('store.slotIn', slot, { vars: { amount: amount(credit) } });
      else showTip('store.slotEmpty', slot);
    });
    slot?.addEventListener('pointerleave', hideTip);
  }

  /* ---------- the vending machine's own till and cart (kept in this browser) ---------- */

  // Money first: the notes dragged in become credit in the machine. A button then vends its
  // good if the credit covers it (paid there and then) into the pickup bin, and into the cart
  // panel beside the machine, which sends them (print or burn). The round button, or Return
  // change, gives back what's left. In the card, + buys another (from the credit), − and Reset
  // cart give goods back (their price returns to the credit).
  const CREDIT_KEY = 'afterlife-store-credit';
  const VENDED_KEY = 'afterlife-store-vended';
  let credit = Math.max(0, Number(read(CREDIT_KEY)) || 0);
  let vended = new Map(); // id -> how many bought
  try {
    for (const [id, n] of JSON.parse(read(VENDED_KEY) || '[]')) if (catalogue.has(id) && n > 0) vended.set(id, n | 0);
  } catch (_) { /* garbled: start empty */ }

  function saveMachine() {
    write(CREDIT_KEY, String(credit));
    write(VENDED_KEY, JSON.stringify([...vended]));
  }
  const vendedGoods = () => [...vended].map(([id, n]) => ({ ...good(id), n }));

  // from the machine's buttons, or + in the card (anchor: that button, for a tooltip)
  function vend(id, anchor) {
    const price = priceOf(id);
    if (credit <= 0) { notify('store.insertFirst', anchor); return false; }
    if (toCents(price) > credit) { notify('store.notEnough', anchor); return false; }
    credit = toCents(credit - price);
    vended.set(id, (vended.get(id) || 0) + 1);
    saveMachine();
    $('#vm-cart-status').replaceChildren();
    renderMachineCart();
    vmStep('list'); // bought more while choosing how to send: back to the list to see it
    bumpCart();
    return true;
  }

  // a good given back (n of it, or all): its price goes back into the machine's credit
  function unvend(id, n = vended.get(id) || 0) {
    const had = vended.get(id) || 0;
    const back = Math.min(had, n);
    if (!back) return;
    credit = toCents(credit + priceOf(id) * back);
    if (had - back > 0) vended.set(id, had - back);
    else vended.delete(id);
    saveMachine();
    renderMachineCart();
  }
  function resetVended() {
    for (const id of [...vended.keys()]) unvend(id);
    vmStep('list');
  }

  // the round button, or Return change: the machine gives back what's left, as notes on the ground
  function returnChange(anchor) {
    spitChange({ anchor });
  }

  function renderMachineCart() {
    const lines = vendedGoods();
    $('#vm-credit').textContent = amount(credit);
    $('#vm-return').classList.toggle('is-off', credit <= 0); // still clickable: says why nothing comes out
    $('#vm-cart-empty').hidden = lines.length > 0;
    $('#vm-cart-foot').hidden = lines.length === 0;
    $('#vm-paid').textContent = money(lines.reduce((sum, g) => sum + g.price * g.n, 0));
    $('#vm-cart-lines').replaceChildren(...lines.map((g) => {
      const li = el('li', 'line');
      li.style.setProperty('--cat-deep', g.deep);
      li.append(thumb(g, 'line__img'));
      const info = el('div', 'line__info');
      info.append(names(g, 'person__name'));
      const row = el('div', 'line__row');
      const qty = el('div', 'qty');
      const less = el('button', 'qty__btn', '−');
      less.type = 'button';
      less.setAttribute('aria-label', `${say('store.less')}: ${nameOf(g)}`);
      less.addEventListener('click', () => unvend(g.id, 1));
      const more = el('button', 'qty__btn', '+');
      more.type = 'button';
      more.setAttribute('aria-label', `${say('store.more')}: ${nameOf(g)}`);
      more.disabled = g.n >= 99;
      more.addEventListener('click', () => vend(g.id, more));
      qty.append(less, el('span', 'qty__n', String(g.n)), more);
      row.append(qty, el('span', 'line__price', money(g.price * g.n)));
      const remove = fill(el('button', 'link line__remove'), 'store.remove');
      remove.type = 'button';
      remove.addEventListener('click', () => unvend(g.id));
      info.append(row, remove);
      li.append(info);
      return li;
    }));
    renderCartButton();
    // the pickup bin shows what's been bought, one cutout per good
    window.STORE_MACHINE?.setBin(lines.flatMap((g) => Array(g.n).fill(g.src)).filter(Boolean));
  }

  // the card's two steps: the list (with Confirm), then how to send it, in the same space
  function vmStep(name) {
    document.querySelectorAll('[data-vm-step]').forEach((n) => { n.hidden = n.dataset.vmStep !== name; });
    if (name === 'send') $('#vm-send-print').focus();
  }
  $('#vm-confirm').addEventListener('click', () => {
    if (!vended.size) return;
    // done buying: Return change, automatically (quietly when nothing's left in)
    if (credit > 0) returnChange();
    vmStep('send');
  });
  $('#vm-back').addEventListener('click', () => { vmStep('list'); $('#vm-confirm').focus(); });

  // sending what was bought: it leaves the cart (and the bin) either way, and the card goes back to the list
  function takeVended() {
    const order = vendedGoods();
    vended = new Map();
    saveMachine();
    renderMachineCart();
    vmStep('list');
    return order;
  }
  // Print & burn at home, the one way to send (burning digitally is switched off): whatever was
  // bought, the same ready-made paper model downloads (products.js paperModel).
  $('#vm-send-print').addEventListener('click', () => {
    const order = takeVended();
    if (!order.length) return;
    const { src, name } = window.STORE.paperModel;
    const link = document.createElement('a');
    link.href = new URL(src, location.href).href;
    link.download = name;
    document.body.append(link);
    link.click();
    link.remove();
    const statusLine = $('#vm-cart-status');
    fillOne(statusLine, LANG === 'zh' ? `${say('store.downloaded')}。${say('store.downloadedDesc')}` : `${say('store.downloaded')}. ${say('store.downloadedDesc')}`);
  });
  $('#vm-return').addEventListener('click', (e) => returnChange(e.currentTarget));
  // hovering Return change (the card's link or the machine's round button): a tooltip at once,
  // saying how much would come back (the browser's own title tooltip takes a second to appear)
  function hintReturn(btn) {
    if (credit > 0) showTip('store.returnHint', btn, { vars: { amount: amount(credit) } });
    else showTip('store.nothingIn', btn);
  }
  $('#vm-return').addEventListener('pointerenter', (e) => hintReturn(e.currentTarget));
  $('#vm-return').addEventListener('pointerleave', hideTip);
  $('#vm-reset').addEventListener('click', resetVended);

  // 2D or 3D: the header's switch, remembered in this browser (2D at first)
  const VIEW_KEY = 'afterlife-store-view';
  // (while the switch is hidden, always 2D, whatever was chosen before)
  let view = !$('#view-switch').hidden && read(VIEW_KEY) === '3d' ? '3d' : '2d';
  function setView(mode) {
    view = mode;
    write(VIEW_KEY, mode);
    $('#view-switch').querySelectorAll('[data-view]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === mode)));
    window.STORE_MACHINE.setView(mode);
  }
  $('#view-switch').setAttribute('aria-label', say('store.view'));
  $('#view-switch').addEventListener('click', (e) => {
    const b = e.target.closest('[data-view]');
    if (b && b.dataset.view !== view) setView(b.dataset.view);
  });
  setView(view);

  // the header's cart button shows and hides the card
  $('#cart-btn').addEventListener('click', () => {
    const card = $('#vm-cart');
    card.hidden = !card.hidden;
    $('#cart-btn').setAttribute('aria-expanded', String(!card.hidden));
  });

  /* ---------- the money: a stack of notes on the ground, between the purse and the machine ---------- */

  // The notes carry an amount. Clicking the purse (the balance) takes everything in it out: the
  // stack pops out and lands by the vending machine (scrolling down to it first). Dragged onto
  // the machine, it goes into the note slot as credit; dragged onto the purse, back into the
  // balance; let go anywhere else, it falls back to the ground. The machine gives its unspent
  // credit back the same way, as change it spits out of its return cup. With the keyboard:
  // focus the stack and press Enter to put it in the machine.
  // Kept in this browser, so change left on the ground is still there after a reload.
  const LOOSE_KEY = 'afterlife-store-loose';
  const stage = $('#vm-stage');
  const purse = $('#balance');
  let cash = null; // the stack, while it's out
  let cashAmount = Math.max(0, Number(read(LOOSE_KEY)) || 0);
  let drag = null;

  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  const replay = (node, cls) => { node.classList.remove(cls); void node.offsetWidth; node.classList.add(cls); };
  const setLoose = (x) => { cashAmount = toCents(Math.max(0, x)); write(LOOSE_KEY, String(cashAmount)); };

  // The machine's messages: a tooltip on the button that caused it (anchor), or else a toast
  // near the top of the screen.
  let toastTimer = 0, tipTimer = 0;
  function notify(path, anchor, vars) {
    if (showTip(path, anchor, { vars, ms: 2600 })) return;
    const toast = $('#toast');
    fill(toast, path, vars);
    toast.hidden = false;
    replay(toast, 'is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.hidden = true; }, 2800);
  }
  // a tooltip on an element; ms: hides itself after that, or stays (0) until hideTip()
  function showTip(path, anchor, { vars, ms = 0 } = {}) {
    const r = anchor?.isConnected && anchor.getBoundingClientRect();
    if (!r || !r.width) return false;
    const tip = $('#tip');
    fill(tip, path, vars);
    tip.hidden = false;
    tip.style.left = tip.style.top = '0px'; // measured at full width, before placing it
    // over the button, or under it when there's no room above; kept on screen sideways
    const below = r.top < tip.offsetHeight + 16;
    const half = tip.offsetWidth / 2;
    tip.style.left = `${clamp(r.left + r.width / 2, half + 8, innerWidth - half - 8)}px`;
    tip.style.top = `${below ? r.bottom + 10 : r.top - 10}px`;
    tip.style.setProperty('--arrow', `${r.left + r.width / 2 - clamp(r.left + r.width / 2, half + 8, innerWidth - half - 8)}px`);
    tip.classList.toggle('is-below', below);
    replay(tip, 'is-on');
    clearTimeout(tipTimer);
    if (ms) tipTimer = setTimeout(hideTip, ms);
    return true;
  }
  function hideTip() {
    clearTimeout(tipTimer);
    $('#tip').hidden = true;
  }
  addEventListener('scroll', () => { $('#tip').hidden = true; }, { passive: true }); // it would drift off its button

  // on screen first (scrolling down to the machine), then run
  function atMachine(run) {
    const r = stage.getBoundingClientRect();
    if (r.top > -2 && r.bottom < innerHeight + 2) return run();
    let done = false;
    const go = () => { if (!done) { done = true; run(); } };
    stage.scrollIntoView({ behavior: calm.matches ? 'auto' : 'smooth', block: 'end' });
    if ('onscrollend' in window && !calm.matches) addEventListener('scrollend', go, { once: true });
    setTimeout(go, calm.matches ? 0 : 1200);
  }

  // the purse: everything in it comes out (added to any notes already on the ground)
  function takeMoney() {
    if (balance <= 0) {
      replay(purse, 'is-empty');
      if (promoState !== 'claimed' && !cashAmount) openPromo(); // nothing to spend yet: here's the offer again
      return;
    }
    setLoose(cashAmount + balance);
    setBalance(0);
    atMachine(() => dropMoney('purse'));
  }

  // the machine's unspent credit, out of its return cup as change
  function spitChange({ quiet = false, anchor } = {}) {
    if (credit <= 0) { if (!quiet) notify('store.nothingIn', anchor); return; }
    setLoose(cashAmount + credit);
    credit = 0;
    saveMachine();
    renderMachineCart();
    dropMoney('machine');
    notify('store.changeOut', anchor);
  }

  function makeMoney() {
    const btn = el('button', 'vm-money');
    btn.type = 'button';
    const img = el('img');
    img.src = noteSrc;
    img.alt = '';
    img.draggable = false;
    btn.append(img, el('span', 'vm-money__tag'));
    btn.addEventListener('pointerdown', grab);
    btn.addEventListener('pointermove', move);
    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointercancel', () => { drag = null; btn.classList.remove('is-held', 'is-over'); purse.classList.remove('is-target'); fall(); });
    btn.addEventListener('click', (e) => { if (e.detail === 0) insertMoney(); }); // Enter / Space
    stage.append(btn);
    return btn;
  }

  function labelMoney() {
    if (!cash) return;
    cash.querySelector('.vm-money__tag').textContent = amount(cashAmount);
    const text = `${say('store.money')}: ${amount(cashAmount)}`;
    cash.setAttribute('aria-label', text);
    cash.title = text;
  }

  // the ground under a point, in the stage's own coordinates
  function groundTop(h) {
    const m = window.STORE_MACHINE.parts();
    const s = stage.getBoundingClientRect();
    return (m ? m.ground - s.top : s.height * 0.85) - h;
  }

  // the stack onto the ground in front of the machine's left corner, out of the purse or the
  // machine (with an arc), or just there (on load)
  async function dropMoney(from) {
    const m = window.STORE_MACHINE.parts();
    if (!m || cashAmount <= 0) return;
    const fresh = !cash;
    cash ||= makeMoney();
    labelMoney();
    const w = clamp(m.front.width * 0.42, 70, 220);
    cash.style.width = `${w}px`;
    try { await cash.querySelector('img').decode(); } catch (_) { /* drawn when it can be */ }
    if (!cash) return; // put away (or reset) while the image was still loading
    const s = stage.getBoundingClientRect();
    const h = cash.offsetHeight;
    const x = clamp(m.box.left - s.left - w * 0.7, 12, s.width - w - 12);
    const y = groundTop(h);
    cash.style.left = `${x}px`;
    cash.style.top = `${y}px`;
    if (calm.matches || !from) return;
    const o = from === 'purse' ? purse.getBoundingClientRect() : (m.cup || m.slot);
    if (!o) return;
    const sx = o.left + o.width / 2 - (s.left + x + w / 2); // from the purse or the cup…
    const sy = o.top + o.height / 2 - (s.top + y + h / 2); // …to where it lands
    const peak = Math.min(sy, 0) - (from === 'purse' ? Math.max(140, Math.abs(sx) * 0.35) : 90);
    replay(from === 'purse' ? purse : stage, from === 'purse' ? 'is-paying-out' : 'is-spitting');
    cash.animate([
      { transform: `translate(${sx}px, ${sy}px) scale(.2) rotate(-20deg)`, opacity: 0, easing: 'cubic-bezier(.2, .9, .3, 1)' },
      { transform: `translate(${sx}px, ${sy - 60}px) scale(.7) rotate(-14deg)`, opacity: 1, offset: 0.18, easing: 'ease-out' },
      { transform: `translate(${sx * 0.45}px, ${peak}px) scale(1) rotate(-6deg)`, offset: 0.5, easing: 'cubic-bezier(.5, 0, .9, .5)' },
      { transform: 'translate(0, 0) rotate(2deg)', offset: 0.82, easing: 'ease-out' },
      { transform: 'translate(0, -20px) rotate(-1deg)', offset: 0.91, easing: 'ease-in' },
      { transform: 'translate(0, 0) rotate(0deg)' },
    ], { duration: fresh ? 1100 : 900 });
  }

  function removeMoney() {
    cash?.remove();
    cash = null;
    drag = null;
    purse.classList.remove('is-target');
  }

  const inside = (r, x, y, pad = 0) => !!r && x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad;
  const overMachine = (x, y) => inside(window.STORE_MACHINE.parts()?.box, x, y);
  // near the purse (a generous ring round it), or thrown toward it: the last ~100ms of the drag
  // moving fast and pointing at it
  const overPurse = (x, y) => inside(purse.getBoundingClientRect(), x, y, 90);
  function flungAtPurse(trail) {
    if (trail.length < 2) return false;
    const a = trail[0], b = trail[trail.length - 1];
    const dt = (b.t - a.t) / 1000;
    if (dt <= 0.01) return false;
    const vx = (b.x - a.x) / dt, vy = (b.y - a.y) / dt, speed = Math.hypot(vx, vy);
    if (speed < 700) return false;
    const r = purse.getBoundingClientRect();
    const px = r.left + r.width / 2 - b.x, py = r.top + r.height / 2 - b.y;
    const cos = (vx * px + vy * py) / (speed * (Math.hypot(px, py) || 1));
    return cos > Math.cos(Math.PI / 7); // within ~25° of the purse
  }

  function grab(e) {
    if (e.button !== 0) return;
    e.preventDefault();
    try { cash.setPointerCapture(e.pointerId); } catch (_) { /* a synthetic pointer: moves still reach it while over it */ }
    cash.getAnimations().forEach((a) => a.cancel());
    const r = cash.getBoundingClientRect();
    drag = { dx: e.clientX - r.left, dy: e.clientY - r.top, x0: e.clientX, y0: e.clientY, moved: false, trail: [] };
    cash.classList.add('is-held');
  }

  function move(e) {
    if (!drag) return;
    if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) > 4) drag.moved = true;
    const now = performance.now();
    drag.trail.push({ x: e.clientX, y: e.clientY, t: now });
    while (drag.trail.length > 2 && now - drag.trail[0].t > 100) drag.trail.shift();
    const s = stage.getBoundingClientRect();
    cash.style.left = `${e.clientX - drag.dx - s.left}px`;
    cash.style.top = `${e.clientY - drag.dy - s.top}px`;
    const toPurse = overPurse(e.clientX, e.clientY);
    cash.classList.toggle('is-over', toPurse || overMachine(e.clientX, e.clientY));
    purse.classList.toggle('is-target', toPurse);
  }

  function release(e) {
    if (!drag) return;
    const { moved, trail } = drag;
    drag = null;
    cash.classList.remove('is-held', 'is-over');
    purse.classList.remove('is-target');
    if (!moved) return;
    if (overPurse(e.clientX, e.clientY) || flungAtPurse(trail)) depositMoney();
    else if (overMachine(e.clientX, e.clientY)) insertMoney();
    else fall();
  }

  // back down to the ground, where it was let go
  function fall() {
    if (!cash) return;
    const s = stage.getBoundingClientRect();
    const w = cash.offsetWidth, h = cash.offsetHeight;
    const x = clamp(cash.offsetLeft, 12, s.width - w - 12);
    const from = cash.offsetTop, to = groundTop(h);
    cash.style.left = `${x}px`;
    cash.style.top = `${to}px`;
    if (calm.matches || Math.abs(to - from) < 2) return;
    cash.animate([
      { transform: `translateY(${from - to}px)`, easing: 'cubic-bezier(.45, 0, .9, .45)' },
      { transform: 'translateY(0)', offset: 0.75, easing: 'ease-out' },
      { transform: 'translateY(-10px)', offset: 0.88, easing: 'ease-in' },
      { transform: 'translateY(0)' },
    ], { duration: clamp(Math.abs(to - from) * 1.2, 300, 800) });
  }

  // the stack shrinking into a target (the note slot, the purse), then gone; then done()
  function putAway(target, done) {
    const r = cash.getBoundingClientRect();
    const dx = target ? target.left + target.width / 2 - (r.left + r.width / 2) : 0;
    const dy = target ? target.top + target.height / 2 - (r.top + r.height / 2) : 0;
    const node = cash;
    const sum = cashAmount;
    cash = null;
    setLoose(0);
    const finish = () => { node.remove(); done(sum); };
    if (calm.matches) return finish();
    node.animate([
      { transform: 'none', opacity: 1 },
      { transform: `translate(${dx}px, ${dy}px) scale(.35)`, opacity: 1, offset: 0.7 },
      { transform: `translate(${dx}px, ${dy}px) scale(.05, .2)`, opacity: 0 },
    ], { duration: 650, easing: 'ease-in', fill: 'forwards' }).finished.then(finish);
  }

  // into the note slot: it all becomes credit in the machine
  function insertMoney() {
    if (!cash) return;
    putAway(window.STORE_MACHINE.parts()?.slot, (sum) => {
      credit = toCents(credit + sum);
      saveMachine();
      renderMachineCart();
      notify('store.moneyIn');
    });
  }

  // back into the purse: the balance again
  function depositMoney() {
    if (!cash) return;
    putAway(purse.getBoundingClientRect(), (sum) => setBalance(balance + sum));
  }

  purse.addEventListener('click', takeMoney);
  purse.title = say('store.takeMoney');
  addEventListener('resize', () => { if (cash && !drag) fall(); });

  /* ---------- layout ---------- */

  const head = $('.screen--store .topbar');
  // the vending machine's steps and cart sit under the fixed header, whatever its height (store.css)
  function syncStage() {
    const stageEl = $('#vm-stage');
    stageEl.style.setProperty('--header-h', `${head.offsetHeight}px`);
    const hd = stageEl.querySelector('.vm-stage__head');
    stageEl.style.setProperty('--head-bottom', `${hd.offsetTop + hd.offsetHeight}px`);
    // the backdrop photo's height, and how far above the machine it starts, in machine units:
    // store.css sizes the machine so the whole photo fills the screen's height
    const b = STORE.backdrop;
    stageEl.classList.toggle('has-backdrop', !!b?.show);
    if (b?.show) {
      const k = 560 / (b.machine.right - b.machine.left); // the machine is 560u wide (machine.js)
      stageEl.style.setProperty('--photo-h', (b.height * k).toFixed(1));
      stageEl.style.setProperty('--photo-top', (b.machine.bottom * k - 1000).toFixed(1));
    }
  }
  addEventListener('resize', syncStage);

  /* ---------- start ---------- */

  document.title = say('store.title');
  document.querySelectorAll('[data-t]').forEach((node) => (node.dataset.t === 'brand' ? fillBoth(node, ...pair('brand')) : fill(node, node.dataset.t)));
  // the vending machine's steps, numbered ① ② ③
  $('#vm-stage').setAttribute('aria-label', say('store.machine'));
  $('#vm-steps').replaceChildren(...t('store.machineSteps', 'en').map((en, i) => {
    const li = el('li');
    const no = el('span', 'vm-steps__no', String.fromCharCode(0x2460 + i)); // ① ② ③ …
    no.setAttribute('aria-hidden', 'true');
    li.append(no, fillOne(el('span'), t('store.machineSteps', LANG)[i] || en));
    return li;
  }));
  renderPromoText();
  renderMachineCart();
  $('#balance-value').textContent = amount(balance);
  syncStage();
  document.fonts?.ready.then(syncStage); // the heading's height changes once its fonts arrive
  schedulePromo();

  window.SURVEY_DB.list()
    .then((rows) => { goods = rank(rows); })
    .catch((err) => {
      console.error('[store] could not load the survey', err);
      goods = rank([]); // the last best-sellers (products.js fallback)
    })
    .then(() => {
      renderMachine();
      if (cashAmount > 0) requestAnimationFrame(() => dropMoney()); // notes left on the ground last time
    });
})();
