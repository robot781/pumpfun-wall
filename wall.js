// The public wall: look, zoom, search, filter. Nothing can be moved or saved, and this file sends nothing (report.js does, when somebody presses Send).
(function () {
'use strict';
const L = window.Layout, D = window.Draw, W = window.WALL, $ = id => document.getElementById(id);
const canvas = $('board'), ctx = canvas.getContext('2d'), panel = $('panel');
const TYPE_NAMES = { person: 'people', company: 'companies', coin: 'coins', wallet: 'wallets', lawsuit: 'lawsuits', event: 'events', program: 'programs', outlet: 'outlets' };
const HELP = {
  PROVEN: 'You can check it yourself: a court file, a company register, the blockchain, or a public statement.',
  REPORTED: 'A named source, such as a newspaper or a research firm, says so. We link to it.',
  ALLEGED: 'Somebody claims it, for example in a lawsuit. It is not proven. We say who claims it.',
  THEORY: 'An open question. There is no proof.',
};
const GREY_HELP = 'Someone looked into this. That says nothing about guilt.';
const NO_ANSWER = 'We found no public answer.';

const { nodes, links, areas } = W;
const byId = new Map(nodes.map(n => [n.id, n])), order = nodes.map(n => n.id), home = new Map();
areas.forEach((a, i) => a.cards.forEach(id => home.set(id, i)));
const spots = L.place(nodes, links, W.layout), texts = new Map(nodes.map(n => [n.id, D.prepare(ctx, n)])), pics = new Map();
let shown = { nodes: [], links: [] }, shownIds = new Set(), strings = [], frame = [0, 0, 1, 1];
let view = { x: 0, y: 0, z: 1 }, queued = false, far = false, moved = false;
let card = null, tie = null; // the chosen card (id) or the chosen string (link)
const typesOn = new Set(Object.keys(TYPE_NAMES)), levelsOn = new Set(Object.keys(D.LEVELS));

const el = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; };
const isFar = () => view.z < 0.5; // whole-wall view: big names and big labels only
const mine = s => tie ? s.l === tie : s.l.from === card || s.l.to === card;
const redraw = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; paint(); }); } };
function notice(msg) {
  const n = $('notice'); n.replaceChildren(document.createTextNode(msg));
  const b = el('button', 'Close'); b.onclick = () => { n.hidden = true; }; n.append(b); n.hidden = false;
}
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function day(s) { const m = /^(\d{4})-(\d\d)(?:-(\d\d))?$/.exec(s); return m ? `${MONTHS[m[2] - 1]} ${m[3] ? +m[3] + ', ' : ''}${m[1]}` : s; }

