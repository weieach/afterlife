/*
 * The store as a vending machine (store/index.html, the full-screen section under the goods):
 * a CSS 3D box in flat colours, every edge a plain, even line.
 *
 * Behind the glass, a recess with two shelves of three slots: each good is its cutout repeated
 * a few times, front to back, like a row of cans; spare slots are sold out. Each slot's button
 * (under its price) adds the good to the cart, and its front copy drops into the pickup bin,
 * whose flap lifts to show what's in it: one cutout per good in the cart (setBin, from store.js).
 * Money goes in first (the hell bank notes dragged onto it, into the note slot: store.js), then a
 * button vends its good if there's enough in; the round button returns what's left.
 *
 * STORE_MACHINE.render(root, goods, { onBuy, onReturn, money, label, returnLabel }) builds it in
 * root (onBuy(id) returns false to refuse);
 * STORE_MACHINE.setBin(srcs) fills the bin with those cutouts (flap up), or empties it (flap down);
 * STORE_MACHINE.setView('2d' | '3d') shows it flat and straight on, or turned in perspective.
 * STORE_MACHINE.parts() → the screen boxes of its front (and its ground line), its note slot
 * and its return cup.
 *
 * Every size is in machine units (u): the machine is 560u wide, 1000u tall and 300u deep;
 * store.css sets --u from the screen.
 */
