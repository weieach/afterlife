/*
 * Fireworks for the store's promo: rockets shoot out of an element (the hell bank note) in every
 * direction and burst into sparks in the category colours.
 *
 * STORE_FIREWORKS.start(canvas, origin, { duration }) → { stop() }
 *   canvas: a full-screen canvas; origin: the element they burst from (followed if it moves);
 *   duration: ms of launching (default: until stop()); the last sparks fade, then onEnd is called.
 * Nothing moves when the visitor prefers reduced motion.
 */
window.STORE_FIREWORKS = (() => {
  'use strict';

  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const COLORS = ['#E2B33A', '#ffd86b', '#C9424F', '#EE8A3E', '#DB5C93', '#8E68C9', '#3F8BD6', '#3FA596', '#ffffff'];
  const GRAVITY = 140; // px/s²
  const EVERY = 240; // ms between rockets

  function start(canvas, origin, { duration = Infinity, onEnd } = {}) {
    if (calm.matches) { onEnd?.(); return { stop() {} }; }
    const ctx = canvas.getContext('2d');
    let dpr = 1, W = 0, H = 0, raf = 0, last = 0, t0 = 0, nextAt = 0, stopped = false;
    const rockets = [];
    const sparks = [];

    function resize() {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      W = canvas.clientWidth;
      H = canvas.clientHeight;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
    }

    function launch() {
      const r = origin.getBoundingClientRect();
      const a = Math.random() * Math.PI * 2;
      const speed = 420 + Math.random() * 320;
      rockets.push({
        x: r.left + r.width / 2 + (Math.random() - 0.5) * r.width * 0.4,
        y: r.top + r.height / 2 + (Math.random() - 0.5) * r.height * 0.4,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed - 80, // a little more up than down
        life: 0,
        max: 0.4 + Math.random() * 0.35,
        color: COLORS[(Math.random() * COLORS.length) | 0],
      });
    }

    function burst(x, y, color) {
      const n = 42 + ((Math.random() * 24) | 0);
      const power = 140 + Math.random() * 120;
      const second = Math.random() < 0.4 ? COLORS[(Math.random() * COLORS.length) | 0] : color;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + Math.random() * 0.2;
        const s = power * (0.55 + Math.random() * 0.45);
        sparks.push({
          x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s,
          life: 0, max: 0.9 + Math.random() * 0.7,
          color: i % 3 ? color : second,
          twinkle: Math.random() < 0.3,
        });
      }
    }

    function frame(now) {
      if (stopped) return;
      if (!t0) { t0 = now; nextAt = now; }
      const dt = Math.min(0.05, (now - (last || now)) / 1000);
      last = now;
      const launching = now - t0 < duration;
      if (launching) {
        while (nextAt <= now) {
          launch();
          if (now - t0 < 50) for (let i = 0; i < 4; i++) launch(); // an opening volley
          nextAt += EVERY * (0.6 + Math.random() * 0.8);
        }
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.lineCap = 'round';

      for (let i = rockets.length - 1; i >= 0; i--) {
        const r = rockets[i];
        r.life += dt;
        const drag = Math.pow(0.18, dt); // slows as it rises
        r.vx *= drag; r.vy = r.vy * drag + GRAVITY * dt;
        const px = r.x, py = r.y;
        r.x += r.vx * dt; r.y += r.vy * dt;
        ctx.strokeStyle = r.color;
        ctx.globalAlpha = 0.9;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(px - r.vx * 0.04, py - r.vy * 0.04);
        ctx.lineTo(r.x, r.y);
        ctx.stroke();
        if (r.life >= r.max) { burst(r.x, r.y, r.color); rockets.splice(i, 1); }
      }

      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        s.life += dt;
        if (s.life >= s.max) { sparks.splice(i, 1); continue; }
        const drag = Math.pow(0.35, dt);
        s.vx *= drag; s.vy = s.vy * drag + GRAVITY * dt;
        s.x += s.vx * dt; s.y += s.vy * dt;
        const k = 1 - s.life / s.max;
        ctx.globalAlpha = s.twinkle ? k * (0.4 + 0.6 * Math.abs(Math.sin(now / 40 + i))) : k;
        ctx.strokeStyle = s.color;
        ctx.lineWidth = 1.2 + k * 1.6;
        ctx.beginPath();
        ctx.moveTo(s.x - s.vx * 0.05, s.y - s.vy * 0.05);
        ctx.lineTo(s.x, s.y);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      if (launching || rockets.length || sparks.length) raf = requestAnimationFrame(frame);
      else { end(); onEnd?.(); }
    }

    function end() {
      stopped = true;
      cancelAnimationFrame(raf);
      removeEventListener('resize', resize);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }

    resize();
    addEventListener('resize', resize);
    raf = requestAnimationFrame(frame);
    return { stop: end };
  }

  return { start };
})();