// ---------- what is on the wall ----------
function filter() {
  shown = L.visible(nodes, links, typesOn, levelsOn); shownIds = new Set(shown.nodes.map(n => n.id));
  if ((card && !shownIds.has(card)) || (tie && !shown.links.includes(tie))) choose(null, null);
  restring(); redraw();
}
function restring() {
  far = isFar();
  const pairs = new Map(), rects = shown.nodes.map(n => ({ id: n.id, r: L.rect(n, spots.get(n.id), 3) }));
  strings = shown.links.map(l => {
    const key = l.from < l.to ? l.from + '\n' + l.to : l.to + '\n' + l.from, i = pairs.get(key) || 0;
    pairs.set(key, i + 1);
    const flip = l.from < l.to ? 1 : -1, k = i ? (i % 2 ? 1 : -1) * Math.ceil(i / 2) * flip : 0;
    return { l, c: L.curve(L.pinOf(byId.get(l.from), spots.get(l.from)), L.pinOf(byId.get(l.to), spots.get(l.to)), k), t: l.label ? D.tagSize(ctx, l.label, far ? 1.55 : 1) : null };
  });
  // Around a chosen card the other cards are faded, so labels may use their room.
  const some = card || tie, lit = new Set(strings.filter(mine).flatMap(s => [s.l.from, s.l.to]));
  const room = rects.filter(q => !some || lit.has(q.id)).map(q => q.r), taken = [], curves = strings.map(s => s.c);
  const length = s => Math.hypot(s.c[4] - s.c[0], s.c[5] - s.c[1]) - (some && mine(s) ? 1e7 : 0);
  for (const s of [...strings].sort((a, b) => length(a) - length(b))) {
    s.spot = s.t && L.labelSpot(s.c, s.t.w + 6, s.t.h + 6, room, taken, some ? [] : curves);
    if (s.spot) taken.push(s.spot.r);
  }
}
function areaRect(a) {
  const own = a.cards.filter(id => spots.has(id)).map(id => L.rect(byId.get(id), spots.get(id)));
  if (!own.length) return null;
  const m = (i, f) => f(...own.map(r => r[i])), x = m(0, Math.min) - 110; // never narrower than its heading
  return [x, m(1, Math.min) - 260, Math.max(m(2, Math.max) + 110, x + 170 + a.title.length * 98), m(3, Math.max) + 110];
}
const patches = areas.map(areaRect);
(function () {
  const all = [...nodes.map(n => L.rect(n, spots.get(n.id))), ...patches.filter(Boolean)], m = (i, f) => all.reduce((v, r) => f(v, r[i]), i < 2 ? 1 / 0 : -1 / 0);
  if (all.length) frame = [m(0, Math.min) - 80, m(1, Math.min) - 60, m(2, Math.max) + 80, m(3, Math.max) + 70];
})();
// Quiet strings: those to another story, and 'who looked into it' strings of the press.
const soft = s => !card && !tie && (home.get(s.l.from) !== home.get(s.l.to) || byId.get(s.l.from).type === 'outlet');

