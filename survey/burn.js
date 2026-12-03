/*
 * Burning cutouts, shared by the survey (app.js: picks in the tin, the landing's stickers) and
 * the store (store/store.js: burning an order digitally). Moved here unchanged from app.js.
 *
 * SURVEY_BURN.create(img, w, h, done, scrub) → [image canvas, flame canvas, burnOut, hover]
 * (see create() below). The flame canvas takes .pill__flames (survey/style.css), whose look
 * needs the #flame-edge SVG filter on the page.
 */
/* ---------- burning cutouts: the edges catch, char and curl in, but it never burns up ---------- */
/* (until Continue: then each pick burns right through to nothing before the page moves on) */

window.SURVEY_BURN = (() => {
  'use strict';
  const DURATION = 2800; // ms for the burn to creep in and die down
  const FIRE_DELAY = 1000; // ms after landing in the tin before it catches fire
  const CHAR_DELAY = 2000; // ms after the fire starts before the edges begin to blacken
  const DEPTH = 0.06; // how far it creeps in, as a share of the image's shorter side
  const LOST = 0.3; // outer share of the burnt depth that falls away; the rest stays as char
  const EMBER = 0.18; // width of the glowing line at the burning edge
  const SCORCH = 0.9; // brown tint beyond the char, as a share of DEPTH
  const SCRUB = 4500; // ms for a hovered sticker to burn right through (and as long to come back)
  const SCRUB_CHAR = 0.35; // share of that spent charring the edges before it burns on inward
  const fields = new Map(); // src@size -> prepared pixels, so each cutout is analysed once

  // Smooth value noise in 0..1 (two octaves) to make the burn line ragged like paper.
  function noise(w, h, cell) {
    const out = new Float32Array(w * h);
    for (const [size, weight] of [[cell, 0.65], [cell / 2.5, 0.35]]) {
      const gw = Math.ceil(w / size) + 2, gh = Math.ceil(h / size) + 2;
      const grid = Float32Array.from({ length: gw * gh }, Math.random);
      for (let y = 0; y < h; y++) {
        const gy = y / size, y0 = Math.floor(gy), fy = gy - y0, sy = fy * fy * (3 - 2 * fy);
        for (let x = 0; x < w; x++) {
          const gx = x / size, x0 = Math.floor(gx), fx = gx - x0, sx = fx * fx * (3 - 2 * fx);
          const a = grid[y0 * gw + x0], b = grid[y0 * gw + x0 + 1];
          const c = grid[(y0 + 1) * gw + x0], d = grid[(y0 + 1) * gw + x0 + 1];
          out[y * w + x] += weight * ((a + (b - a) * sx) + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sy);
        }
      }
    }
    return out;
  }

  // For every visible pixel: how soon it burns (distance in from the visible edge, roughened).
  function prepare(img, w, h) {
    const key = img.src && `${img.src}@${w}x${h}`; // snapshots of plain pills have no src: not cached
    if (key && fields.has(key)) return fields.get(key);
    const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    ctx.canvas.width = w;
    ctx.canvas.height = h;
    ctx.drawImage(img, 0, 0, w, h);
    const src = ctx.getImageData(0, 0, w, h).data; // throws on file:// (tainted canvas)

    // two-pass chamfer distance to the nearest transparent pixel (outside the image counts too)
    const dist = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) dist[i] = src[i * 4 + 3] > 40 ? 1e9 : 0;
    const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : dist[y * w + x]);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (dist[i]) dist[i] = Math.min(dist[i], at(x - 1, y) + 1, at(x, y - 1) + 1, at(x - 1, y - 1) + 1.4, at(x + 1, y - 1) + 1.4);
      }
    }
    for (let y = h - 1; y >= 0; y--) {
      for (let x = w - 1; x >= 0; x--) {
        const i = y * w + x;
        if (dist[i]) dist[i] = Math.min(dist[i], at(x + 1, y) + 1, at(x, y + 1) + 1, at(x + 1, y + 1) + 1.4, at(x - 1, y + 1) + 1.4);
      }
    }

    const D = DEPTH * Math.min(w, h);
    const n = noise(w, h, D * 1.3);
    const v = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) v[i] = dist[i] + (n[i] - 0.5) * D * 1.1;
    // non-empty pixels ordered by burn value: repaints only touch the edge band, and flames
    // can be spawned right on the burning lip
    const visible = [];
    for (let i = 0; i < w * h; i++) if (src[i * 4 + 3]) visible.push(i);
    const order = Uint32Array.from(visible.sort((p, q) => v[p] - v[q]));
    const field = { w, h, src, v, D, order, deepest: order.length ? v[order[order.length - 1]] : 0 };
    if (key) fields.set(key, field);
    return field;
  }

  // First index in f.order whose burn value is >= val.
  function upto(f, val) {
    const { order, v } = f;
    let a = 0, b = order.length;
    while (a < b) { const m = (a + b) >> 1; if (v[order[m]] < val) a = m + 1; else b = m; }
    return a;
  }

  // Paint the burn at progress t (0..1) into out (ImageData). After one `full` pass, only the
  // band the fire has reached changes, so later passes walk just that part of f.order.
  // `gone` (0..1) burns on from there right through to the middle. Returns how far in the
  // edge has burnt away, so flames can rise from it.
  function paint(f, out, t, flicker, full, gone = 0) {
    const { src, v, D, order } = f, px = out.data;
    let front = D * (1 - (1 - t) ** 3); // fast at first, then dies down
    // the blackening fades in (t = 0 leaves the image untouched) instead of appearing at once
    const fin = Math.min(1, t / 0.4);
    let fade = fin * fin * (3 - 2 * fin);
    let lost = front * LOST - D * 0.6 * (1 - fade); // anything nearer the edge than this has burnt away
    let heat = (1 - t) ** 1.5 * flicker * fade; // ember glow fades as the fire goes out
    if (gone) {
      // the front races to the middle with the burnt-away edge close behind; it flares, then dies
      const band = D * (1 - LOST);
      front += (f.deepest + band - front) * (1 - (1 - gone) ** 2);
      lost += (f.deepest + 1 - lost) * gone ** 1.4;
      fade = Math.max(fade, Math.min(1, gone * 8));
      heat = flicker * Math.min(1, gone * 6) * (1 - gone ** 3);
    }
    const emberW = D * EMBER, charW = Math.max(front - lost, 1e-3), scorchW = D * SCORCH;
    const n = full ? v.length : upto(f, front + scorchW + 1);
    for (let k = 0; k < n; k++) {
      const i = full ? k : order[k], j = i * 4;
      const a = src[j + 3];
      let r = src[j], g = src[j + 1], b = src[j + 2], alpha = a;
      const s = v[i];
      if (!a || s < lost) {
        alpha = 0;
      } else if (s < front) {
        // char: black at the burnt lip, easing to dark brown toward the front
        const k = (s - lost) / charW; // 0 at the lip .. 1 at the front
        const c = (0.95 - 0.35 * k) * fade;
        r = r * (1 - c) + 22 * c;
        g = g * (1 - c) + 13 * c;
        b = b * (1 - c) + 8 * c;
        // glowing edge right where it's burning
        const e = heat * Math.max(0, 1 - (s - lost) / emberW);
        r += (255 - r) * e;
        g += (130 - g) * e;
        b += (30 - b) * e * 0.6;
        alpha = a * (0.85 + 0.15 * k);
      } else if (s < front + scorchW) {
        // scorch: brown heat stain fading back into the print
        const k = (1 - (s - front) / scorchW) * 0.6 * fade;
        r = r * (1 - k) + 92 * k;
        g = g * (1 - k) + 58 * k;
        b = b * (1 - k) + 26 * k;
      }
      px[j] = r;
      px[j + 1] = g;
      px[j + 2] = b;
      px[j + 3] = alpha;
    }
    return lost;
  }

  /* flames: soft additive particles rising from the whole outline, so the fire reads as one
     continuous ring hugging the object, spreading round it as it catches */

  const SPREAD = 2.2; // s for the fire to run all the way round an outline
  const GROW = 0.5; // s for the fire to build up at a spot once it gets there
  const SPACING = 14; // css px between spots on the outline that feed the fire

  let sprites = null;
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

  // Outer outline of every sizeable shape in the cutout, as closed point loops (canvas px).
  // Moore-neighbour tracing on a half-resolution mask.
  function outlines(f, step) {
    if (f.loops) return f.loops;
    const W = Math.ceil(f.w / step), H = Math.ceil(f.h / step);
    const m = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) m[y * W + x] = f.src[((y * step) * f.w + x * step) * 4 + 3] > 40 ? 1 : 0;
    }
    const fg = (x, y) => x >= 0 && y >= 0 && x < W && y < H && m[y * W + x];
    const DX = [1, 1, 0, -1, -1, -1, 0, 1], DY = [0, 1, 1, 1, 0, -1, -1, -1]; // clockwise from east
    const dirOf = (dx, dy) => DX.findIndex((v, k) => v === dx && DY[k] === dy);
    const seen = new Uint8Array(W * H);
    const loops = [];
    for (let i = 0; i < W * H; i++) {
      if (!m[i] || seen[i]) continue;
      // mark the whole shape so it's traced once
      let size = 0;
      const stack = [i];
      seen[i] = 1;
      while (stack.length) {
        const j = stack.pop(), x = j % W, y = (j / W) | 0;
        size++;
        for (let d = 0; d < 8; d += 2) {
          const nx = x + DX[d], ny = y + DY[d], nj = ny * W + nx;
          if (fg(nx, ny) && !seen[nj]) { seen[nj] = 1; stack.push(nj); }
        }
      }
      if (size < 60) continue; // specks
      // walk the boundary clockwise from its top-left pixel (scan order guarantees west is empty)
      let px = i % W, py = (i / W) | 0, back = 4;
      const sx = px, sy = py, pts = [];
      for (let guard = 0; guard < 8 * (W + H) * 4; guard++) {
        pts.push({ x: (px + 0.5) * step, y: (py + 0.5) * step });
        let moved = false;
        for (let k = 1; k <= 8; k++) {
          const d = (back + k) % 8;
          if (!fg(px + DX[d], py + DY[d])) continue;
          const prev = (back + k - 1) % 8;
          const qx = px + DX[prev], qy = py + DY[prev];
          px += DX[d];
          py += DY[d];
          back = dirOf(qx - px, qy - py);
          moved = true;
          break;
        }
        if (!moved || (px === sx && py === sy && pts.length > 2)) break;
      }
      if (pts.length < 12) continue;
      // smooth out pixel stair-steps, then measure along the loop
      const n = pts.length, sm = pts.map((_, k) => {
        let x = 0, y = 0;
        for (let o = -3; o <= 3; o++) { const q = pts[(k + o + n) % n]; x += q.x; y += q.y; }
        return { x: x / 7, y: y / 7 };
      });
      const len = [0];
      for (let k = 1; k <= n; k++) len.push(len[k - 1] + Math.hypot(sm[k % n].x - sm[k - 1].x, sm[k % n].y - sm[k - 1].y));
      loops.push({ pts: sm, len, total: len[n], size });
    }
    loops.sort((a, b) => b.size - a.size);
    f.loops = loops;
    return loops;
  }

  // Point at distance d along a loop.
  function along(loop, d) {
    const { pts, len, total } = loop;
    d = ((d % total) + total) % total;
    let a = 0, b = len.length - 1;
    while (a < b - 1) { const mid = (a + b) >> 1; if (len[mid] <= d) a = mid; else b = mid; }
    const p = pts[a % pts.length], q = pts[(a + 1) % pts.length], k = (d - len[a]) / ((len[a + 1] - len[a]) || 1);
    return { x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k };
  }

  // [image canvas, flame canvas, burnOut]: img (css size w x h) catches fire — the fire spreads round its
  // outline as one continuous, flickering wall while the edges char — or is already burnt if
  // `done`. The fire stays lit for as long as it's in the tin. burnOut(ms) burns it away completely
  // and resolves once the last flames have died. Falls back to the plain image where pixels
  // can't be read (opening the file directly).
  // With `scrub` (the landing's stickers) nothing burns on a timer: a 4th item, hover(on),
  // sets it alight and burns it on while on, then runs the burn back until it's untouched.
  function create(img, w, h, done, scrub = false) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cw = Math.round(w * dpr), ch = Math.round(h * dpr);
    let field;
    try {
      field = prepare(img, cw, ch);
    } catch (_) {
      const plain = document.createElement('img');
      plain.src = img.src;
      return [plain];
    }

    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d');
    const out = ctx.createImageData(cw, ch);
    let painted = false;
    let lostAt = 0; // how far in the edge has burnt away, as of the last paint
    const draw = (t, gone) => {
      // running backwards un-chars pixels behind the front, so scrubbing repaints them all
      lostAt = paint(field, out, t, 0.8 + Math.random() * 0.2, !painted || scrub, gone);
      painted = true;
      ctx.putImageData(out, 0, 0);
    };

    sprites ||= { core: blob(255, 232, 160), mid: blob(255, 165, 70), tip: blob(255, 120, 70), smoke: blob(60, 55, 50) };

    // flame layer: overhangs the image, mostly above it, since flames rise
    const M = { side: 36, top: 110, bottom: 12 }; // headroom for flames a short way above the object
    const FW = w + 2 * M.side, FH = h + M.top + M.bottom; // css px
    const flames = document.createElement('canvas');
    flames.className = 'pill__flames';
    flames.width = Math.round(FW * dpr);
    flames.height = Math.round(FH * dpr);
    Object.assign(flames.style, { left: `${-M.side}px`, top: `${-M.top}px`, width: `${FW}px`, height: `${FH}px` });
    const fx = flames.getContext('2d');
    const ox = M.side * dpr, oy = M.top * dpr;

    // evenly spaced spots round each outline; each starts feeding fire when the spread reaches it
    const spread = done ? SPREAD * 0.3 : SPREAD;
    const spots = [];
    outlines(field, Math.max(1, Math.round(dpr))).forEach((loop, li) => {
      const stepPx = SPACING * dpr;
      const n = Math.max(8, Math.round(loop.total / stepPx));
      const origin = Math.random() * loop.total;
      const delay = li ? 0.2 + Math.random() * 0.6 : 0; // smaller shapes catch a moment later
      const phase = Math.random() * 6.3;
      for (let k = 0; k < n; k++) {
        const d = (k / n) * loop.total;
        const p = along(loop, d), q = along(loop, d + stepPx);
        const tl = Math.hypot(q.x - p.x, q.y - p.y) || 1;
        const up = (q.x - p.x) / tl; // outward normal's upward part (clockwise loop, y down)
        const fromOrigin = Math.min(Math.abs(d - origin), loop.total - Math.abs(d - origin));
        spots.push({
          x: p.x + ox, y: p.y + oy,
          u: d / (32 * dpr) + phase, // position along the edge; nearby spots rise and sway alike
          climb: Math.min(1, Math.max(0.35, 0.6 + 0.5 * up)), // tallest off top edges, low underneath
          at: delay + (fromOrigin / (loop.total / 2)) * spread,
        });
      }
    });
    const parts = [];

    // timeline: lands in the tin -> catches fire FIRE_DELAY later -> edges blacken CHAR_DELAY after that
    const made = performance.now();
    let lit = scrub ? Infinity : made + FIRE_DELAY;
    let ending = null; // { at, ms } once it's burning right through
    let held = false, scrubbed = 0, fire = 0, idle = false; // scrub: hovered?, how far burnt (0..1), flame strength
    const start = done ? made - DURATION : lit + CHAR_DELAY;
    let t = done ? 1 : 0;
    draw(t);
    let last = made;
    let frame = 0;

    function tick(now) {
      if (!canvas.isConnected && now - made > 100) return; // replaced or removed
      requestAnimationFrame(tick);
      if (canvas.closest('[hidden]')) return; // screen hidden: idle (no layout read)
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (scrub && !held && !scrubbed && !fire && !parts.length) { // whole and cold: idle
        if (!idle) fx.clearRect(0, 0, flames.width, flames.height);
        idle = true;
        return;
      }
      idle = false;
      let gone = ending ? Math.min(1, Math.max(1e-3, (now - ending.at) / ending.ms)) : 0;
      if (scrub) {
        // forward while hovered, backward after; the fire burns whenever it's partly burnt
        const was = scrubbed;
        scrubbed = Math.min(1, Math.max(0, scrubbed + ((held ? 1 : -1) * dt * 1000) / SCRUB));
        const alight = scrubbed > 0.02 && scrubbed < 1;
        fire = Math.min(1, Math.max(0, fire + (alight ? dt : -dt) / 0.4));
        t = Math.min(1, scrubbed / SCRUB_CHAR);
        gone = Math.max(0, (scrubbed - SCRUB_CHAR) / (1 - SCRUB_CHAR));
        if (scrubbed !== was && (++frame % 2 === 0 || scrubbed === 0 || scrubbed === 1)) draw(t, gone);
      } else if (ending) {
        if (ending.left) draw(t, gone);
        if (gone === 1) ending.left = false; // burnt through: nothing left to repaint
      } else if (t < 1) {
        t = Math.min(1, Math.max(0, (now - start) / DURATION));
        if (t > 0 && (++frame % 2 === 0 || t === 1)) draw(t); // char creeps slowly; 30fps is plenty
      }

      // every lit spot keeps feeding the fire, so the ring stays continuous; burning through,
      // the outline is soon gone and the fire moves in with the burning edge instead
      const time = (now - lit) / 1000;
      const heat = 1 - t;
      const rim = (gone ? Math.max(0, 1 - gone * 2.5) : 1) * (scrub ? fire : 1);
      for (const s of spots) {
        const g = Math.min(1, Math.max(0, (time - s.at) / GROW)) * rim;
        if (!g || Math.random() > (18 + heat * 8) * g * dt) continue; // steady, dense feed keeps each sheet unbroken
        // how far the fire reaches here: swells and dips slowly, and smoothly from spot to spot
        const swell = (0.5 + 0.5 * Math.sin(time * 1.1 + s.u * 1.3)) * (0.6 + 0.4 * Math.sin(time * 0.7 - s.u * 0.8 + 2));
        const reach = s.climb * (0.35 + 0.65 * swell) * (0.85 + heat * 0.3) * g;
        parts.push({
          x0: s.x + (Math.random() - 0.5) * SPACING * dpr, x: s.x, y: s.y,
          vy: -(35 + Math.random() * 15) * dpr,
          age: 0, life: (0.3 + 0.5 * reach) * (0.9 + Math.random() * 0.2),
          size: (11 + Math.random() * 5) * dpr * (0.6 + 0.5 * reach), u: s.u,
          smoke: Math.random() < 0.04,
        });
      }
      if (gone > 0 && gone < 1) {
        // flames along the burning edge as it eats inward, thinning to smoke as it dies
        const from = upto(field, lostAt), to = upto(field, lostAt + field.D * 0.5);
        const n = (to - from) && spots.length * 12 * Math.min(1, gone * 6) * (1 - gone ** 2) * dt * (scrub ? fire : 1);
        for (let k = Math.floor(n + Math.random()); k > 0; k--) {
          const i = field.order[from + Math.floor(Math.random() * (to - from))];
          const x = (i % field.w) + ox, y = Math.floor(i / field.w) + oy;
          parts.push({
            x0: x, x, y,
            vy: -(35 + Math.random() * 15) * dpr,
            age: 0, life: (0.45 + Math.random() * 0.35) * (1 - gone * 0.4),
            size: (10 + Math.random() * 6) * dpr, u: x / (32 * dpr),
            smoke: Math.random() < 0.05 + gone * 0.3,
          });
        }
      }

      fx.clearRect(0, 0, flames.width, flames.height);
      for (let k = parts.length - 1; k >= 0; k--) {
        const q = parts[k];
        q.age += dt;
        if (q.age >= q.life) { parts.splice(k, 1); continue; }
        q.vy -= 50 * dpr * dt; // flames lift a little as they rise, but stay low
        q.y += q.vy * dt;
        // the whole sheet waves together, more the higher it climbs, so it bends rather than breaks
        const climbed = q.age / q.life;
        q.x = q.x0 + Math.sin(time * 2.1 + q.u - q.age * 1.6) * 8 * dpr * climbed + Math.sin(time * 5.3 + q.u * 2) * 3 * dpr;
      }
      // now and then a small tongue breaks off a flame's tip and floats up on its own; never more than 3 at once
      if (Math.random() < 3 * dt && parts.filter((q) => q.wisp).length < 3) {
        const tips = parts.filter((q) => !q.smoke && !q.wisp && q.age / q.life > 0.6);
        const q = tips[Math.floor(Math.random() * tips.length)];
        if (q) {
          const k = q.age / q.life, s = q.size * (1 - k * 0.6);
          parts.push({
            x0: q.x, x: q.x, y: q.y - s * 2.6, // just clear of the tip it came from
            vy: -(55 + Math.random() * 25) * dpr,
            age: 0, life: 0.35 + Math.random() * 0.25,
            size: q.size * 0.3, u: q.u, wisp: true,
          });
        }
      }
      // smoke first (normal blend), then fire on top (additive)
      fx.globalCompositeOperation = 'source-over';
      for (const q of parts) {
        if (!q.smoke) continue;
        const k = q.age / q.life, s = q.size * (1 + k * 1.5);
        fx.globalAlpha = 0.18 * (1 - k);
        fx.drawImage(sprites.smoke, q.x - s, q.y - s * 1.5, s * 2, s * 2);
      }
      fx.globalCompositeOperation = 'lighter';
      for (const q of parts) {
        if (q.smoke) continue;
        const k = q.age / q.life, s = q.size * (1 - k * 0.6); // tapers toward the tip
        const spr = q.wisp ? sprites.mid : k < 0.18 ? sprites.core : k < 0.55 ? sprites.mid : sprites.tip;
        // the sheet thins out gradually so its tip melts away; broken-off bits stay bright enough to see
        fx.globalAlpha = q.wisp ? 0.7 * (1 - k) : 0.45 * (1 - k) ** 1.3;
        fx.drawImage(spr, q.x - s * 0.8, q.y - s * 2.2, s * 1.6, s * 4); // tall, narrow streaks
      }
      fx.globalAlpha = 1;
      fx.globalCompositeOperation = 'source-over';
    }
    requestAnimationFrame(tick);

    const burnOut = (ms) => new Promise((resolve) => {
      const now = performance.now();
      lit = Math.min(lit, now); // not alight yet: catches at once
      ending = { at: now, ms, left: true };
      setTimeout(resolve, ms + 700); // the last flames take a moment to die down
    });
    const hover = (on) => {
      if (on && !scrubbed && !fire) lit = performance.now(); // catches afresh, spreading round again
      held = on;
    };
    return [canvas, flames, burnOut, hover];
  }

  return { create };
})();