window.STORE_MACHINE = (() => {
  'use strict';

  const W = 560, H = 1000, D = 300; // the box
  const WIN = { x: 40, y: 40, w: 480, h: 540 }; // the window, on the front: from near the top down to the panel
  const R = 190; // how deep the window goes in
  const COLS = 3, ROWS = 2, ROW_H = 270, LIP = 40; // slots; each row: goods, then the price strip
  const STROKE = 0.6; // line weight, as a share of the widths given below
  const BIN = { x: 70, y: 766, w: 420, h: 154, d: 180 }; // the pickup bin's opening, and how deep it goes (room for the flap)
  const COPIES = 4; // copies of a good, front to back
  const GAP = 40; // between copies

  // white all over, but for the greys and blacks of the slots and the bin
  const C = {
    front: '#FFFFFF', side: '#FFFFFF', top: '#FFFFFF', back: '#FFFFFF', base: '#FFFFFF',
    inner: '#FFFFFF', wall: '#F1F0EE', shelf: '#FFFFFF', strip: '#FFFFFF',
    grey: '#d9d4cc', dark: '#3a3533', darker: '#262220', ink: '#141210', // the lines
  };

  const NS = 'http://www.w3.org/2000/svg';
  const U = (n) => `calc(${n} * var(--u))`;

  /* ---------- lines: flat and exact ---------- */

  // Each shape as point lists (a closed one repeats its first point).
  const sketch = (x1, y1, x2, y2) => [[[x1, y1], [x2, y2]]];
  const sketchRect = (x, y, w, h) => [[[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]]];
  function sketchCircle(cx, cy, r) {
    const n = 64, pts = [];
    for (let i = 0; i <= n; i++) pts.push([cx + Math.cos((i / n) * Math.PI * 2) * r, cy + Math.sin((i / n) * Math.PI * 2) * r]);
    return [pts];
  }
  const pathOf = (pts) => {
    const closed = pts.length > 2 && pts[0][0] === pts.at(-1)[0] && pts[0][1] === pts.at(-1)[1];
    const body = (closed ? pts.slice(0, -1) : pts).map(([x, y]) => `${+x.toFixed(2)} ${+y.toFixed(2)}`).join('L');
    return `M${body}${closed ? 'Z' : ''}`;
  };

  // An <svg> in machine units: flat fills underneath, lines on top.
  function drawing(w, h) {
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    svg.setAttribute('aria-hidden', 'true');
    svg.classList.add('vm__svg');
    const fills = document.createElementNS(NS, 'g');
    const lines = document.createElementNS(NS, 'g');
    Object.entries({ fill: 'none', stroke: C.ink, 'stroke-linejoin': 'miter', 'stroke-linecap': 'square' })
      .forEach(([k, v]) => lines.setAttribute(k, v));
    lines.classList.add('vm__lines');
    svg.append(fills, lines);
    const add = (parent, tag, attrs) => {
      const n = document.createElementNS(NS, tag);
      for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
      parent.append(n);
      return n;
    };
    return {
      svg,
      fill: (tag, attrs) => add(fills, tag, attrs),
      line: (shapes, width = 3) => add(lines, 'path', { d: shapes.map(pathOf).join(''), 'stroke-width': width * STROKE }),
      text: (attrs, content) => { const n = add(fills, 'text', attrs); n.textContent = content; return n; },
    };
  }

  // A flat plane in the 3D scene: positioned (in u) inside its parent, then transformed.
  function plane(cls, x, y, w, h, transform, { origin, hideBack } = {}) {
    const el = document.createElement('div');
    el.className = `vm__plane ${cls}`;
    Object.assign(el.style, { left: U(x), top: U(y), width: U(w), height: U(h), transform });
    if (origin) el.style.transformOrigin = origin;
    if (hideBack) el.style.backfaceVisibility = 'hidden';
    return el;
  }

  /* ---------- the box ---------- */

  function face(cls, w, h, transform, color, extra) {
    const el = plane(`vm__face ${cls}`, (W - w) / 2, (H - h) / 2, w, h, transform, { hideBack: true });
    const g = drawing(w, h);
    if (color) g.fill('rect', { x: 0, y: 0, width: w, height: h, fill: color });
    extra?.(g);
    g.line(sketchRect(1.5, 1.5, w - 3, h - 3));
    el.append(g.svg);
    return el;
  }

  function front() {
    return face('vm__front', W, H, `translateZ(${U(D / 2)})`, null, (g) => {
      // the body, with the window and the bin's opening cut out
      const { x, y, w, h } = WIN;
      const hole = (r) => `M${r.x} ${r.y}V${r.y + r.h}H${r.x + r.w}V${r.y}Z`;
      g.fill('path', { d: `M0 0H${W}V${H}H0Z ${hole(WIN)} ${hole(BIN)}`, fill: C.front, 'fill-rule': 'evenodd' });
      g.line(sketchRect(x, y, w, h));
      g.line(sketchRect(x - 12, y - 12, w + 24, h + 24), 2);

      // the panel: coin slot, note slot (where the money goes in), return button and cup
      g.fill('rect', { x: 120, y: 604, width: 34, height: 64, rx: 6, fill: C.grey });
      g.line(sketchRect(120, 604, 34, 64), 2.5);
      g.fill('rect', { x: 134, y: 613, width: 6, height: 46, fill: C.darker });
      g.text({ x: 137, y: 694, 'text-anchor': 'middle', class: 'vm__label' }, TEXT.coins);
      g.fill('rect', { x: 200, y: 616, width: 180, height: 40, fill: C.grey });
      g.line(sketchRect(200, 616, 180, 40), 2.5);
      g.fill('rect', { x: 212, y: 632, width: 156, height: 8, fill: C.darker });
      g.text({ x: 290, y: 694, 'text-anchor': 'middle', class: 'vm__label' }, TEXT.notes);
      g.fill('circle', { cx: 438, cy: 626, r: 15, fill: C.grey });
      g.line(sketchCircle(438, 626, 15));
      g.fill('rect', { x: 412, y: 654, width: 56, height: 34, fill: C.dark });
      g.line(sketchRect(412, 654, 56, 34), 2.5);
      g.line(sketch(40, 724, 520, 724), 1.5); // a seam above the bin

      // the bin's frame, round its opening (the recess and flap: bin())
      const fr = { x: BIN.x - 16, y: BIN.y - 16, w: BIN.w + 32, h: BIN.h + 32 };
      g.fill('path', { d: `M${fr.x} ${fr.y}H${fr.x + fr.w}V${fr.y + fr.h}H${fr.x}Z ${hole(BIN)}`, fill: C.grey, 'fill-rule': 'evenodd' });
      g.line(sketchRect(fr.x, fr.y, fr.w, fr.h), 2.5);
      g.line(sketchRect(BIN.x, BIN.y, BIN.w, BIN.h));

    });
  }

  /* ---------- the window: recess, shelves, goods, price strips, glass ---------- */

  function windowRecess(goods, { onBuy, money, label }) {
    const win = plane('vm__win', WIN.x, WIN.y, WIN.w, WIN.h, `translateZ(${U(D / 2)})`);
    const { w, h } = WIN;
    const into = 'rotateX(-90deg)'; // a horizontal plane hinged at its top edge, going back into the machine

    const flat = (cls, x, y, pw, ph, transform, color, origin) => {
      const p = plane(cls, x, y, pw, ph, transform, { origin });
      const g = drawing(pw, ph);
      g.fill('rect', { x: 0, y: 0, width: pw, height: ph, fill: color });
      g.line(sketchRect(1.5, 1.5, pw - 3, ph - 3), 2.5);
      p.append(g.svg);
      win.append(p);
      return { p, g };
    };

    flat('vm__back', 0, 0, w, h, `translateZ(${U(-R)})`, C.inner);
    flat('vm__wall', 0, 0, w, R, into, C.wall, 'top');
    flat('vm__wall', 0, h, w, R, into, C.wall, 'top');
    flat('vm__wall', 0, 0, R, h, 'rotateY(90deg)', C.wall, 'left');
    flat('vm__wall', w, 0, R, h, 'rotateY(90deg)', C.wall, 'left');

    const slotW = w / COLS;
    const slots = [];
    for (let r = 0; r < ROWS; r++) {
      const shelfY = r * ROW_H + (ROW_H - LIP);
      flat('vm__shelf', 0, shelfY, w, R, into, C.shelf, 'top');

      // the goods: copies of the cutout from the glass back to the wall
      for (let c = 0; c < COLS; c++) {
        const i = r * COLS + c;
        const g = goods[i];
        const slot = plane('vm__slot', c * slotW, r * ROW_H, slotW, ROW_H - LIP, 'none');
        if (g?.src) {
          for (let k = COPIES - 1; k >= 0; k--) {
            const img = document.createElement('img');
            img.className = 'vm__item';
            img.src = g.src;
            img.alt = '';
            img.draggable = false;
            img.style.setProperty('--z', U(-(22 + k * GAP)));
            if (k === 0) img.classList.add('vm__item--front');
            slot.append(img);
          }
          slot.addEventListener('click', () => buy(i));
        }
        win.append(slot);
        slots.push(slot);
      }

      // the price strip under the row: each slot's price and its button
      const strip = flat('vm__strip', 0, shelfY, w, LIP, `translateZ(${U(-1)})`, C.strip);
      for (let c = 0; c < COLS; c++) {
        const i = r * COLS + c;
        const g = goods[i];
        strip.g.line(sketch(c * slotW, 0, c * slotW, LIP), 2);
        const tag = document.createElement('div');
        tag.className = 'vm__tag';
        Object.assign(tag.style, { left: U(c * slotW), width: U(slotW) });
        if (g) {
          tag.append(Object.assign(document.createElement('span'), { className: 'vm__price', textContent: money(g.price) }));
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'vm__btn';
          btn.setAttribute('aria-label', label(g));
          btn.title = label(g);
          btn.addEventListener('click', () => buy(i));
          tag.append(btn);
        } else {
          tag.classList.add('is-sold-out');
          tag.append(Object.assign(document.createElement('span'), { className: 'vm__sold', textContent: TEXT.soldOut }));
        }
        strip.p.append(tag);
      }
    }

    // the glass, with a couple of glints
    const glass = flat('vm__glass', 0, 0, w, h, `translateZ(${U(4)})`, 'rgba(210, 235, 255, .12)');
    glass.g.line(sketch(40, 120, 150, 10), 2);
    glass.g.line(sketch(70, 150, 190, 30), 1.5);
    glass.g.line(sketch(340, 390, 470, 260), 2);

    // a press: the button lights, the front copy drops toward the bin, the good goes in the cart
    function buy(i) {
      const g = goods[i];
      if (!g) return;
      const slot = slots[i];
      holdUntil = performance.now() + (calm.matches ? 0 : 550); // the bin opens as the good lands
      // onBuy says no (no money in, or not enough): nothing drops
      if (onBuy(g.id) === false) { holdUntil = 0; return; } // after holdUntil: the bin waits for the fall
      const btn = win.querySelectorAll('.vm__strip')[Math.floor(i / COLS)]?.querySelectorAll('.vm__tag')[i % COLS]?.querySelector('.vm__btn');
      btn?.classList.remove('is-lit');
      void btn?.offsetWidth;
      btn?.classList.add('is-lit');
      const item = slot.querySelector('.vm__item--front');
      if (!item) return;
      const drop = item.cloneNode();
      drop.classList.remove('vm__item--front');
      drop.classList.add('vm__item--drop');
      slot.append(drop);
      drop.addEventListener('animationend', () => drop.remove());
    }

    return win;
  }

  /* ---------- the pickup bin: a dark recess behind a flap that lifts ---------- */

  let binItems = null; // where the cutouts go
  let binFlap = null;
  let binTimer = 0;
  let holdUntil = 0; // while a good is still falling, the bin waits for it
  let binSrcs = [];

  function bin() {
    const box = plane('vm__bin', BIN.x, BIN.y, BIN.w, BIN.h, `translateZ(${U(D / 2)})`);
    const into = 'rotateX(-90deg)';
    const flat = (cls, x, y, pw, ph, transform, color, origin) => {
      const p = plane(cls, x, y, pw, ph, transform, { origin });
      const g = drawing(pw, ph);
      g.fill('rect', { x: 0, y: 0, width: pw, height: ph, fill: color });
      g.line(sketchRect(1, 1, pw - 2, ph - 2), 2);
      p.append(g.svg);
      box.append(p);
      return { p, g };
    };
    flat('vm__bin-wall', 0, 0, BIN.w, BIN.h, `translateZ(${U(-BIN.d)})`, C.darker);
    flat('vm__bin-wall', 0, 0, BIN.w, BIN.d, into, C.darker, 'top');
    flat('vm__bin-wall', 0, BIN.h, BIN.w, BIN.d, into, C.dark, 'top');
    flat('vm__bin-wall', 0, 0, BIN.d, BIN.h, 'rotateY(90deg)', C.darker, 'left');
    flat('vm__bin-wall', BIN.w, 0, BIN.d, BIN.h, 'rotateY(90deg)', C.darker, 'left');

    // the goods inside: standing on the floor, near the front
    binItems = plane('vm__bin-items', 0, 0, BIN.w, BIN.h, `translateZ(${U(-BIN.d * 0.3)})`);
    box.append(binItems);

    // the flap: hinged at the top, it swings up and in (as a real one is pushed) to show what's inside
    const flap = flat('vm__flap', 0, 0, BIN.w, BIN.h, `translateZ(${U(1)})`, C.dark, 'top');
    flap.g.line(sketch(BIN.w * 0.32, BIN.h - 18, BIN.w * 0.68, BIN.h - 18), 3); // its handle
    flap.g.text({ x: BIN.w / 2, y: BIN.h / 2 + 6, 'text-anchor': 'middle', class: 'vm__label vm__label--light' }, TEXT.lift);
    binFlap = flap.p;
    paintBin();
    return box;
  }

  // the cutouts, one per good in the cart (at most 9), side by side, overlapping as they fill up
  function paintBin() {
    if (!binItems) return;
    const srcs = binSrcs.slice(0, 9);
    const size = BIN.h * 0.8;
    const step = srcs.length > 1 ? Math.min(size * 0.8, (BIN.w - size - 20) / (srcs.length - 1)) : 0;
    const start = (BIN.w - (size + step * (srcs.length - 1))) / 2;
    binItems.replaceChildren(...srcs.map((src, i) => {
      const img = document.createElement('img');
      img.className = 'vm__bin-item';
      img.src = src;
      img.alt = '';
      img.draggable = false;
      Object.assign(img.style, { left: U(start + i * step), width: U(size), height: U(size), bottom: U(6) });
      img.style.transform = `rotate(${((i * 37) % 17) - 8}deg)`; // a little askew, the same each time
      return img;
    }));
    if (binFlap) binFlap.style.transform = `translateZ(${U(1)}) rotateX(${srcs.length ? -78 : 0}deg)`; // up and into the machine
  }

  // what's in the bin (the cart's goods): flap up when there's something, down when it's empty
  function setBin(srcs) {
    binSrcs = srcs;
    clearTimeout(binTimer);
    const wait = holdUntil - performance.now();
    if (wait > 0) binTimer = setTimeout(paintBin, wait);
    else paintBin();
  }

  /* ---------- the whole machine ---------- */

  // the panel's lettering, in the page's language (render's opts.text)
  let TEXT = { coins: 'COINS', notes: 'INSERT MONEY', lift: 'LIFT', soldOut: 'SOLD OUT' };

  function render(root, goods, opts) {
    TEXT = { ...TEXT, ...opts.text };
    const vm = document.createElement('div');
    vm.className = 'vm';
    vm.append(
      face('vm__back-face', W, H, `rotateY(180deg) translateZ(${U(D / 2)})`, C.back),
      face('vm__side', D, H, `rotateY(90deg) translateZ(${U(W / 2)})`, C.side, (g) => {
        g.line(sketch(D * 0.5, 40, D * 0.5, 920), 1.5); // a panel seam
      }),
      face('vm__side', D, H, `rotateY(-90deg) translateZ(${U(W / 2)})`, C.side, (g) => {
        g.line(sketch(D * 0.5, 40, D * 0.5, 920), 1.5);
      }),
      face('vm__top', W, D, `rotateX(90deg) translateZ(${U(H / 2)})`, C.top),
      face('vm__bottom', W, D, `rotateX(-90deg) translateZ(${U(H / 2)})`, C.base),
      front(),
      windowRecess(goods, opts),
      bin(),
    );

    // the note slot's place on the front, to aim the money at (invisible)
    vm.append(plane('vm__note-slot', 200, 616, 180, 40, `translateZ(${U(D / 2 + 1)})`));
    // and the return cup's, where the change comes out (invisible)
    vm.append(plane('vm__cup', 412, 654, 56, 34, `translateZ(${U(D / 2 + 1)})`));

    // the return button: gives back the money still in the machine (store.js onReturn)
    const ret = plane('vm__return', 421, 609, 34, 34, `translateZ(${U(D / 2 + 1)})`);
    const retBtn = document.createElement('button');
    retBtn.type = 'button';
    retBtn.className = 'vm__return-btn';
    retBtn.setAttribute('aria-label', opts.returnLabel || 'Return change');
    retBtn.addEventListener('click', () => opts.onReturn?.(retBtn)); // the button, for a tooltip on it
    retBtn.addEventListener('pointerenter', () => opts.onReturnHover?.(retBtn, true));
    retBtn.addEventListener('pointerleave', () => opts.onReturnHover?.(retBtn, false));
    ret.append(retBtn);
    vm.append(ret);

    // its shadow on the ground, flat
    vm.append(plane('vm__shadow', -60, H, W + 120, D + 60, `translateZ(${U(D / 2 + 30)}) rotateX(-90deg)`, { origin: 'top' }));

    root.replaceChildren(...[backdrop()].filter(Boolean), vm);
    alive(root, vm);
    return vm;
  }

  // The photo behind it (products.js backdrop), flat and still in either view: scaled so its
  // machine is as wide as this one, centred on it, standing on the same ground.
  function backdrop() {
    const b = window.STORE?.backdrop;
    if (!b?.show || !b.src) return null;
    const k = W / (b.machine.right - b.machine.left); // u per photo pixel
    const img = document.createElement('img');
    img.className = 'vm__backdrop';
    img.src = new URL(b.src, document.baseURI).href;
    img.alt = '';
    img.draggable = false;
    img.setAttribute('aria-hidden', 'true');
    Object.assign(img.style, {
      left: U(W / 2 - ((b.machine.left + b.machine.right) / 2) * k),
      top: U(H - b.machine.bottom * k),
      width: U(b.width * k),
      height: U(b.height * k),
    });
    return img;
  }

  /* ---------- the view: flat (2D, straight on) or turned (3D, following the pointer) ---------- */

  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let stopAlive = null;
  let view = '2d';
  let retarget = null; // the live machine's: turn to the current view

  // '2d': straight on and (nearly) without perspective, so it reads as a flat drawing; '3d': a
  // three-quarter view from a little above that turns toward the pointer. Animated either way.
  function setView(mode) {
    view = mode === '3d' ? '3d' : '2d';
    document.querySelector('.vm-stage')?.classList.toggle('is-3d', view === '3d');
    retarget?.();
  }

  function alive(stage, vm) {
    stopAlive?.();
    const rest = () => (view === '3d' ? { y: -26, x: -8 } : { y: 0, x: 0 });
    let { y: ry, x: rx } = rest(), ty = ry, tx = rx, raf = 0;
    const set = () => { vm.style.transform = `rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`; };
    set();
    const go = () => { if (!raf) raf = requestAnimationFrame(step); };
    function step() {
      const k = calm.matches ? 1 : 0.08;
      ry += (ty - ry) * k;
      rx += (tx - rx) * k;
      const done = Math.abs(ty - ry) + Math.abs(tx - rx) < 0.05;
      if (done) { ry = ty; rx = tx; } // lands exactly (2D: dead straight on)
      set();
      raf = done ? 0 : requestAnimationFrame(step);
    }

    const onMove = (e) => {
      if (view !== '3d' || calm.matches) return; // 2D stays straight on
      const r = stage.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width - 0.5, py = (e.clientY - r.top) / r.height - 0.5;
      const at = rest();
      ty = at.y + px * 40;
      tx = at.x - py * 12;
      go();
    };
    const onLeave = () => { ({ y: ty, x: tx } = rest()); go(); };
    retarget = onLeave;
    stage.addEventListener('pointermove', onMove);
    stage.addEventListener('pointerleave', onLeave);

    stopAlive = () => {
      cancelAnimationFrame(raf);
      retarget = null;
      stage.removeEventListener('pointermove', onMove);
      stage.removeEventListener('pointerleave', onLeave);
    };
  }

  // where things are on screen: the front (its bottom is the ground line) and the note slot
  function parts() {
    const front = document.querySelector('.vm__front')?.getBoundingClientRect();
    const sides = [...document.querySelectorAll('.vm__side')].map((n) => n.getBoundingClientRect());
    const slot = document.querySelector('.vm__note-slot')?.getBoundingClientRect();
    const cup = document.querySelector('.vm__cup')?.getBoundingClientRect();
    if (!front) return null;
    // the whole machine as it shows: the front with whichever side is turned toward the viewer
    const all = [front, ...sides.filter((r) => r.width > 2)];
    const box = {
      left: Math.min(...all.map((r) => r.left)), right: Math.max(...all.map((r) => r.right)),
      top: Math.min(...all.map((r) => r.top)), bottom: front.bottom,
    };
    return { front, box, slot, cup, ground: front.bottom };
  }

  return { render, parts, setBin, setView };
})();