// ---------- drawing ----------
const STAMPED = new Set(['event', 'lawsuit', 'program', 'wallet']); // these cards already carry their stamp
function stamp(n, dim) { // people, companies, coins: the same small stamp, so no unproven card looks proven
  if (STAMPED.has(n.type) || dim || (n.level !== 'REPORTED' && n.level !== 'ALLEGED')) return;
  const p = spots.get(n.id), [w] = L.size(n), color = n.level === 'ALLEGED' ? '#123f82' : '#7d5600';
  const [x, y] = n.type === 'person' ? [w - 54, 176] : n.type === 'coin' ? [w / 2, 112] : [45, 101];
  ctx.save();
  ctx.translate(p.x + w / 2, p.y + L.PIN); ctx.rotate(L.tilt(n)); ctx.translate(x - w / 2, y - L.PIN); ctx.rotate(-0.05);
  ctx.font = 'bold 12px "Courier New", monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const t = ctx.measureText(n.level).width + 10;
  ctx.fillStyle = '#fbfaf5'; ctx.fillRect(-t / 2, -8.5, t, 17); ctx.strokeStyle = color; ctx.lineWidth = 1.6; ctx.strokeRect(-t / 2, -8.5, t, 17);
  ctx.fillStyle = color; ctx.fillText(n.level, 0, 1);
  ctx.restore();
}
const tinyTitles = () => 170 * view.z < 11.5; // a phone showing the whole wall: headings get their own size
function titles() {
  ctx.font = 'bold 13px Georgia, "Times New Roman", serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.lineJoin = 'round';
  areas.forEach((a, i) => {
    const r = patches[i]; if (!r) return;
    const room = Math.max(76, (r[2] - r[0]) * view.z - 8), lines = [''];
    for (const w of a.title.split(' ')) { const t = (lines.at(-1) + ' ' + w).trim(); if (ctx.measureText(t).width > room && lines.at(-1)) lines.push(w); else lines[lines.length - 1] = t; }
    lines.forEach((t, k) => { const x = r[0] * view.z + view.x + 4, y = r[1] * view.z + view.y + 14 + k * 14;
      ctx.strokeStyle = 'rgba(222,190,146,.9)'; ctx.lineWidth = 4; ctx.strokeText(t, x, y); ctx.fillStyle = '#241d15'; ctx.fillText(t, x, y); });
  });
}
function paint() {
  const dpr = window.devicePixelRatio || 1, w = canvas.clientWidth, h = canvas.clientHeight, W2 = Math.round(w * dpr), H2 = Math.round(h * dpr);
  if (canvas.width !== W2 || canvas.height !== H2) { canvas.width = W2; canvas.height = H2; }
  if (far !== isFar()) restring();
  const some = card || tie;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#4a3826'; ctx.fillRect(0, 0, w, h);
  ctx.imageSmoothingQuality = 'high';
  ctx.setTransform(view.z * dpr, 0, 0, view.z * dpr, view.x * dpr, view.y * dpr);
  D.background(ctx, frame);
  areas.forEach((a, i) => { if (patches[i]) D.area(ctx, tinyTitles() ? '' : a.title, patches[i], view.z); });
  const win = [-view.x / view.z, -view.y / view.z, (w - view.x) / view.z, (h - view.y) / view.z];
  const lit = new Set(some ? [...(card ? [card] : []), ...strings.filter(mine).flatMap(s => [s.l.from, s.l.to])] : []);
  const cards = order.filter(id => shownIds.has(id)).map(id => byId.get(id)).filter(n => L.overlap(L.rect(n, spots.get(n.id), 25), win));
  const draw = (n, dim) => { D.card(ctx, n, texts.get(n.id), spots.get(n.id), pics.get(n.id), dim, n.id === card, far); if (!far) stamp(n, dim); };
  if (some) {
    for (const s of strings) if (!mine(s)) D.string(ctx, s.c, D.styleOf(s.l), view.z, true);
    for (const n of cards) if (!lit.has(n.id)) draw(n, true);
  }
  for (const s of strings) if (!some || mine(s)) D.string(ctx, s.c, D.styleOf(s.l), view.z, false, soft(s));
  for (const n of cards) if (!some || lit.has(n.id)) draw(n, false);
  if (view.z > 0.27) for (const s of strings) if (s.spot && (!some || mine(s))) D.tag(ctx, s.t, s.spot.x, s.spot.y, D.styleOf(s.l));
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (tinyTitles()) titles();
}
function legendBox() { // room the open legend takes, measured from the bottom left corner
  const r = $('legend').getBoundingClientRect(), b = canvas.getBoundingClientRect();
  return r.height > 60 ? { w: r.right - b.left, h: b.bottom - r.top } : { w: 0, h: 0 };
}
function fitted() {
  const w = canvas.clientWidth, h = canvas.clientHeight, pad = w < 700 ? 40 : 90, fw = frame[2] - frame[0] + pad, fh = frame[3] - frame[1] + pad, g = legendBox();
  const into = (l, b) => { const z = Math.min(1.2, (w - l) / fw, (h - b) / fh); return { z, x: l + (w - l - (frame[0] + frame[2]) * z) / 2, y: (h - b - (frame[1] + frame[3]) * z) / 2 }; };
  // The legend must not cover a card: shift the wall aside only if it would.
  const free = v => nodes.every(n => { const r = L.rect(n, spots.get(n.id), 14); return r[0] * v.z + v.x > g.w || r[3] * v.z + v.y < h - g.h; });
  return [into(0, 0), into(g.w, 0), into(0, g.h)].filter(free).sort((a, b) => b.z - a.z)[0] || into(0, 0);
}
function fit() { moved = false; view = fitted(); redraw(); }
function center(x, y, z) { moved = true; view = { z, x: canvas.clientWidth / 2 - x * z, y: canvas.clientHeight / 2 - y * z }; redraw(); }
const middle = id => { const [w, h] = L.size(byId.get(id)), p = spots.get(id); return [p.x + w / 2, p.y + h / 2]; };
const goTo = id => center(...middle(id), Math.max(view.z, 0.8));
function goToTie(l) { // both ends in sight
  const a = L.rect(byId.get(l.from), spots.get(l.from), 40), b = L.rect(byId.get(l.to), spots.get(l.to), 40);
  const r = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
  center((r[0] + r[2]) / 2, (r[1] + r[3]) / 2, Math.min(1, canvas.clientWidth / (r[2] - r[0]), canvas.clientHeight / (r[3] - r[1])));
}
function goToArea(i) {
  const r = patches[i]; if (!r) return;
  choose(null, null);
  const g = legendBox().w, wide = canvas.clientWidth - g, h = canvas.clientHeight, z = Math.min(1.2, wide / (r[2] - r[0] + 60), h / (r[3] - r[1] + 60)); // right of the legend
  moved = true; view = { z, x: g + wide / 2 - (r[0] + r[2]) / 2 * z, y: h / 2 - (r[1] + r[3]) / 2 * z }; redraw();
}

