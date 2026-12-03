// The main page's hero (index.html), the landing's first screen.
// On the card: the survey's dotted ∞ (survey/infinity.js) above the name, and the ways in.
// Screen 1 is a white frame round one rounded panel, with two zones cut out of it: top left for
// the header's logo, bottom right for the card. In the panel: artifact cutouts on the gallery's
// moving gradient (survey/noise.js, as behind custom goods). They drop straight down from above
// the panel, left of the card, and pile up from the bottom, like
// the Reel page (reel/index.html), until the pile reaches halfway up; then nothing more drops.
// Every so often a fire starts in the pile: it spreads to a few touching artifacts, each chars
// and burns through to ash, and the pile settles into the gap (and fills up again from above).
(() => {
  'use strict';

  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  /* ---------- the ∞ logo, on the card ---------- */

  document.getElementById('hero-title').before(window.makeInfinity('hero__infinity'));

  /* ---------- "Take the survey": down to the last paragraph, with Start ---------- */

  document.querySelectorAll('[data-to-survey]').forEach((a) => a.addEventListener('click', (e) => {
    e.preventDefault();
    const last = document.querySelector('#intro .intro__panel:last-child');
    last?.scrollIntoView({ behavior: calm.matches ? 'auto' : 'smooth' });
  }));

  /* ---------- the header: plain white over this screen, without its "Take the survey"
     (home.css .is-over-hero) ---------- */

  const hero = document.querySelector('.hero');
  const head = document.querySelector('.screen--intro .topbar');
  function syncHead() {
    const r = hero.getBoundingClientRect();
    head.classList.toggle('is-over-hero', r.height > 0 && r.bottom > head.offsetHeight / 2);
  }
  addEventListener('scroll', syncHead, { passive: true });
  new ResizeObserver(syncHead).observe(hero); // shown again after another screen of the survey
  syncHead();

  /* ---------- falling cutouts ---------- */

  const { Engine, Bodies, Body, Composite, Vertices } = Matter;

  const H0 = 960;           // world height in units, on a screen-tall panel; the width follows its shape
  let H = H0;               // the same, but less on ?doc's shorter panel (resize()), so the cutouts keep their size
  const DROP_EVERY = 150;   // ms between drops on a screen as wide as it is tall (wider: faster)
  // ?doc in the address: a clean first screen for documentation (no logo tab, no card, the
  // cutouts a little larger). The page is otherwise unchanged.
  const DOC = new URLSearchParams(location.search).has('doc');
  if (DOC) document.documentElement.classList.add('is-doc');
  const BIGGER = DOC ? 1.2 : 1;
  const SIZE = [150 * BIGGER, 230 * BIGGER];  // typical item size in world units (scaled by each cutout's own shape)
  const MAX_ITEMS = 160;    // hard stop, in case the pile never quite reaches the line
  const AIRBORNE = 5;       // at most this many falling at once

  const box = document.getElementById('hero-fall');
  const canvas = box.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  // the fires' flames, on their own canvas over the cutouts (filtered in home.css)
  const flameCanvas = document.createElement('canvas');
  flameCanvas.className = 'hero__flames';
  box.append(flameCanvas);
  const fx = flameCanvas.getContext('2d');

  /* ---------- the panel's outline ---------- */
  // A rounded rectangle inset by the frame, less two zones, each the frame's width clear of what
  // it holds: the header's logo (top left) and the card (bottom right; on phones the card runs
  // the full width, so the panel simply ends above it). Measured in css px from the panel's box,
  // clipped to with clip-path, and handed to the physics (in world units) as its walls.
  const cardEl = document.querySelector('.hero__card');
  const brandEl = head.querySelector('.brand');
  let geo = null; // css px: { w, h, L, T, R, B, nl, nt (card zone, or null), tl: { r, b } (logo zone) }

  function measure() {
    const r = box.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    const c = cardEl.getBoundingClientRect();
    const f = r.bottom - c.bottom; // the card sits a frame's width in from the corner
    const L = f, T = f, R = r.width - f, B = r.height - f;
    const top = r.top + window.scrollY; // the panel's top on the page; the header is fixed at the top of it
    const b = brandEl.getBoundingClientRect();
    const tl = b.width && !DOC ? { r: b.right - r.left + f * 1.6, b: b.bottom - top + f * 1.2 } : null;
    const nl = c.left - r.left - f, nt = c.top - r.top - f;
    const full = nl <= L + 1; // phones: the card spans the width
    if (DOC) return { w: r.width, h: r.height, f, L, T, R, B, nl: null, nt: null, tl }; // no card zone
    return { w: r.width, h: r.height, f, L, T, R, B: full ? nt : B, nl: full ? null : nl, nt: full ? null : nt, tl };
  }

  // A closed path through pts (clockwise), each corner rounded off with radius rad (less where
  // the sides are short) unless the point says square: convex corners bulge out, the cut-out
  // zones' inner corners curve in.
  function roundedPath(pts, rad) {
    const n = pts.length;
    let d = '';
    pts.forEach((p, i) => {
      const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n];
      const la = Math.hypot(p.x - a.x, p.y - a.y), lb = Math.hypot(b.x - p.x, b.y - p.y);
      const k = p.square ? 0 : Math.min(rad, la / 2, lb / 2);
      if (!k) { d += `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)} `; return; }
      const p1 = { x: p.x + ((a.x - p.x) / la) * k, y: p.y + ((a.y - p.y) / la) * k };
      const p2 = { x: p.x + ((b.x - p.x) / lb) * k, y: p.y + ((b.y - p.y) / lb) * k };
      const turn = (p.x - a.x) * (b.y - p.y) - (p.y - a.y) * (b.x - p.x); // > 0: convex (y down)
      d += `${i ? 'L' : 'M'}${p1.x.toFixed(1)} ${p1.y.toFixed(1)} A${k.toFixed(1)} ${k.toFixed(1)} 0 0 ${turn > 0 ? 1 : 0} ${p2.x.toFixed(1)} ${p2.y.toFixed(1)} `;
    });
    return `${d}Z`;
  }

  // The zones' own corners are square, all but the inner one (the logo's bottom right, the card's
  // top left); the panel's other corners stay round.
  function outlinePoints(g) {
    const { L, T, R, B, nl, nt, tl } = g;
    const pts = [];
    if (tl) pts.push({ x: L, y: tl.b, square: true }, { x: tl.r, y: tl.b }, { x: tl.r, y: T, square: true });
    else pts.push({ x: L, y: T });
    pts.push({ x: R, y: T });
    if (nl != null) pts.push({ x: R, y: nt, square: true }, { x: nl, y: nt }, { x: nl, y: B, square: true });
    else pts.push({ x: R, y: B });
    pts.push({ x: L, y: B });
    return pts;
  }

  function clip(g) {
    const rad = DOC ? 0 : g.f * 1.9; // as home.css --radius, which is about twice the frame (?doc: square)
    box.style.clipPath = `path('${roundedPath(outlinePoints(g), rad)}')`;
  }

  /* ---------- the backdrop: the gallery's moving gradient ---------- */
  // The noise field behind custom goods in the gallery (survey/results.js): a tiny canvas
  // stretched over the whole screen (home.css), drifting through all the category colours at the
  // gallery's pace, from a patch of its own on every load. Drawn while the screen is in view;
  // held still when motion is reduced.
  (() => {
    const N = window.SURVEY_NOISE;
    if (!N) return; // no noise.js: the plain pink behind it shows instead
    const FLOW = 0.5; // as in the gallery
    const sky = document.createElement('canvas');
    sky.className = 'hero__sky';
    sky.width = sky.height = N.PX;
    box.prepend(sky);
    const look = N.variant();
    let on = false, frame = 0;
    const paint = (time) => {
      N.draw(sky, time * FLOW, look);
      frame = on && !calm.matches ? requestAnimationFrame(paint) : 0;
    };
    paint(performance.now());
    new IntersectionObserver(([e]) => {
      on = e.isIntersecting;
      if (on && !frame) frame = requestAnimationFrame(paint);
    }).observe(box);
    calm.addEventListener('change', () => { if (on && !frame) frame = requestAnimationFrame(paint); });
  })();

  // film grain over the gradient (under the cutouts): a tile of random grey pixels,
  // drawn at half a device pixel each, blended over it (home.css .hero__grain)
  {
    const dpr = window.devicePixelRatio || 1;
    const tile = document.createElement('canvas');
    tile.width = tile.height = 256;
    const g = tile.getContext('2d');
    const px = g.createImageData(256, 256);
    for (let i = 0; i < px.data.length; i += 4) {
      const v = Math.random() * 255;
      px.data[i] = px.data[i + 1] = px.data[i + 2] = v;
      px.data[i + 3] = 255;
    }
    g.putImageData(px, 0, 0);
    const grain = document.createElement('div');
    grain.className = 'hero__grain';
    grain.style.backgroundImage = `url(${tile.toDataURL()})`;
    grain.style.backgroundSize = `${256 / dpr / 2}px`; // two grains to a device pixel: fine, soft grain
    canvas.before(grain); // over the gradient, under the cutouts
  }

  // ---- cutouts: the survey's own lists, minus retired items ---------------------------------
  const IMG = window.SURVEY_IMAGES || {};
  const items = window.SURVEY_CONTENT?.en?.items || [];
  const catOf = new Map(items.map((it) => [it.id, it.category]));
  const retired = new Set(items.filter((it) => it.retired).map((it) => it.id));
  // IMG.base is relative to survey/
  const base = new URL('survey/', document.baseURI);
  const sources = Object.entries(IMG.files || {})
    .filter(([id]) => !retired.has(id) && IMG.folders?.[catOf.get(id)])
    .map(([id, file]) => new URL(IMG.base + IMG.folders[catOf.get(id)] + '/' + file, base).href);
  for (let i = sources.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [sources[i], sources[j]] = [sources[j], sources[i]];
  }

  const ready = []; // { img, hull (unit-scaled, centred on the image), area, iw, ih }

  function convexHull(pts) {
    pts.sort((a, b) => a.x - b.x || a.y - b.y);
    const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
    const lower = [], upper = [];
    for (const p of pts) {
      while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
      lower.push(p);
    }
    for (let i = pts.length - 1; i >= 0; i--) {
      const p = pts[i];
      while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
      upper.push(p);
    }
    upper.pop(); lower.pop();
    return lower.concat(upper);
  }

  // Thin a hull to at most n points, keeping the ones that turn the most.
  function simplify(hull, n) {
    const pts = hull.slice();
    while (pts.length > n) {
      let worst = 0, worstArea = Infinity;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[(i - 1 + pts.length) % pts.length], b = pts[i], c = pts[(i + 1) % pts.length];
        const area = Math.abs((b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y));
        if (area < worstArea) { worstArea = area; worst = i; }
      }
      pts.splice(worst, 1);
    }
    return pts;
  }

  // Outline of the opaque part of a cutout, in units where the image's longer side is 1.
  // If the pixels can't be read (the page opened as a file:// URL), it's the plain rectangle.
  function outline(img) {
    const S = 96;
    const k = S / Math.max(img.naturalWidth, img.naturalHeight);
    const w = Math.max(1, Math.round(img.naturalWidth * k)), h = Math.max(1, Math.round(img.naturalHeight * k));
    const long = Math.max(w, h);
    const toUnit = (p) => ({ x: (p.x - w / 2) / long, y: (p.y - h / 2) / long });
    const rect = [toUnit({ x: 0, y: 0 }), toUnit({ x: w, y: 0 }), toUnit({ x: w, y: h }), toUnit({ x: 0, y: h })];
    let hull = rect;
    try {
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(img, 0, 0, w, h);
      const a = g.getImageData(0, 0, w, h).data;
      const pts = [];
      for (let y = 0; y < h; y++) {
        let l = -1, r = -1;
        for (let x = 0; x < w; x++) if (a[(y * w + x) * 4 + 3] > 60) { if (l < 0) l = x; r = x; }
        if (l >= 0) pts.push({ x: l, y }, { x: r + 1, y }, { x: l, y: y + 1 }, { x: r + 1, y: y + 1 });
      }
      if (pts.length >= 3) {
        const traced = simplify(convexHull(pts), 14).map(toUnit);
        if (Math.abs(Vertices.area(traced, true)) >= 0.02) hull = traced;
      }
    } catch (e) { /* keep the rectangle */ }
    return { hull, area: Math.abs(Vertices.area(hull, true)), iw: w / long, ih: h / long };
  }

  // Load a few at a time, in shuffled order, so the first drops start early.
  let next = 0;
  function loadMore() {
    if (next >= sources.length) return;
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => { ready.push({ img, ...outline(img) }); loadMore(); };
    img.onerror = loadMore;
    img.src = sources[next++];
  }
  for (let i = 0; i < 4; i++) loadMore();

  // ---- physics -------------------------------------------------------------------------------
  const engine = Engine.create({ enableSleeping: true, positionIterations: 10, velocityIterations: 8 });
  engine.gravity.y = 1.1;

  let W = 540;      // world width, from the box's shape (resize())
  let walls = [];
  let bodies = [];

  const wake = () => bodies.forEach((b) => Body.set(b, 'isSleeping', false));

  // The panel's edges in world units (from geo), and the walls built along them.
  let edge = { L: 0, R: W, B: H, T: 0, nl: null, nt: null };
  let fullLine = H / 2;

  // floor, sides and the card's zone, rebuilt whenever the panel changes shape
  function build() {
    if (walls.length) Composite.remove(engine.world, walls);
    const u = geo ? H / geo.h : 1; // world units per css px
    edge = geo
      ? { L: geo.L * u, R: geo.R * u, T: geo.T * u, B: geo.B * u, nl: geo.nl == null ? null : geo.nl * u, nt: geo.nt == null ? null : geo.nt * u }
      : { L: 0, R: W, T: 0, B: H, nl: null, nt: null };
    fullLine = edge.T + (edge.B - edge.T) / 2; // half the panel
    const T = 400, TALL = H * 3;
    const wall = (x0, y0, x1, y1) => Bodies.rectangle((x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0, { isStatic: true, friction: 0.4 });
    walls = [
      wall(edge.L - T, edge.B, edge.R + T, edge.B + T),   // floor
      wall(edge.L - T, edge.B - TALL, edge.L, edge.B),    // sides reach well above the panel,
      wall(edge.R, edge.B - TALL, edge.R + T, edge.B),    // so items coming in from up there stay in
    ];
    if (edge.nl != null) walls.push(wall(edge.nl, edge.nt, edge.R + T, edge.B + T)); // the card's zone: a ledge
    Composite.add(engine.world, walls);
    wake(); // let the pile settle onto the new floor
  }

  let bag = [];
  function nextCutout() {
    if (!bag.length) {
      bag = ready.slice();
      for (let i = bag.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [bag[i], bag[j]] = [bag[j], bag[i]];
      }
    }
    return bag.pop();
  }

  // Where to land: of a few random spots left of the card's zone, the one where the pile
  // (counting items still in the air) is lowest, so the layers build up evenly instead of in
  // heaps. Returns the spot and the pile's surface there.
  function landing(half) {
    const left = edge.L + half, right = (edge.nl ?? edge.R) - half;
    const span = Math.max(1, right - left);
    let best = { x: left + span / 2, top: edge.B }, bestDepth = -Infinity;
    for (let i = 0; i < 6; i++) {
      const x = left + Math.random() * span;
      let top = edge.B;
      for (const b of bodies) {
        if (b.bounds.max.x > x - half * 0.5 && b.bounds.min.x < x + half * 0.5) top -= b.bounds.max.y - b.bounds.min.y;
      }
      if (top > bestDepth) { bestDepth = top; best = { x, top }; }
    }
    return best;
  }


  function drop(now) {
    const cut = nextCutout();
    if (!cut) return;
    // smaller in a narrow panel (phones), so a few don't fill it
    const narrow = Math.min(1, (edge.R - edge.L) / 700);
    const target = (SIZE[0] + Math.random() * (SIZE[1] - SIZE[0])) * narrow;
    // size by area, so long thin things don't come out huge and round ones tiny
    let s = target / Math.sqrt(cut.area / 0.55);
    s = Math.min(s, (Math.min(W, H0) * 0.44 * BIGGER) / Math.max(cut.iw, cut.ih)); // nothing over 44% of the frame's shorter side
    const verts = cut.hull.map((p) => ({ x: p.x * s, y: p.y * s }));
    const centre = Vertices.centre(verts);
    const half = (Math.max(cut.iw, cut.ih) * s) / 2;
    // straight down onto its spot, from just above the panel
    const to = landing(half);
    const body = Bodies.fromVertices(to.x, edge.T - half - 20, [verts], {
      friction: 0.35,
      frictionStatic: 0.8,
      restitution: 0.15,
      density: 0.0012,
      sleepThreshold: 40,
    });
    Body.setAngle(body, (Math.random() - 0.5) * 1.2);
    Body.setAngularVelocity(body, (Math.random() - 0.5) * 0.06);
    Body.setVelocity(body, { x: (Math.random() - 0.5) * 0.6, y: 2 + Math.random() * 2 });
    body.cut = { img: cut.img, w: cut.iw * s, h: cut.ih * s, ox: -centre.x, oy: -centre.y };
    body.born = now;
    Composite.add(engine.world, body);
    bodies.push(body);
  }

  const settled = (b, now) => b.isSleeping || (now - b.born > 1500 && b.speed < 0.3);

  // Full: something that has landed (slow, not still falling in) has its top above fullLine,
  // halfway up the panel.
  // Landed rather than fully at rest, so drops stop as soon as the pile gets there instead of
  // piling on while it settles. Checked as the pile grows, and again if the box gets taller.
  const landed = (b, now) => b.isSleeping || (now - b.born > 500 && b.speed < 1.5);
  function isFull(now) {
    if (bodies.length >= MAX_ITEMS) return true;
    const pileEnd = edge.nl ?? Infinity; // the pile left of the card's zone (not the ledge above it)
    return bodies.some((b) => landed(b, now) && b.position.x < pileEnd && b.bounds.min.y < fullLine);
  }

  let lastDrop = -Infinity;
  function step(now, dt) {
    // the same rain per unit of width, whatever the screen's shape
    // only a few in the air at once, so once the pile reaches the line, no more than those land on it
    const airborne = bodies.reduce((n, b) => n + (landed(b, now) ? 0 : 1), 0);
    if (ready.length && airborne < AIRBORNE && now - lastDrop > DROP_EVERY * Math.min(1.5, H / W) && !isFull(now) && geo) {
      drop(now);
      lastDrop = now;
    }
    // the ledge above the card's zone sheds anything that comes to rest on it, into the pile
    if (edge.nl != null) {
      for (const b of bodies) {
        if (b.position.x > edge.nl && b.bounds.max.y < edge.nt + 8 && b.speed < 1.2 && now - b.born > 600) {
          Body.set(b, 'isSleeping', false);
          Body.setVelocity(b, { x: -5, y: b.velocity.y });
          Body.setAngularVelocity(b, -0.04);
        }
      }
    }
    Engine.update(engine, dt);
  }

  /* ---------- fire ---------- */
  // A burning artifact chars outward from where it caught (a ragged front: distance plus noise),
  // the burnt part falls away as ash, and flames rise straight up from the burning edge however
  // the artifact is tilted. While it burns, it can set touching artifacts alight, mostly the
  // ones above it, until the fire has taken its share; then it dies out and the next one is a
  // while off.

  const FIRST_FIRE = [2500, 4500]; // ms after the pile first fills up
  const FIRE_GAP = [9000, 16000];   // ms from one fire dying out to the next starting
  const BURN_MS = 4200;             // ms for one artifact to burn right through
  const SPREAD = [4, 8];            // how many artifacts one fire takes, at most
  const RES = 220;                  // burn canvases are at most this many px along the longer side

  let burning = [];   // bodies alight
  let flames = [];    // flame and smoke particles, flame-canvas px
  let ashes = [];     // falling ash flakes, canvas px
  let budget = 0;     // artifacts the current fire may still take
  let fireTimer = 0;
  let firstFull = false;

  const rand = ([a, b]) => a + Math.random() * (b - a);

  // flame sprites, as on the survey's burning cutouts: soft radial blobs, drawn as tall streaks
  function blob(r, g, b) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const x = c.getContext('2d');
    const grd = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, `rgba(${r},${g},${b},1)`);
    grd.addColorStop(0.45, `rgba(${r},${g},${b},.45)`);
    grd.addColorStop(1, `rgba(${r},${g},${b},0)`);
    x.fillStyle = grd;
    x.fillRect(0, 0, 64, 64);
    return c;
  }
  const sprites = { core: blob(255, 232, 160), mid: blob(255, 165, 70), tip: blob(255, 120, 70), smoke: blob(60, 55, 50) };

  // Smooth value noise in 0..1 (two octaves), to make the burn line ragged like paper.
  function noise(w, h, cell) {
    const out = new Float32Array(w * h);
    for (const [size, weight] of [[cell, 0.65], [cell / 2.5, 0.35]]) {
      const gw = Math.ceil(w / size) + 2, gh = Math.ceil(h / size) + 2;
      const grid = Float32Array.from({ length: gw * gh }, Math.random);
      for (let y = 0; y < h; y++) {
        const gy = y / size, y0 = Math.floor(gy), fy = gy - y0, sy = fy * fy * (3 - 2 * fy);
        for (let x = 0; x < w; x++) {
          const gx = x / size, x0 = Math.floor(gx), fxx = gx - x0, sx = fxx * fxx * (3 - 2 * fxx);
          const a = grid[y0 * gw + x0], b = grid[y0 * gw + x0 + 1];
          const c = grid[(y0 + 1) * gw + x0], d = grid[(y0 + 1) * gw + x0 + 1];
          out[y * w + x] += weight * ((a + (b - a) * sx) + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sy);
        }
      }
    }
    return out;
  }

  // body-frame point (world units, unrotated) <-> its burn canvas's pixel
  function toWorld(b, px, py) {
    const f = b.burn, c = b.cut;
    const bx = px / f.k + c.ox - c.w / 2, by = py / f.k + c.oy - c.h / 2;
    const cos = Math.cos(b.angle), sin = Math.sin(b.angle);
    return { x: b.position.x + bx * cos - by * sin, y: b.position.y + bx * sin + by * cos };
  }
  function toLocal(b, k, wx, wy) {
    const c = b.cut, dx = wx - b.position.x, dy = wy - b.position.y;
    const cos = Math.cos(-b.angle), sin = Math.sin(-b.angle);
    const bx = dx * cos - dy * sin, by = dx * sin + dy * cos;
    return { x: (bx - (c.ox - c.w / 2)) * k, y: (by - (c.oy - c.h / 2)) * k };
  }

  // Set b alight, catching at the world point `from` (the nearest spot on it), or anywhere on it.
  function ignite(b, from, now) {
    if (b.burn || b.gone) return false;
    const c = b.cut;
    const k = Math.min(scale, RES / Math.max(c.w, c.h)); // burn-canvas px per world unit
    const w = Math.max(2, Math.round(c.w * k)), h = Math.max(2, Math.round(c.h * k));
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const g = cv.getContext('2d', { willReadFrequently: true });
    g.drawImage(c.img, 0, 0, w, h);
    let src;
    try { src = g.getImageData(0, 0, w, h); } catch (e) { return false; } // file://: no fire
    const opaque = [];
    for (let i = 0; i < w * h; i++) if (src.data[i * 4 + 3] > 40) opaque.push(i);
    if (opaque.length < 20) return false;
    // where it catches, in burn-canvas px
    let at;
    if (from) {
      const p = toLocal(b, k, from.x, from.y);
      at = { x: Math.min(w, Math.max(0, p.x)), y: Math.min(h, Math.max(0, p.y)) };
    } else {
      const i = opaque[Math.floor(Math.random() * opaque.length)];
      at = { x: i % w, y: Math.floor(i / w) };
    }
    const D = Math.min(w, h);
    const n = noise(w, h, D * 0.35);
    const v = new Float32Array(w * h);
    let far = 0;
    for (const i of opaque) {
      v[i] = Math.hypot((i % w) - at.x, Math.floor(i / w) - at.y) + (n[i] - 0.5) * D * 0.35;
      if (v[i] > far) far = v[i];
    }
    const CHAR = D * 0.16;
    b.burn = {
      start: now, k, w, h, cv, g, src: src.data, out: g.createImageData(w, h), v, opaque: Uint32Array.from(opaque),
      far, CHAR, EMBER: D * 0.06, SCORCH: D * 0.2, front: 0, frame: 0,
    };
    b.cut.burnt = cv;
    burning.push(b);
    budget--;
    return true;
  }

  // Repaint b's burn canvas for the front's current reach.
  function paint(b) {
    const f = b.burn, { src, v, opaque, CHAR, EMBER, SCORCH, front } = f, px = f.out.data;
    const heat = 0.8 + Math.random() * 0.2;
    for (const i of opaque) {
      const j = i * 4;
      let r = src[j], g = src[j + 1], bl = src[j + 2], a = src[j + 3];
      const behind = front - v[i]; // how long ago the front passed here (px); < 0: not yet
      if (behind > CHAR) {
        a = 0; // burnt away
      } else if (behind > 0) {
        // char: dark brown just behind the front, black at the burnt lip, glowing at the lip
        const t = behind / CHAR;
        const c = 0.6 + 0.35 * t;
        r = r * (1 - c) + 22 * c;
        g = g * (1 - c) + 13 * c;
        bl = bl * (1 - c) + 8 * c;
        const e = heat * Math.max(0, 1 - (CHAR - behind) / EMBER);
        r += (255 - r) * e;
        g += (130 - g) * e;
        bl += (30 - bl) * e * 0.6;
      } else if (behind > -SCORCH) {
        // scorch: a brown heat stain ahead of the front, fading back into the print
        const t = (1 + behind / SCORCH) * 0.6;
        r = r * (1 - t) + 92 * t;
        g = g * (1 - t) + 58 * t;
        bl = bl * (1 - t) + 26 * t;
      }
      px[j] = r; px[j + 1] = g; px[j + 2] = bl; px[j + 3] = a;
    }
    f.g.putImageData(f.out, 0, 0);
  }

  // A random spot of b where (front - v) falls in [lo, hi], in world units; null if none found.
  function spotOn(b, lo, hi) {
    const f = b.burn;
    for (let tries = 0; tries < 14; tries++) {
      const i = f.opaque[Math.floor(Math.random() * f.opaque.length)];
      const behind = f.front - f.v[i];
      if (behind >= lo && behind <= hi) return toWorld(b, i % f.w, Math.floor(i / f.w));
    }
    return null;
  }

  function burnStep(now, dt) {
    const k = scale; // canvas px per world unit
    const dpr = canvas.width / (box.clientWidth || 1);
    for (const b of burning) {
      const f = b.burn;
      const t = Math.min(1, (now - f.start) / BURN_MS);
      f.front = (f.far + f.CHAR + 2) * t ** 1.15; // catches slowly, then runs
      if (++f.frame % 2 === 0 || t === 1) paint(b);
      const ramp = Math.min(1, (now - f.start) / 400) * (t < 0.92 ? 1 : (1 - t) / 0.08);
      const size = Math.sqrt(b.cut.w * b.cut.h) * k; // canvas px across
      // flames off the burning edge, rising straight up the screen
      const rate = 260 * ramp * Math.min(2.5, size / (140 * dpr)); // dense, so the flames merge into one sheet
      for (let m = Math.floor(rate * dt + Math.random()); m > 0; m--) {
        const p = spotOn(b, f.CHAR * 0.15, f.CHAR * 1.02);
        if (!p) continue;
        const x = p.x * k, y = p.y * k;
        flames.push({
          x0: x + (Math.random() - 0.5) * 10 * dpr, x, y,
          vy: -(40 + Math.random() * 20) * dpr,
          age: 0, life: 0.35 + Math.random() * 0.35,
          size: (9 + Math.random() * 6) * dpr, u: x / (32 * dpr),
          smoke: Math.random() < 0.06,
        });
      }
      // ash: flakes break off where it has just burnt away
      for (let m = Math.floor(22 * ramp * dt + Math.random()); m > 0; m--) {
        const p = spotOn(b, f.CHAR * 0.9, f.CHAR * 1.6);
        if (p) ashes.push(flake(p.x * k, p.y * k, dpr));
      }
      // it can catch what it touches: mostly what's above it, while it's burning hard
      if (budget > 0 && t > 0.12 && t < 0.8) {
        const pad = 14;
        for (const o of bodies) {
          if (o.burn || o.gone || budget <= 0) continue;
          if (o.bounds.min.x > b.bounds.max.x + pad || o.bounds.max.x < b.bounds.min.x - pad ||
              o.bounds.min.y > b.bounds.max.y + pad || o.bounds.max.y < b.bounds.min.y - pad) continue;
          const above = o.position.y < b.position.y;
          if (Math.random() < (above ? 1.6 : 0.5) * dt) ignite(o, b.position, now);
        }
      }
      if (t === 1) {
        // burnt through: gone, and the pile settles into the gap
        b.gone = true;
        Composite.remove(engine.world, b);
        for (let m = 0; m < 14; m++) ashes.push(flake(b.position.x * k + (Math.random() - 0.5) * size * 0.5, b.position.y * k + (Math.random() - 0.5) * size * 0.5, dpr));
      }
    }
    if (burning.some((b) => b.gone)) {
      bodies = bodies.filter((b) => !b.gone);
      burning = burning.filter((b) => !b.gone);
      wake();
      if (!burning.length) nextFire(rand(FIRE_GAP));
    }

    // flames rise and sway together; ash drifts down, turning, and fades
    const time = now / 1000;
    for (let i = flames.length - 1; i >= 0; i--) {
      const q = flames[i];
      q.age += dt;
      if (q.age >= q.life) { flames.splice(i, 1); continue; }
      q.vy -= 60 * dpr * dt;
      q.y += q.vy * dt;
      const climbed = q.age / q.life;
      q.x = q.x0 + Math.sin(time * 2.1 + q.u - q.age * 1.6) * 9 * dpr * climbed + Math.sin(time * 5.3 + q.u * 2) * 3 * dpr;
    }
    for (let i = ashes.length - 1; i >= 0; i--) {
      const a = ashes[i];
      a.age += dt;
      if (a.age >= a.life || a.y > canvas.height + 20) { ashes.splice(i, 1); continue; }
      a.vy = Math.min(a.vy + 50 * dpr * dt, 55 * dpr);
      a.x += (a.vx + Math.sin(time * 1.7 + a.phase) * 14 * dpr) * dt;
      a.y += a.vy * dt;
      a.rot += a.vr * dt;
    }
  }

  function flake(x, y, dpr) {
    return {
      x, y, vx: (Math.random() - 0.5) * 20 * dpr, vy: -(10 + Math.random() * 25) * dpr, // a little lift off the heat first
      rot: Math.random() * 6.3, vr: (Math.random() - 0.5) * 4, phase: Math.random() * 6.3,
      size: (2 + Math.random() * 4) * dpr, shade: 40 + Math.random() * 70,
      age: 0, life: 2.5 + Math.random() * 2,
    };
  }

  // Start a fire on a resting artifact somewhere in view and clear of the card (or try again soon).
  function startFire() {
    fireTimer = 0;
    if (calm.matches || !seen || document.hidden || burning.length) return nextFire(3000);
    const now = performance.now();
    const card = document.querySelector('.hero__card')?.getBoundingClientRect();
    const r = box.getBoundingClientRect();
    const u = H / (r.height || 1); // world units per css px
    const under = (b) => card && card.width &&
      b.position.x > (card.left - r.left) * u && b.position.x < (card.right - r.left) * u &&
      b.position.y > (card.top - r.top) * u && b.position.y < (card.bottom - r.top) * u;
    const pool = bodies.filter((b) => settled(b, now) && !under(b) && b.position.y > H * 0.15 && b.position.y < H * 0.95);
    if (pool.length < 4) return nextFire(3000);
    budget = Math.round(rand(SPREAD));
    if (!ignite(pool[Math.floor(Math.random() * pool.length)], null, now)) return nextFire(3000);
    run();
  }
  function nextFire(ms) {
    clearTimeout(fireTimer);
    fireTimer = setTimeout(startFire, ms);
  }

  // ---- drawing -------------------------------------------------------------------------------
  let scale = 1;
  function resize() {
    const r = box.getBoundingClientRect();
    if (!r.width || !r.height) return; // hidden (another screen of the survey is showing)
    const dpr = window.devicePixelRatio || 1;
    canvas.width = flameCanvas.width = Math.round(r.width * dpr);
    canvas.height = flameCanvas.height = Math.round(r.height * dpr);
    // ?doc: the panel is shorter than the screen, and the world with it, so a unit is as many px as usual
    if (DOC) H = H0 * (r.height / (window.innerHeight || r.height));
    scale = canvas.height / H;
    W = H * (r.width / r.height);
    geo = measure();
    if (geo) clip(geo);
    build();
    if (calm.matches) still();
    else draw();
  }

  function draw() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height); // the pink is the box's own background
    ctx.imageSmoothingQuality = 'high';
    for (const b of bodies) {
      const c = b.cut;
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      ctx.translate(b.position.x, b.position.y);
      ctx.rotate(b.angle);
      ctx.drawImage(c.burnt || c.img, c.ox - c.w / 2, c.oy - c.h / 2, c.w, c.h);
    }
    // ash on top of the pile
    for (const a of ashes) {
      const k = a.age / a.life;
      ctx.setTransform(Math.cos(a.rot), Math.sin(a.rot), -Math.sin(a.rot), Math.cos(a.rot), a.x, a.y);
      ctx.globalAlpha = k < 0.6 ? 0.9 : 0.9 * (1 - (k - 0.6) / 0.4);
      ctx.fillStyle = `rgb(${a.shade},${a.shade * 0.95},${a.shade * 0.9})`;
      ctx.fillRect(-a.size / 2, -a.size / 3, a.size, a.size * 0.66);
    }
    ctx.globalAlpha = 1;

    // flames: smoke first (normal blend), then fire on top (additive)
    fx.setTransform(1, 0, 0, 1, 0, 0);
    fx.clearRect(0, 0, flameCanvas.width, flameCanvas.height);
    if (!flames.length) return;
    fx.globalCompositeOperation = 'source-over';
    for (const q of flames) {
      if (!q.smoke) continue;
      const k = q.age / q.life, s = q.size * (1 + k * 1.5);
      fx.globalAlpha = 0.18 * (1 - k);
      fx.drawImage(sprites.smoke, q.x - s, q.y - s * 1.5, s * 2, s * 2);
    }
    fx.globalCompositeOperation = 'lighter';
    for (const q of flames) {
      if (q.smoke) continue;
      const k = q.age / q.life, s = q.size * (1 - k * 0.6); // tapers toward the tip
      const spr = k < 0.18 ? sprites.core : k < 0.55 ? sprites.mid : sprites.tip;
      fx.globalAlpha = 0.45 * (1 - k) ** 1.3;
      fx.drawImage(spr, q.x - s * 0.8, q.y - s * 2.2, s * 1.6, s * 4); // tall, narrow streaks
    }
    fx.globalAlpha = 1;
    fx.globalCompositeOperation = 'source-over';
  }

  // Reduced motion: no falling and no fire. Fill the frame out of sight, settle it, show it still.
  let stillTimer = 0;
  function still() {
    clearTimeout(stillTimer);
    if (ready.length < Math.min(24, sources.length)) { stillTimer = setTimeout(still, 200); return; }
    const FRAME = 1000 / 60;
    let t = 0;
    for (const b of bodies) Composite.remove(engine.world, b);
    bodies = [];
    burning = []; flames = []; ashes = [];
    while (!isFull(t)) {
      drop(t);
      for (let k = 0; k < 14; k++) { Engine.update(engine, FRAME); t += FRAME; }
    }
    for (let k = 0; k < 240; k++) Engine.update(engine, FRAME);
    draw();
  }

  // ---- run -----------------------------------------------------------------------------------
  // Only while the hero is on screen, and only while something is moving: drops until the pile
  // is full and at rest, and any fire until it has died out and its ash has settled
  // (requestAnimationFrame also stops while the tab is in the background).
  let seen = false, raf = 0, last = 0;
  const resting = () => bodies.length && bodies.every((b) => b.isSleeping);
  function tick(now) {
    const dt = Math.min(now - last, 1000 / 30);
    last = now;
    step(now, dt);
    burnStep(now, dt / 1000);
    draw();
    const full = isFull(now);
    if (full && !firstFull) { firstFull = true; nextFire(rand(FIRST_FIRE)); }
    const done = full && resting() && !burning.length && !flames.length && !ashes.length;
    raf = seen && !calm.matches && !done ? requestAnimationFrame(tick) : 0;
  }
  function run() {
    if (seen && !calm.matches && !raf) {
      last = performance.now();
      raf = requestAnimationFrame(tick);
    }
  }
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; run(); }).observe(box);
  new ResizeObserver(() => { resize(); run(); }).observe(box);
  new ResizeObserver(() => { resize(); run(); }).observe(cardEl); // the card's zone changes the outline
  document.fonts?.ready.then(() => { resize(); run(); }); // the logo's width, once its font is in
  calm.addEventListener('change', () => (calm.matches ? still() : run()));
  resize();
})();
