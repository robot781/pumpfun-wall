// Draws cork, cards, strings and the legend on a canvas. The screen and the saved picture use the same code.
(function () {
'use strict';
const L = window.Layout;
const HAND = '"Segoe Print", "Bradley Hand", "Comic Sans MS", cursive', PRESS = 'Georgia, "Times New Roman", serif', TYPE = '"Courier New", monospace';
const INK = '#241d15';
const LEVELS = {
  PROVEN: { color: '#c0131c', width: 6, dash: [], text: 'proven', help: 'public statement or on-chain' },
  REPORTED: { color: '#ffd21a', width: 3.6, dash: [], text: 'reported', help: 'a named source says so' },
  ALLEGED: { color: '#123f82', width: 3.6, dash: [17, 11], text: 'alleged', help: 'a claim, not proven' },
  THEORY: { color: '#fff6da', width: 4.6, dash: [0.1, 11], text: 'theory', help: 'open question, no proof' },
};
// Not a level: strings of kind "inquiry" keep their level and only lose its colour.
const GREY = { color: '#55585c', width: 3.6, dash: [], text: 'grey', help: 'someone looked into this, says nothing about guilt' };
const styleOf = l => l.kind === 'inquiry' ? 'GREY' : l.level, STYLES = { ...LEVELS, GREY };

function wrap(ctx, text, width, max) {
  const lines = [];
  let line = '';
  const words = text.replace(/\s+/g, ' ').trim().split(' ');
  while (words.length) {
    let w = words.shift();
    if (ctx.measureText(line ? line + ' ' + w : w).width <= width) { line = line ? line + ' ' + w : w; continue; }
    if (line) { lines.push(line); line = ''; words.unshift(w); }
    else { // one word wider than the card
      let k = [...w];
      while (k.length > 1 && ctx.measureText(k.join('')).width > width) k.pop();
      lines.push(k.join('')); words.unshift(w.slice(k.join('').length));
      if (!words[0]) words.shift();
    }
    if (lines.length > max) break;
  }
  if (line) lines.push(line);
  if (lines.length <= max) return lines;
  let last = lines[max - 1];
  while (last && ctx.measureText(last + '…').width > width) last = last.slice(0, -1);
  return [...lines.slice(0, max - 1), last.replace(/[\s,.;:]+$/, '') + '…'];
}
// Largest font that keeps the text whole, down to a readable minimum.
function fitText(ctx, text, font, width, max, big, small, height = 1 / 0) {
  for (let s = big; ; s -= 1) {
    ctx.font = font(s);
    const lines = wrap(ctx, text, width, max);
    const broken = lines.at(-1).endsWith('…') || (text.split(/\s+/).some(w => ctx.measureText(w).width > width));
    const lh = Math.round(s * 1.2);
    if (s <= small || (!broken && lines.length * lh <= height)) return { lines, font: font(s), lh };
  }
}

// Text is measured once per card and kept.
function prepare(ctx, n) {
  const k = L.look(n), [w] = L.size(n), one = n.face || L.firstSentence(n.summary); // face: own short text for the card when the summary is too long
  const bold = f => s => `bold ${s}px ${f}`, plain = f => s => `${s}px ${f}`;
  const t = { k, one };
  // Seen from far away a card shows only its name, as large as it fits.
  const far = { person: [HAND, w - 12, 1, 38, 14, 60], company: [TYPE, w - 92, 3, 34, 18, 94], outlet: [PRESS, w - 92, 3, 34, 18, 88], coin: [HAND, w - 18, 2, 38, 18, 98],
    wallet: [TYPE, w - 46, 2, 38, 18, 62], lawsuit: [PRESS, w - 56, 7, 38, 17, 170], theory: [HAND, w - 20, 6, 34, 15, 150], program: [TYPE, w - 22, 4, 36, 17, 92], event: [PRESS, w - 24, 6, 36, 17, 122] }[k];
  t.far = fitText(ctx, n.name, bold(far[0]), ...far.slice(1));
  // room = height for both texts, a long name takes lines from the text below it
  const room = { person: 76, company: 100, outlet: 92, coin: 106, wallet: 72, lawsuit: 170, theory: 150, program: 88, event: 116 }[k];
  const set = (name, body) => {
    t.name = fitText(ctx, n.name, ...name);
    body[2] = Math.min(body[2], Math.floor((room - t.name.lines.length * t.name.lh) / 18));
    t.body = one && body[2] > 0 ? fitText(ctx, one, ...body) : null;
  };
  if (k === 'person') set([bold(HAND), w - 22, 1, 22, 15], [plain(PRESS), w - 24, 2, 15, 14]);
  else if (k === 'company' || k === 'outlet') set([bold(k === 'outlet' ? PRESS : TYPE), w - 98, 2, 22, 15], [plain(PRESS), w - 98, 3, 15, 14]);
  else if (k === 'coin') set([bold(HAND), w - 30, 1, 21, 15], [plain(PRESS), w - 34, 3, 15, 14]);
  else if (k === 'wallet') set([bold(TYPE), w - 54, 1, 22, 15], [plain(PRESS), w - 54, 2, 15, 14]);
  else if (k === 'lawsuit') set([bold(PRESS), w - 62, 3, 21, 16], [plain(PRESS), w - 62, 4, 15, 14]);
  else if (k === 'theory') set([bold(HAND), w - 28, 4, 20, 14], [plain(HAND), w - 28, 2, 14, 13]);
  else if (k === 'program') set([bold(TYPE), w - 30, 2, 20, 15], [plain(PRESS), w - 30, 2, 15, 14]);
  else set([bold(PRESS), w - 30, 4, 21, 16], [plain(PRESS), w - 30, 3, 15, 14]);
  return t;
}

const poly = (ctx, pts) => { ctx.beginPath(); pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath(); };
function outline(n, k, w, h) {
  if (k === 'event') { // torn out of a newspaper
    const pts = [], r = i => L.hash(n.id + ':' + i) % 100 / 100;
    for (let i = 0; i <= 16; i++) pts.push([w * i / 16, r(i) * 5]);
    for (let i = 1; i <= 10; i++) pts.push([w - r(i + 20) * 5, h * i / 10]);
    for (let i = 15; i >= 0; i--) pts.push([w * i / 16, h - r(i + 40) * 7]);
    for (let i = 9; i >= 1; i--) pts.push([r(i + 60) * 4, h * i / 10]);
    return pts;
  }
  if (k === 'wallet') return [[24, 0], [w, 0], [w, h], [24, h], [0, h - 28], [0, 28]];
  if (k === 'coin') return [[30, 0], [w - 30, 0], [w, 30], [w, h], [0, h], [0, 30]];
  if (k === 'program') return [[0, 0], [w * .42, 0], [w * .47, 14], [w, 14], [w, h], [0, h]];
  if (k === 'lawsuit') return [[0, 0], [w, 0], [w, h - 24], [w - 24, h], [0, h]];
  if (k === 'theory') return [[0, 0], [w, 0], [w - 3, h - 2], [w * .5, h - 5], [4, h]];
  return [[0, 0], [w, 0], [w, h], [0, h]];
}
const PAPER = { person: '#fbfaf5', company: '#f6eed8', coin: '#cfa26a', wallet: '#e3c48f', lawsuit: '#fdfdfa', event: '#e6e1d3', program: '#e6cf92', outlet: '#f3f1ea', theory: '#f8e36b' };

function picture(ctx, n, img, x, y, w, h, round) {
  ctx.save();
  ctx.beginPath();
  if (round) ctx.arc(x + w / 2, y + h / 2, w / 2, 0, 7); else ctx.rect(x, y, w, h);
  ctx.fillStyle = '#6f6554'; ctx.fill();
  if (img) {
    ctx.clip();
    const s = Math.max(w / img.naturalWidth, h / img.naturalHeight), iw = img.naturalWidth * s, ih = img.naturalHeight * s;
    ctx.drawImage(img, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
  } else {
    ctx.fillStyle = '#f3ecd9'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `bold ${Math.round(w * .38)}px ${PRESS}`;
    ctx.fillText(L.initials(n.name), x + w / 2, y + h / 2 + 2);
  }
  ctx.restore();
}
function put(ctx, t, x, y, align = 'left', color = INK) {
  if (!t) return y;
  ctx.font = t.font; ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'alphabetic';
  for (const l of t.lines) { y += t.lh; ctx.fillText(l, x, y); }
  return y;
}
function small(ctx, s, x, y, font, color = '#5d5140', align = 'left') {
  ctx.font = font; ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'alphabetic'; ctx.fillText(s, x, y);
}
const rule = (ctx, x1, y1, x2, y2, color, w = 1) => { ctx.strokeStyle = color; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); };
function stamp(ctx, level, x, y) {
  if (level === 'PROVEN' || level === 'THEORY') return;
  const c = level === 'ALLEGED' ? '#123f82' : '#7d5600';
  ctx.save(); ctx.translate(x, y); ctx.rotate(-0.05);
  ctx.font = `bold 12px ${TYPE}`; ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic';
  const w = ctx.measureText(level).width;
  ctx.strokeStyle = c; ctx.lineWidth = 1.6; ctx.strokeRect(-w - 5, -12, w + 10, 17);
  ctx.fillStyle = c; ctx.fillText(level, 0, 0);
  ctx.restore();
}

function card(ctx, n, full, p, img, dim, chosen, far) {
  const t = far ? { k: full.k, name: full.far, body: null } : full;
  const mid = room => far ? Math.max(0, (room - t.name.lines.length * t.name.lh) / 2 - 2) : 0; // a lone name sits in the middle
  const [w, h] = L.size(n), k = t.k, shape = outline(n, k, w, h);
  ctx.save();
  ctx.translate(p.x + w / 2, p.y + L.PIN); ctx.rotate(L.tilt(n)); ctx.translate(-w / 2, -L.PIN);
  ctx.save(); ctx.translate(5, 7); poly(ctx, shape); ctx.fillStyle = 'rgba(40,24,8,.36)'; ctx.fill(); ctx.restore();
  poly(ctx, shape); ctx.fillStyle = PAPER[k]; ctx.fill();
  ctx.strokeStyle = 'rgba(60,40,15,.45)'; ctx.lineWidth = 1; ctx.stroke();

  if (k === 'person') {
    picture(ctx, n, img, 13, 22, w - 26, 166);
    put(ctx, t.body, w / 2, put(ctx, t.name, w / 2, 192 + mid(66), 'center') + 3, 'center');
  } else if (k === 'company' || k === 'outlet') {
    if (k === 'outlet') { ctx.fillStyle = '#2f2a24'; ctx.fillRect(0, h - 21, w, 21); small(ctx, 'PRESS', w / 2, h - 6, `bold 13px ${TYPE}`, '#f3f1ea', 'center'); }
    else rule(ctx, 0, h - 13, w, h - 13, '#b3121a', 2);
    picture(ctx, n, img, 13, 27, 62, 62);
    put(ctx, t.body, 86, put(ctx, t.name, 86, 15 + mid(88)) + 1);
  } else if (k === 'coin') {
    picture(ctx, n, img, w / 2 - 47, 26, 94, 94, true);
    ctx.strokeStyle = '#6b4a22'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(w / 2, 73, 47, 0, 7); ctx.stroke();
    put(ctx, t.body, w / 2, put(ctx, t.name, w / 2, 121, 'center') + 1, 'center');
  } else if (k === 'wallet') {
    ctx.fillStyle = '#7a5a30'; ctx.beginPath(); ctx.arc(17, h / 2, 6, 0, 7); ctx.fill();
    small(ctx, 'WALLET', 38, 31, `bold 12px ${TYPE}`);
    put(ctx, t.body, 38, put(ctx, t.name, 38, 32 + mid(62)) + 3);
  } else if (k === 'lawsuit') {
    rule(ctx, 32, 0, 32, h, '#c4565c'); rule(ctx, 36, 0, 36, h, '#c4565c');
    for (let i = 0; i < 9; i++) small(ctx, String(i + 1), 24, 46 + i * 23, `11px ${PRESS}`, '#8d8474', 'right');
    small(ctx, 'COURT CASE', 48, 40, `bold 13px ${TYPE}`);
    rule(ctx, 48, 48, w - 14, 48, INK);
    put(ctx, t.body, 48, put(ctx, t.name, 48, 50) + 8);
    poly(ctx, [[w - 24, h], [w - 24, h - 24], [w, h - 24]]); ctx.fillStyle = '#d9d6cb'; ctx.fill();
  } else if (k === 'program') {
    small(ctx, 'PROGRAM', 14, 33, `bold 12px ${TYPE}`);
    put(ctx, t.body, 15, put(ctx, t.name, 15, 38) + 3);
  } else if (k === 'theory') {
    put(ctx, t.body, 14, put(ctx, t.name, 14, 24) + 6);
  } else {
    small(ctx, n.date || 'NEWS', 15, 34, `italic 13px ${PRESS}`);
    rule(ctx, 15, 40, w - 15, 40, INK, 2); rule(ctx, 15, 43, w - 15, 43, INK, .7);
    put(ctx, t.body, 15, put(ctx, t.name, 15, 45) + 5);
  }
  if (k === 'event' || k === 'lawsuit' || k === 'program' || k === 'wallet') stamp(ctx, n.level, w - (k === 'lawsuit' ? 34 : 16), h - 12);
  if (n.draft) { // not approved yet: nobody should take it for a finished card
    ctx.save(); ctx.translate(w / 2, h - 34); ctx.rotate(-0.05); ctx.font = `bold 15px ${TYPE}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f6e27a'; ctx.fillRect(-46, -11, 92, 22); ctx.strokeStyle = INK; ctx.lineWidth = 1.6; ctx.strokeRect(-46, -11, 92, 22); ctx.fillStyle = INK; ctx.fillText('PREVIEW', 0, 1); ctx.restore();
  }
  if (dim) { poly(ctx, shape); ctx.fillStyle = 'rgba(178,132,82,.8)'; ctx.fill(); }
  if (chosen) { poly(ctx, shape); ctx.strokeStyle = '#c0131c'; ctx.lineWidth = 4; ctx.stroke(); }
  // pin
  ctx.fillStyle = 'rgba(40,24,8,.4)'; ctx.beginPath(); ctx.arc(w / 2 + 3, L.PIN + 4, 7, 0, 7); ctx.fill();
  ctx.fillStyle = dim ? '#8d6a45' : ['#c0131c', '#1f6b3a', '#1d4f91', '#e0b020'][L.hash(n.id) % 4]; ctx.beginPath(); ctx.arc(w / 2, L.PIN, 7.5, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.65)'; ctx.beginPath(); ctx.arc(w / 2 - 2.5, L.PIN - 2.5, 2, 0, 7); ctx.fill();
  ctx.restore();
}

// A story area: a lighter patch of cork with a big heading that stays readable from far away.
function area(ctx, title, r, zoom) {
  ctx.fillStyle = 'rgba(255,240,208,.3)'; ctx.fillRect(r[0], r[1], r[2] - r[0], r[3] - r[1]);
  ctx.strokeStyle = 'rgba(60,36,14,.5)'; ctx.lineWidth = 5; ctx.strokeRect(r[0], r[1], r[2] - r[0], r[3] - r[1]);
  const s = Math.max(64, Math.min(170, 24 / zoom));
  ctx.font = `bold ${s}px ${PRESS}`; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = INK; ctx.fillText(title, r[0] + 40, r[1] + 165);
}
function string(ctx, c, style, zoom, dim, soft) { // style: what styleOf() says
  const s = STYLES[style], grow = Math.max(1, 0.42 / zoom); // stays visible when zoomed far out
  ctx.save();
  ctx.lineCap = style === 'THEORY' ? 'round' : 'butt';
  ctx.setLineDash(s.dash.map(d => d * grow));
  ctx.lineWidth = s.width * grow;
  const path = d => { ctx.beginPath(); ctx.moveTo(c[0] + d, c[1] + d); ctx.quadraticCurveTo(c[2] + d, c[3] + d * 2, c[4] + d, c[5] + d); };
  if (dim) ctx.globalAlpha = 0.13;
  else if (soft) ctx.globalAlpha = { REPORTED: 0.75, GREY: 0.8 }[style] || 0.4; // runs to another story: full strength once one of its cards is clicked (pale yellow and grey get lost on cork)
  else { path(3); ctx.strokeStyle = 'rgba(40,24,8,.34)'; ctx.stroke(); }
  path(0); ctx.strokeStyle = s.color; ctx.stroke();
  ctx.restore();
}

const TAG_FONT = `15px ${PRESS}`;
function tagSize(ctx, label, k) {
  ctx.font = TAG_FONT;
  const s = [...label].length > 30 ? [...label].slice(0, 29).join('').trim() + '…' : label;
  return { s, k, w: (ctx.measureText(s).width + 14) * k, h: 23 * k };
}
function tag(ctx, { s, k }, cx, cy, style) {
  const t = { s, w: 0, h: 23 }, x = 0, y = 0;
  ctx.save(); ctx.translate(cx, cy); ctx.scale(k, k); ctx.font = TAG_FONT; t.w = ctx.measureText(s).width + 14;
  ctx.fillStyle = 'rgba(40,24,8,.3)'; ctx.fillRect(x - t.w / 2 + 2, y - t.h / 2 + 3, t.w, t.h);
  ctx.fillStyle = '#fffbea'; ctx.fillRect(x - t.w / 2, y - t.h / 2, t.w, t.h);
  ctx.fillStyle = style === 'THEORY' ? '#a8977a' : STYLES[style].color; ctx.fillRect(x - t.w / 2, y - t.h / 2, 3, t.h);
  ctx.font = TAG_FONT; ctx.fillStyle = INK; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(t.s, x + 1, y + 1);
  ctx.restore();
}

// Cork: flat colour with thousands of flecks, one tile, always the same.
let tile;
function cork() {
  if (tile) return tile;
  tile = document.createElement('canvas'); tile.width = tile.height = 640;
  const c = tile.getContext('2d');
  c.fillStyle = '#b98a56'; c.fillRect(0, 0, 640, 640);
  let s = 11; const r = () => (s = Math.imul(s, 48271) % 2147483647, (s < 0 ? s + 2147483647 : s) / 2147483647);
  const colors = ['#a87a48', '#c89b66', '#9c6f3f', '#cfa570', '#ad7f4c', '#8a6036'];
  for (let i = 0; i < 5200; i++) {
    const x = r() * 640, y = r() * 640, a = 1 + r() * r() * 7, b = a * (.4 + r() * .6), q = r() * 3;
    c.fillStyle = colors[Math.floor(r() * (i % 9 ? 5 : 6))];
    for (const ox of [-640, 0, 640]) for (const oy of [-640, 0, 640]) {
      if (x + ox < -9 || x + ox > 649 || y + oy < -9 || y + oy > 649) continue;
      c.beginPath(); c.ellipse(x + ox, y + oy, a, b, q, 0, 7); c.fill();
    }
  }
  return tile;
}
function background(ctx, f) {
  const e = 34;
  ctx.fillStyle = '#6a4526'; ctx.fillRect(f[0] - e, f[1] - e, f[2] - f[0] + 2 * e, f[3] - f[1] + 2 * e);
  ctx.strokeStyle = '#462c16'; ctx.lineWidth = 3; ctx.strokeRect(f[0] - e, f[1] - e, f[2] - f[0] + 2 * e, f[3] - f[1] + 2 * e);
  for (const [x, y, a, b] of [[f[0], f[1], -e, -e], [f[2], f[1], e, -e], [f[0], f[3], -e, e], [f[2], f[3], e, e]]) rule(ctx, x, y, x + a, y + b, '#462c16', 2.5);
  ctx.fillStyle = ctx.createPattern(cork(), 'repeat'); ctx.fillRect(f[0], f[1], f[2] - f[0], f[3] - f[1]);
  ctx.strokeStyle = 'rgba(40,24,8,.55)'; ctx.lineWidth = 5; ctx.strokeRect(f[0] + 2, f[1] + 2, f[2] - f[0] - 4, f[3] - f[1] - 4);
}

const LEGEND = { w: 366, h: 168, x: 14 };
// Screen units, bottom left.
function legend(ctx, viewH) {
  const { w, h, x } = LEGEND, y = viewH - h - LEGEND.x;
  ctx.fillStyle = 'rgba(40,24,8,.4)'; ctx.fillRect(x + 3, y + 4, w, h);
  ctx.fillStyle = '#f7f0dc'; ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = '#35271a'; ctx.lineWidth = 1; ctx.strokeRect(x + .5, y + .5, w - 1, h - 1);
  Object.keys(STYLES).forEach((k, i) => {
    const s = STYLES[k], ly = y + 22 + i * 28;
    ctx.fillStyle = '#b98a56'; ctx.fillRect(x + 10, ly - 11, 62, 22);
    ctx.save(); ctx.lineCap = k === 'THEORY' ? 'round' : 'butt'; ctx.setLineDash(s.dash.map(d => d * .75)); ctx.lineWidth = s.width * .85; ctx.strokeStyle = s.color;
    ctx.beginPath(); ctx.moveTo(x + 15, ly); ctx.lineTo(x + 67, ly); ctx.stroke(); ctx.restore();
    small(ctx, s.text, x + 82, ly + 5, `bold 15px ${PRESS}`, INK);
    const [one, two] = s.help.split(/(?<=,) (?=says)/); // the grey line needs two rows
    small(ctx, one, x + 164, ly + 5, `13px ${PRESS}`, INK); if (two) small(ctx, two, x + 164, ly + 21, `13px ${PRESS}`, INK);
  });
}

window.Draw = { LEVELS, GREY, LEGEND, styleOf, prepare, card, area, string, tag, tagSize, background, legend };
})();