// ---------- details ----------
function outside(url, text) { const a = el('a', text); a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer'; return a; }
function sourceList(sources) {
  const ul = el('ul', null, 'sources');
  for (const s of sources) {
    const li = el('li'), url = L.safeUrl(s.url);
    li.append(url ? outside(url, s.name) : el('span', s.name));
    li.append(el('div', [day(s.date) || 'no date', url && new URL(url).hostname.replace(/^www\./, ''), s.unread && 'we have not read this page ourselves'].filter(Boolean).join(', '), 'meta'));
    ul.append(li);
  }
  return sources.length ? ul : el('p', 'No source link recorded.', 'meta');
}
function said(x) { const p = el('p', null, 'said'); p.append(el('span', x.level, 'level ' + D.styleOf(x)), el('span', x.said)); return p; }
function answer(n) {
  const out = [n.answer ? el('blockquote', n.answer) : el('p', NO_ANSWER)];
  if (n.context) { const p = el('p'); p.append(el('strong', 'Good to know: '), n.context); out.push(p); }
  return out;
}
function jump(n) {
  const b = el('button', n.name, 'jump');
  b.onclick = () => { if (!shownIds.has(n.id)) return notice(n.name + ' is hidden by the filter.'); choose(n.id, null); goTo(n.id); };
  return b;
}
function foot() { const p = el('p', `Last updated: ${day(W.updated)}. Something wrong or missing? Tell `, 'foot'); p.append(outside('https://x.com/JRabik', '@JRabik'), ' on X.'); return p; }
function cardDetails(n) {
  const wrong = el('button', 'Report a mistake', 'report'); wrong.onclick = () => window.openReport(n.id);
  const out = [el('h2', n.name), el('p', [n.handle, n.type, day(n.date)].filter(Boolean).join(' · '), 'meta'), said(n), wrong];
  if (n.summary) out.push(el('p', n.summary, 'summary'));
  for (const p of n.parts || []) { const box = el('section', null, 'part ' + p.kind); box.append(el('h3', p.title), ...p.text.split('\n').map(t => el('p', t))); out.push(box); }
  out.push(el('h3', n.type === 'person' ? 'Their answer' : 'Answer'), ...answer(n), el('h3', 'Sources'), sourceList(n.sources));
  const own = links.filter(l => l.from === n.id || l.to === n.id), ul = el('ul');
  for (const l of own) {
    const li = el('li', null, 'tie'), other = jump(byId.get(l.from === n.id ? l.to : l.from)), what = ' → ' + (l.label || 'connected to') + ' → ', b = el('button', 'Who says so?', 'open');
    li.append(el('span', l.level, 'level ' + D.styleOf(l)), ' ');
    if (l.from === n.id) li.append(el('span', n.name + what), other); else li.append(other, el('span', what + n.name));
    const extra = [day(l.date), l.note].filter(Boolean).join('. ');
    if (extra) li.append(el('div', extra, 'meta'));
    if (l.kind === 'inquiry') li.append(el('div', GREY_HELP, 'meta'));
    b.onclick = () => { if (!shown.links.includes(l)) return notice('This string is hidden by the filter.'); choose(null, l); goToTie(l); };
    li.append(b); ul.append(li);
  }
  return [...out, el('h3', `Strings (${own.length})`), own.length ? ul : el('p', 'No strings.', 'meta')];
}
function tieDetails(l) {
  const a = byId.get(l.from), b = byId.get(l.to), h = el('h2');
  h.append(jump(a), el('span', '→ ' + (l.label || 'connected to') + ' →', 'label'), jump(b));
  const out = [h, el('p', ['string', day(l.date)].filter(Boolean).join(' · '), 'meta'), said(l)];
  if (l.kind === 'inquiry') out.push(el('p', GREY_HELP));
  if (l.note) out.push(el('p', l.note, 'summary'));
  out.push(el('h3', 'Sources'), sourceList(l.sources));
  for (const n of [a, b]) out.push(el('h3', 'Answer: ' + n.name), ...answer(n));
  return out;
}
function choose(id, link, point) { // point: where on the wall it was clicked, that spot stays in sight
  const was = panel.hidden;
  card = id; tie = link; panel.hidden = !id && !link;
  if (!panel.hidden) {
    const x = el('button', 'Close', 'close'); x.onclick = () => choose(null, null);
    panel.replaceChildren(x, ...(id ? cardDetails(byId.get(id)) : tieDetails(link)), foot()); panel.scrollTop = 0;
    if (point) {
      const [px, py] = id ? middle(id) : point, w = canvas.clientWidth, h = canvas.clientHeight, sx = px * view.z + view.x, sy = py * view.z + view.y;
      const mx = Math.min(130, w / 3), my = Math.min(150, h / 2.2);
      const dx = Math.min(w - mx, Math.max(mx, sx)) - sx, dy = Math.min(h - my, Math.max(my, sy)) - sy;
      if (was && (dx || dy)) { moved = true; view = { ...view, x: view.x + dx, y: view.y + dy }; }
    }
  }
  restring(); redraw();
}

// ---------- mouse and fingers ----------
const at = e => { const b = canvas.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
const onWall = ([x, y]) => [(x - view.x) / view.z, (y - view.y) / view.z];
function cardAt(m) {
  const [x, y] = onWall(m);
  for (let i = order.length - 1; i >= 0; i--) {
    if (!shownIds.has(order[i])) continue;
    const n = byId.get(order[i]), p = spots.get(n.id), [w, h] = L.size(n), a = -L.tilt(n), [px, py] = L.pinOf(n, p);
    const rx = (x - px) * Math.cos(a) - (y - py) * Math.sin(a) + w / 2, ry = (x - px) * Math.sin(a) + (y - py) * Math.cos(a) + L.PIN;
    if (rx >= 0 && rx <= w && ry >= 0 && ry <= h) return n.id;
  }
  return null;
}
function tieAt(m, reach) {
  const [x, y] = onWall(m), some = card || tie, open = strings.filter(s => !some || mine(s));
  if (view.z > 0.27) for (const s of open) if (s.spot && x >= s.spot.r[0] && x <= s.spot.r[2] && y >= s.spot.r[1] && y <= s.spot.r[3]) return s.l;
  let best = null, near = reach / view.z;
  for (const s of open) {
    let a = L.pointAt(s.c, 0);
    for (let i = 1; i <= 24; i++) {
      const b = L.pointAt(s.c, i / 24), dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
      const d = Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy);
      if (d < near) { near = d; best = s.l; }
      a = b;
    }
  }
  return best;
}
function zoomAt([x, y], z) {
  z = Math.min(4, Math.max(Math.min(0.03, fitted().z * 0.8), z));
  const k = z / view.z; moved = true;
  view = { z, x: x - (x - view.x) * k, y: y - (y - view.y) * k };
}
function tap(m, touch) {
  if (touch && view.z < 0.13) { // cards are smaller than a finger: go to the story first
    const [x, y] = onWall(m), i = patches.findIndex(r => r && x >= r[0] && x <= r[2] && y >= r[1] && y <= r[3]);
    if (i >= 0) return goToArea(i);
  }
  const id = cardAt(m), l = id ? null : tieAt(m, touch ? 14 : 7);
  if ((id && id === card) || (l && l === tie)) return choose(null, null);
  choose(id, l, onWall(m));
}
const fingers = new Map();
let start = null, still = false;
function grip() { // remembers where the fingers are, so a second finger can come and go
  const f = [...fingers.values()];
  start = !f.length ? null : f.length === 1 ? { m: f[0], view } : { m: [(f[0][0] + f[1][0]) / 2, (f[0][1] + f[1][1]) / 2], d: Math.hypot(f[0][0] - f[1][0], f[0][1] - f[1][1]) || 1, view };
}
canvas.addEventListener('pointerdown', e => {
  if (e.button > 1 || fingers.size > 1) return;
  still = !fingers.size && e.button === 0; fingers.set(e.pointerId, at(e)); grip();
  try { canvas.setPointerCapture(e.pointerId); } catch { /* the finger is already gone */ }
  $('hits').hidden = true;
});
canvas.addEventListener('pointermove', e => {
  const m = at(e);
  if (!fingers.has(e.pointerId)) { if (!fingers.size) canvas.classList.toggle('on-card', !!cardAt(m) || !!tieAt(m, 7)); return; }
  if (still && Math.hypot(m[0] - start.m[0], m[1] - start.m[1]) < (e.pointerType === 'touch' ? 10 : 5)) return;
  still = false; moved = true; fingers.set(e.pointerId, m); canvas.classList.add('dragging');
  const f = [...fingers.values()], s = start;
  if (f.length === 1) view = { z: s.view.z, x: s.view.x + m[0] - s.m[0], y: s.view.y + m[1] - s.m[1] };
  else {
    view = s.view; zoomAt(s.m, s.view.z * Math.hypot(f[0][0] - f[1][0], f[0][1] - f[1][1]) / s.d);
    view = { ...view, x: view.x + (f[0][0] + f[1][0]) / 2 - s.m[0], y: view.y + (f[0][1] + f[1][1]) / 2 - s.m[1] };
  }
  redraw();
});
function lift(e) {
  if (!fingers.delete(e.pointerId)) return;
  if (!fingers.size) canvas.classList.remove('dragging');
  const tapped = still && e.type === 'pointerup'; still = false; grip();
  if (tapped) tap(at(e), e.pointerType === 'touch');
}
canvas.addEventListener('pointerup', lift);
canvas.addEventListener('pointercancel', lift);
// Phones send a late click after a tap. It would press whatever just opened under the finger.
canvas.addEventListener('touchend', e => { if (e.cancelable) e.preventDefault(); }, { passive: false });
canvas.addEventListener('wheel', e => {
  e.preventDefault();
  if (fingers.size) return;
  const step = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
  zoomAt(at(e), view.z * Math.exp(-Math.max(-300, Math.min(300, step)) * 0.0014)); redraw();
}, { passive: false });
addEventListener('keydown', e => { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) { $('hits').hidden = true; choose(null, null); } });
new ResizeObserver(() => { if (moved) redraw(); else fit(); }).observe(canvas);

