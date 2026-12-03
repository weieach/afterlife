/*
 * "Print & burn at home": the paper models as one PDF, made in the browser.
 *
 * An item with its own PDF in products.js `models` downloads that file. Every other item gets
 * an A4 sheet with a box to cut out and fold: the cutout on its front and back, the item's
 * category colour all round, glue tabs, cut lines solid and fold lines dashed. Each sheet is
 * drawn on a canvas (so the Chinese text uses the page's own fonts) and put in the PDF as an image.
 *
 * STORE_MODEL.download(goods, text) → a promise, settled once the download has started.
 */
window.STORE_MODEL = (() => {
  'use strict';

  // jsPDF, loaded the first time someone checks out
  const JSPDF = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';
  let jsPdfLoading = null;
  function loadJsPdf() {
    if (window.jspdf) return Promise.resolve(window.jspdf);
    jsPdfLoading ||= new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = JSPDF;
      s.onload = () => (window.jspdf ? resolve(window.jspdf) : reject(new Error('jsPDF missing')));
      s.onerror = () => { jsPdfLoading = null; reject(new Error('jsPDF failed to load')); };
      document.head.append(s);
    });
    return jsPdfLoading;
  }

  const FONT_EN = '"Nanum Myeongjo", "Songti SC", "Noto Serif SC", serif';
  const FONT_ZH = '"Songti SC", "Noto Serif SC", serif';
  const DPI = 150;
  const MM = DPI / 25.4; // px per mm
  const PAGE_W = 210, PAGE_H = 297; // A4, mm
  const SIDE = 52; // the box's edge, mm
  const TAB = 8; // glue tab depth, mm
  const MAX_COPIES = 10; // sheets per item at most

  function loadImage(src) {
    return new Promise((resolve) => {
      if (!src) return resolve(null);
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null); // a missing cutout still gets its box
      img.src = src;
    });
  }

  async function fontsReady(goods) {
    const sample = goods.map((g) => g.zh).join('') + '冥界供销无限公司剪折粘';
    try {
      await Promise.all([
        document.fonts.load(`400 20px ${FONT_EN}`),
        document.fonts.load(`700 20px ${FONT_ZH}`, sample),
        document.fonts.load(`400 20px ${FONT_ZH}`, sample),
      ]);
    } catch (_) { /* fall back to whatever serif there is */ }
  }

  // text wrapped to a width (mm: the context is scaled to mm). Latin words stay whole; each
  // Chinese character (or punctuation mark) can end a line.
  function wrap(ctx, text, width) {
    const units = text.match(/[A-Za-z0-9&'’.()-]+|\s+|./gu) || [];
    const lines = [];
    let line = '';
    for (const u of units) {
      const next = line + u;
      if (line && ctx.measureText(next).width > width) { lines.push(line.trim()); line = u.trimStart(); }
      else line = next;
    }
    if (line.trim()) lines.push(line.trim());
    return lines;
  }

  // the box net: a column of four faces with one either side of the second
  //   [top]
  //   [left][front][right]
  //   [bottom]
  //   [back]
  const FACES = {
    top: [1, 0], left: [0, 1], front: [1, 1], right: [2, 1], bottom: [1, 2], back: [1, 3],
  };
  // edges with a glue tab (the other half of each is a plain cut edge)
  const TABS = { top: ['top'], left: ['top', 'bottom'], right: ['top', 'bottom'], back: ['left', 'right'] };

  function drawSheet(g, img, text) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(PAGE_W * MM);
    canvas.height = Math.round(PAGE_H * MM);
    const ctx = canvas.getContext('2d');
    ctx.scale(MM, MM); // draw in mm from here on
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);
    ctx.textBaseline = 'alphabetic';
    const font = (size, family, weight = 400) => `${weight} ${size}px ${family}`; // size in mm

    // header: the brand, then the item's names
    ctx.fillStyle = '#000';
    ctx.font = font(3.4, FONT_EN);
    const strip = (b) => b.replace(/^∞\s*/, '');
    ctx.fillText(`∞ ${strip(text.brand[1])}  ${strip(text.brand[0])}`, 15, 15);
    ctx.font = font(7.5, FONT_ZH, 700);
    ctx.fillText(g.zh || g.en, 15, 25);
    ctx.font = font(4.6, FONT_EN);
    ctx.fillStyle = '#333';
    ctx.fillText(g.en, 15, 31.5);

    const x0 = (PAGE_W - 3 * SIDE) / 2;
    const y0 = 45;
    const faceRect = (name) => {
      const [c, r] = FACES[name];
      return [x0 + c * SIDE, y0 + r * SIDE];
    };

    // tabs: light grey trapezoids
    const tabPath = (x, y, side) => {
      const s = SIDE, d = TAB, i = 6; // i: inset at the ends
      const p = {
        top: [[x, y], [x + i, y - d], [x + s - i, y - d], [x + s, y]],
        bottom: [[x, y + s], [x + i, y + s + d], [x + s - i, y + s + d], [x + s, y + s]],
        left: [[x, y], [x - d, y + i], [x - d, y + s - i], [x, y + s]],
        right: [[x + s, y], [x + s + d, y + i], [x + s + d, y + s - i], [x + s, y + s]],
      }[side];
      return p;
    };
    for (const [name, sides] of Object.entries(TABS)) {
      const [x, y] = faceRect(name);
      for (const side of sides) {
        const p = tabPath(x, y, side);
        ctx.beginPath();
        p.forEach(([px, py], k) => (k ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
        ctx.closePath();
        ctx.fillStyle = '#d9d9d9';
        ctx.fill();
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 0.3;
        ctx.setLineDash([]);
        ctx.beginPath();
        p.forEach(([px, py], k) => (k ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
        ctx.stroke();
      }
    }

    // faces in the category colour
    for (const name of Object.keys(FACES)) {
      const [x, y] = faceRect(name);
      ctx.fillStyle = g.color;
      ctx.fillRect(x, y, SIDE, SIDE);
    }

    // the cutout on the front, and on the back upside down (it's the right way up once folded)
    const drawCutout = (name, flip) => {
      if (!img) return;
      const [x, y] = faceRect(name);
      const pad = SIDE * 0.1, box = SIDE - 2 * pad;
      const k = Math.min(box / img.naturalWidth, box / img.naturalHeight);
      const w = img.naturalWidth * k, h = img.naturalHeight * k;
      ctx.save();
      ctx.translate(x + SIDE / 2, y + SIDE / 2);
      if (flip) ctx.rotate(Math.PI);
      ctx.drawImage(img, -w / 2, -h / 2, w, h);
      ctx.restore();
    };
    drawCutout('front', false);
    drawCutout('back', true);

    // the names on the sides, the brand's ∞ on the lid
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    for (const name of ['left', 'right']) {
      const [x, y] = faceRect(name);
      ctx.font = font(5, FONT_ZH, 700);
      const zhLines = g.zh ? wrap(ctx, g.zh, SIDE - 10) : [];
      ctx.font = font(3.6, FONT_EN);
      const enLines = wrap(ctx, g.en, SIDE - 10);
      const total = zhLines.length * 6.5 + enLines.length * 4.6;
      let ty = y + SIDE / 2 - total / 2 + 5;
      ctx.font = font(5, FONT_ZH, 700);
      for (const l of zhLines) { ctx.fillText(l, x + SIDE / 2, ty); ty += 6.5; }
      ctx.font = font(3.6, FONT_EN);
      for (const l of enLines) { ctx.fillText(l, x + SIDE / 2, ty); ty += 4.6; }
    }
    {
      const [x, y] = faceRect('top');
      ctx.font = font(16, FONT_EN);
      ctx.fillText('∞', x + SIDE / 2, y + SIDE / 2 + 4);
      ctx.font = font(3.6, FONT_ZH);
      ctx.fillText(text.brand[1].replace(/^∞\s*/, ''), x + SIDE / 2, y + SIDE - 8);
    }
    ctx.textAlign = 'left';

    // lines: fold (dashed) where a face meets a face or a tab, cut (solid) everywhere else
    const edge = (x1, y1, x2, y2, fold) => {
      ctx.beginPath();
      ctx.setLineDash(fold ? [1.6, 1.2] : []);
      ctx.lineWidth = fold ? 0.25 : 0.3;
      ctx.strokeStyle = '#000';
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    };
    const at = new Map(Object.entries(FACES).map(([n, [c, r]]) => [`${c},${r}`, n]));
    for (const [name, [c, r]] of Object.entries(FACES)) {
      const [x, y] = faceRect(name);
      const sides = {
        top: [[c, r - 1], [x, y, x + SIDE, y]],
        bottom: [[c, r + 1], [x, y + SIDE, x + SIDE, y + SIDE]],
        left: [[c - 1, r], [x, y, x, y + SIDE]],
        right: [[c + 1, r], [x + SIDE, y, x + SIDE, y + SIDE]],
      };
      for (const [side, [[nc, nr], line]] of Object.entries(sides)) {
        const neighbour = at.get(`${nc},${nr}`);
        if (neighbour && (side === 'bottom' || side === 'right')) edge(...line, true); // shared: drawn once
        else if (!neighbour) edge(...line, (TABS[name] || []).includes(side));
      }
    }
    ctx.setLineDash([]);

    // instructions
    ctx.fillStyle = '#000';
    let fy = y0 + 4 * SIDE + 14;
    for (const [en, zh] of [text.steps, text.safety]) {
      ctx.font = font(3.6, FONT_ZH);
      ctx.fillText(zh, 15, fy);
      ctx.font = font(3.3, FONT_EN);
      ctx.fillStyle = '#333';
      ctx.fillText(en, 15, fy + 5);
      ctx.fillStyle = '#000';
      fy += 13;
    }
    return canvas;
  }

  function saveFile(url, name) {
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
  }

  async function download(goods, text) {
    const ready = goods.filter((g) => g.model);
    const drawn = goods.filter((g) => !g.model);
    for (const g of ready) saveFile(new URL(g.model, document.baseURI).href, g.model.split('/').pop());
    if (!drawn.length) return;

    const [{ jsPDF }, images] = await Promise.all([
      loadJsPdf(),
      Promise.all(drawn.map((g) => loadImage(g.src))),
      fontsReady(drawn),
    ]);
    const pdf = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
    let first = true;
    drawn.forEach((g, i) => {
      const sheet = drawSheet(g, images[i], text).toDataURL('image/jpeg', 0.9);
      for (let n = 0; n < Math.min(g.n || 1, MAX_COPIES); n++) {
        if (!first) pdf.addPage();
        first = false;
        pdf.addImage(sheet, 'JPEG', 0, 0, PAGE_W, PAGE_H, `sheet-${g.id}`, 'FAST');
      }
    });
    pdf.setProperties({ title: `${text.brand[0]} — paper models` });
    pdf.save('underworld-paper-models.pdf');
  }

  return { download, drawSheet, loadImage };
})();
