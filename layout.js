// Card sizes, free-spot search, string geometry, filters. No page access, so the tests run it in Node.
(function (root) {
'use strict';

const SIZE = { person: [200, 272], company: [264, 132], coin: [200, 236], wallet: [264, 118], lawsuit: [220, 262],
  event: [264, 196], program: [240, 158], outlet: [264, 132], theory: [214, 186] };
const GAP = 52, STEP_X = 58, STEP_Y = 46;
const PIN = 11; // pin distance from the top edge of the card

const look = n => n.level === 'THEORY' ? 'theory' : n.type;
const size = n => SIZE[look(n)] || SIZE.event;

function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return (h ^ (h >>> 13)) >>> 0;
}
const tilt = n => (hash(n.id) % 1000 / 1000 - 0.5) * 0.07; // radians, about 2 degrees each way

const rect = (n, p, pad = 0) => { const [w, h] = size(n); return [p.x - pad, p.y - pad, p.x + w + pad, p.y + h + pad]; };
const overlap = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
const pinOf = (n, p) => [p.x + size(n)[0] / 2, p.y + PIN];

function segHits(x1, y1, x2, y2, r) {
  if ((x1 < r[0] && x2 < r[0]) || (x1 > r[2] && x2 > r[2]) || (y1 < r[1] && y2 < r[1]) || (y1 > r[3] && y2 > r[3])) return false;
  // the box is hit unless all four corners lie on one side of the line
  const dx = x2 - x1, dy = y2 - y1;
  const a = dx * (r[1] - y1) - dy * (r[0] - x1), b = dx * (r[1] - y1) - dy * (r[2] - x1), c = dx * (r[3] - y1) - dy * (r[0] - x1), d = dx * (r[3] - y1) - dy * (r[2] - x1);
  return !((a > 0 && b > 0 && c > 0 && d > 0) || (a < 0 && b < 0 && c < 0 && d < 0));
}
const side = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const crosses = (a, b, c, d) => side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;

// Gives every card without a spot a free one. Cards that have a spot are never moved.
function place(nodes, links, layout) {
  const spots = new Map(), byId = new Map(nodes.map(n => [n.id, n])), fresh = [], back = [];
  for (const n of nodes) {
    const p = Object.prototype.hasOwnProperty.call(layout, n.id) ? layout[n.id] : null;
    if (!p) fresh.push(n);
    else if (p.gone) back.push(n);
    else spots.set(n.id, { x: p.x, y: p.y });
  }
  for (const n of [...fresh]) { // a new card may bring a wish for its first spot ("spot" in the board data). A saved spot always wins.
    if (!n.spot) continue;
    const p = { x: n.spot.x, y: n.spot.y }, r = rect(n, p, 8);
    if (![...spots].some(([id, q]) => overlap(r, rect(byId.get(id), q)))) { spots.set(n.id, p); fresh.splice(fresh.indexOf(n), 1); }
  }
  const kept = spots.size;
  for (const n of back) { // it was out of the data for a while: old spot if still free
    const p = { x: layout[n.id].x, y: layout[n.id].y }, r = rect(n, p);
    if ([...spots].some(([id, q]) => overlap(r, rect(byId.get(id), q)))) fresh.push(n); else spots.set(n.id, p);
  }
  if (!fresh.length) return spots;

  const near = new Map(nodes.map(n => [n.id, []]));
  for (const l of links) if (near.has(l.from) && near.has(l.to)) { near.get(l.from).push(l.to); near.get(l.to).push(l.from); }
  const degree = n => near.get(n.id).length;

  // Order: always the card with most strings to already placed ones, big hubs first.
  const order = [], left = new Set(fresh), done = new Set(spots.keys());
  while (left.size) {
    let best = null, bs = -1;
    for (const n of left) {
      const s = near.get(n.id).filter(i => done.has(i)).length * 1000 + degree(n);
      if (s > bs) { bs = s; best = n; }
    }
    left.delete(best); done.add(best.id); order.push(best);
  }

  function findSpot(n) {
    const others = [...spots].filter(([id]) => id !== n.id).map(([id, p]) => ({ id, p, n: byId.get(id), r: rect(byId.get(id), p) }));
    if (!others.length) return { x: 0, y: 0 };
    const [w, h] = size(n);
    let x0 = 1 / 0, y0 = 1 / 0, x1 = -1 / 0, y1 = -1 / 0;
    for (const o of others) { x0 = Math.min(x0, o.r[0]); y0 = Math.min(y0, o.r[1]); x1 = Math.max(x1, o.r[2]); y1 = Math.max(y1, o.r[3]); }
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const mates = [...new Set(near.get(n.id))].filter(i => spots.has(i)).map(i => pinOf(byId.get(i), spots.get(i)));
    const lines = [];
    for (const l of links) if (l.from !== n.id && l.to !== n.id && spots.has(l.from) && spots.has(l.to))
      lines.push([pinOf(byId.get(l.from), spots.get(l.from)), pinOf(byId.get(l.to), spots.get(l.to)), l]);
    const cand = [], shake = hash(n.id);
    for (let gx = Math.floor((x0 - w - 420) / STEP_X); gx * STEP_X < x1 + 420; gx++)
      for (let gy = Math.floor((y0 - h - 300) / STEP_Y); gy * STEP_Y < y1 + 300; gy++) {
        const p = { x: gx * STEP_X + ((shake ^ gx * 7919) >>> 3) % 21 - 10, y: gy * STEP_Y + ((shake ^ gy * 6101) >>> 5) % 21 - 10 };
        const c = [p.x + w / 2, p.y + PIN];
        // a wide board: going up or down costs more than going sideways
        const ox = Math.abs(p.x + w / 2 - cx), oy = Math.abs(p.y + h / 2 - cy) * 2.7;
        let cost = (Math.max(ox, oy) + 0.15 * Math.min(ox, oy)) * (mates.length ? 0.7 : 1.2);
        for (const m of mates) { const dx = c[0] - m[0], dy = (c[1] - m[1]) * 1.8; cost += Math.sqrt(dx * dx + dy * dy); }
        cand.push([cost, p, c]);
      }
    cand.sort((a, b) => a[0] - b[0]);
    let best = null, bestCost = 1 / 0, seen = 0;
    for (const [base, p, c] of cand) {
      if (base >= bestCost || seen > 260) break;
      const r = rect(n, p, GAP);
      if (others.some(o => overlap(r, o.r))) continue;
      seen++;
      const tight = rect(n, p, 8);
      let cost = base;
      for (const [a, b] of lines) {
        if (segHits(a[0], a[1], b[0], b[1], tight)) cost += 650;
        for (const m of mates) if (crosses(a, b, c, m)) cost += 45;
        if (cost >= bestCost) break;
      }
      for (const m of mates) { if (cost >= bestCost) break; for (const o of others) if (!(m[0] === o.p.x + size(o.n)[0] / 2 && m[1] === o.p.y + PIN) && segHits(c[0], c[1], m[0], m[1], o.r)) cost += 650; }
      if (cost < bestCost) { bestCost = cost; best = p; }
    }
    return best || { x: Math.round(x1 + GAP), y: Math.round(cy) };
  }

  for (const n of order) spots.set(n.id, findSpot(n));
  // Second look, now that all neighbours are there. Only the new cards may move.
  const rounds = order.length > 80 ? 1 : 4;
  for (let i = 0; i < rounds; i++) for (const n of order) if (kept || n !== order[0]) spots.set(n.id, findSpot(n));
  return spots;
}

// A string hangs a little: quadratic curve [x1,y1, cx,cy, x2,y2]. k spreads several strings between the same two cards.
function curve(a, b, k = 0) {
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, bend = k * 46;
  return [a[0], a[1], (a[0] + b[0]) / 2 - (b[1] - a[1]) / d * bend, (a[1] + b[1]) / 2 + Math.min(34, d * 0.06) + (b[0] - a[0]) / d * bend, b[0], b[1]];
}
function pointAt(c, t) {
  const u = 1 - t;
  return [u * u * c[0] + 2 * u * t * c[2] + t * t * c[4], u * u * c[1] + 2 * u * t * c[3] + t * t * c[5]];
}

// Finds a place on the string where the label covers no card and no other label. null = no room.
// It also stays off other strings when it can, so nobody reads it on the wrong one.
const TRIES = [0.5, 0.44, 0.56, 0.38, 0.62, 0.32, 0.68, 0.26, 0.74, 0.2, 0.8, 0.14, 0.86, 0.09, 0.91];
function labelSpot(c, w, h, cards, taken, others = []) {
  let second = null;
  for (const t of TRIES) {
    const [x, y] = pointAt(c, t), r = [x - w / 2, y - h / 2, x + w / 2, y + h / 2];
    if (cards.some(q => overlap(r, q)) || taken.some(q => overlap(r, q))) continue;
    const spot = { x, y, r };
    if (!others.some(o => o !== c && nearCurve(o, r))) return spot;
    second = second || spot;
  }
  return second;
}
function nearCurve(o, r) {
  if (Math.max(o[0], o[2], o[4]) < r[0] || Math.min(o[0], o[2], o[4]) > r[2] || Math.max(o[1], o[3], o[5]) < r[1] || Math.min(o[1], o[3], o[5]) > r[3]) return false;
  let a = pointAt(o, 0);
  for (let i = 1; i <= 4; i++) { const b = pointAt(o, i / 4); if (segHits(a[0], a[1], b[0], b[1], r)) return true; a = b; }
  return false;
}

// Level is about claims: a card stays while it still has a visible string or its own level is on.
function visible(nodes, links, types, levels) {
  const typeOk = new Set(nodes.filter(n => types.has(n.type)).map(n => n.id));
  const shownLinks = links.filter(l => levels.has(l.level) && typeOk.has(l.from) && typeOk.has(l.to));
  const tied = new Set(shownLinks.flatMap(l => [l.from, l.to]));
  return { nodes: nodes.filter(n => typeOk.has(n.id) && (levels.has(n.level) || tied.has(n.id))), links: shownLinks };
}

function initials(name) {
  const w = name.replace(/[^\p{L}\p{N}\s]/gu, ' ').trim().split(/\s+/).filter(Boolean);
  const s = w.length > 1 ? [...w[0]][0] + [...w[1]][0] : [...(w[0] || '?')].slice(0, 2).join('');
  return s.toUpperCase();
}
function firstSentence(s) {
  // "Aguilar v. Baton" does not end a sentence, "pump.fun. pump.fun says" does
  const m = /^[\s\S]*?(?:(?<!\b(?:v|vs|no|mr|mrs|ms|dr|st|approx|u\.s))[.!?]["”)]?(?=\s)|$)/iu.exec(s);
  return (m ? m[0] : s).replace(/\s+/g, ' ').trim();
}
function search(nodes, q) {
  q = q.trim().toLowerCase();
  if (!q) return [];
  const score = n => { const a = n.name.toLowerCase(), b = n.handle.toLowerCase();
    return a.startsWith(q) || b.replace('@', '').startsWith(q.replace('@', '')) ? 0 : a.includes(q) || b.includes(q) ? 1 : n.summary.toLowerCase().includes(q) ? 2 : 9; };
  return nodes.map(n => [score(n), n]).filter(x => x[0] < 9).sort((a, b) => a[0] - b[0]).map(x => x[1]);
}
const safeUrl = u => { try { const x = new URL(u); return x.protocol === 'https:' || x.protocol === 'http:' ? x.href : null; } catch { return null; } };

const api = { SIZE, PIN, look, size, hash, tilt, rect, overlap, pinOf, segHits, place, curve, pointAt, labelSpot, visible, initials, firstSentence, search, safeUrl };
if (typeof module === 'object') module.exports = api; else root.Layout = api;
})(this);