// ---------- top bar, legend, intro ----------
function boxes(host, names, on, cls) {
  for (const [key, name] of names) {
    const lab = el('label'), box = el('input'); box.type = 'checkbox'; box.checked = true; box.dataset.key = key;
    box.onchange = () => { box.checked ? on.add(key) : on.delete(key); filter(); };
    lab.append(box, el('span', name, cls && key)); host.append(lab);
  }
}
let found = [];
function pick(id) {
  $('hits').hidden = true;
  if (!shownIds.has(id)) return notice(byId.get(id).name + ' is hidden by the filter.');
  choose(id, null); goTo(id); panel.focus({ preventScroll: true });
}
function look() {
  found = L.search(nodes, $('search').value).slice(0, 12);
  const ul = $('hits'); ul.replaceChildren(); ul.hidden = !$('search').value.trim();
  for (const n of found) { const li = el('li'), b = el('button', n.name); b.append(' ', el('small', [n.handle, n.type].filter(Boolean).join(' · '))); b.onclick = () => pick(n.id); li.append(b); ul.append(li); }
  if (!found.length) ul.append(el('li', 'Nothing found', 'none'));
}
$('search').addEventListener('input', look);
$('search').addEventListener('focus', () => { if ($('search').value.trim()) look(); });
$('search').addEventListener('keydown', e => { if (e.key === 'Enter' && found.length) pick(found[0].id); });
$('fit').onclick = () => { choose(null, null); fit(); };
$('areas').append(new Option('Go to a story', ''), ...areas.map((a, i) => new Option(a.title, i)));
$('areas').onchange = e => { const i = e.target.value; e.target.value = ''; if (i !== '') goToArea(+i); };
const toggle = (button, box) => { button.onclick = () => button.setAttribute('aria-expanded', box.classList.toggle('on')); };
toggle($('filters'), $('boxes')); toggle($('legend-toggle'), $('legend'));
$('legend-toggle').setAttribute('aria-expanded', 'false');
boxes($('levels'), Object.entries(D.LEVELS).map(([k, v]) => [k, v.text]), levelsOn, true);
boxes($('types'), Object.entries(TYPE_NAMES), typesOn);

function swatch(style) {
  const ns = 'http://www.w3.org/2000/svg', s = style === 'GREY' ? D.GREY : D.LEVELS[style], svg = document.createElementNS(ns, 'svg'), line = document.createElementNS(ns, 'line');
  svg.setAttribute('class', 'swatch'); svg.setAttribute('viewBox', '0 0 62 22'); svg.setAttribute('aria-hidden', 'true');
  for (const [k, v] of Object.entries({ x1: 5, y1: 11, x2: 57, y2: 11, stroke: s.color, 'stroke-width': s.width * .85, 'stroke-dasharray': s.dash.map(d => d * .75).join(' ') || 'none', 'stroke-linecap': style === 'THEORY' ? 'round' : 'butt' })) line.setAttribute(k, v);
  svg.append(line); return svg;
}
for (const [k, s] of Object.entries(D.LEVELS)) {
  const row = el('div'), item = el('div'), words = el('div');
  row.append(swatch(k), el('b', s.text), el('span', k === 'PROVEN' ? 'public record or statement' : s.help)); $('legend-rows').append(row);
  const none = ![...nodes, ...links].some(x => x.level === k);
  words.append(el('dt', s.text), ': ', el('dd', HELP[k] + (none ? ' There is none on the wall right now.' : '')));
  item.append(swatch(k), words); $('intro-levels').append(item);
}
{
  const row = el('div'); row.append(swatch('GREY'), el('b', D.GREY.text), el('span', D.GREY.help)); $('legend-rows').append(row);
  $('intro-grey').append(swatch('GREY'), el('span', 'Grey: ' + GREY_HELP));
}
const intro = $('intro');
$('about').onclick = () => { intro.showModal(); intro.scrollTop = 0; };
$('intro-close').onclick = $('intro-x').onclick = () => intro.close();
intro.addEventListener('click', e => { if (e.target === intro) intro.close(); }); // a click beside the sheet

// ---------- start ----------
filter(); fit(); $('about').click();
Promise.all(nodes.filter(n => n.image).map(n => new Promise(done => {
  const i = new Image(); i.onload = () => { pics.set(n.id, i); redraw(); done(); }; i.onerror = done; i.src = 'images/' + n.image;
}))).then(() => { document.body.dataset.ready = '1'; });
// used by the browser check
window.wallTest = { get: () => ({ view, spots, card, tie, strings, shown, pics }), setView: v => { view = v; moved = true; paint(); }, fit, goToArea, toRight: () => { const v = fitted(); view = { ...v, x: canvas.clientWidth - 20 - frame[2] * v.z }; paint(); },
  screenOf: id => { const [x, y] = middle(id), b = canvas.getBoundingClientRect(); return [x * view.z + view.x + b.left, y * view.z + view.y + b.top]; } };
})();
