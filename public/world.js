'use strict';
// ============================================================================
//  WORLD — tile map, rooms, walls, furniture sprites and activity spots
//  Art direction: 90s 16-bit RPG (3/4 top-down, chunky 1-unit pixels, dark
//  outlines, warm palette). Motion is smooth: everything is rasterised at RES×
//  so robots, particles and the camera move in sub-pixel steps.
// ============================================================================
// the office is BASE_W tiles wide; an annex wing (up to WING_W more) opens on the east side when the office fills up
const TS = 16, BASE_W = 36, WING_W = 20, MW = BASE_W + WING_W, MH = 26, WPX = MW * TS, HPX = MH * TS;
let EAST = BASE_W - 1, VW = BASE_W * TS; // current east outer wall (tile) and visible world width (px)

// ---------- small helpers ----------
const RES = 3;
const snap = (v) => Math.round(v * RES) / RES;
const R = (g, x, y, w, h, c) => { g.fillStyle = c; g.fillRect(snap(x), snap(y), snap(w), snap(h)); };
// chunky rounded rectangle (1-unit rows, like a hand-pixelled shape)
function RR(g, x, y, w, h, r, c) {
  g.fillStyle = c; x = snap(x); y = snap(y); r = Math.min(r, w / 2, h / 2);
  for (let yy = 0; yy < h; yy += 1) {
    const rowH = Math.min(1, h - yy);
    const dy = yy < r ? r - yy - 0.5 : (yy > h - r - 1 ? yy + 0.5 - (h - r) : 0);
    const inset = dy > 0 ? Math.round(r - Math.sqrt(Math.max(0, r * r - dy * dy))) : 0;
    g.fillRect(x + inset, y + yy, Math.max(0, w - inset * 2), rowH);
  }
}
function ELL(g, cx, cy, rx, ry, c) { // chunky ellipse
  g.fillStyle = c;
  for (let yy = -ry; yy < ry; yy += 1) { const k = (yy + 0.5) / ry; const hw = Math.round(rx * Math.sqrt(Math.max(0, 1 - k * k))); if (hw > 0) g.fillRect(snap(cx - hw), snap(cy + yy), hw * 2, 1); }
}
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[(Math.random() * arr.length) | 0];
const tileHash = (x, y) => { let h = (x * 73856093) ^ (y * 19349663); h = Math.imul(h ^ (h >>> 13), 0x5bd1e995); return (h ^ (h >>> 15)) & 0x7fffffff; };
function makeCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.imageSmoothingEnabled = false; return [c, g]; }
function shade(hex, f) { // f<0 darker, f>0 lighter
  const n = parseInt(hex.slice(1), 16); let r = n >> 16, gg = (n >> 8) & 255, b = n & 255;
  const t = f < 0 ? 0 : 255, p = Math.abs(f);
  r = Math.round((t - r) * p + r); gg = Math.round((t - gg) * p + gg); b = Math.round((t - b) * p + b);
  return '#' + ((1 << 24) + (r << 16) + (gg << 8) + b).toString(16).slice(1);
}

// ---------- outlined sprites ----------
const OUT = '#261c2e';                      // the classic dark outline colour
function silhouette(src, color) { const [c, g] = makeCanvas(src.width, src.height); g.drawImage(src, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = color; g.fillRect(0, 0, c.width, c.height); return c; }
function withOutline(src, color = OUT) {
  const [c, g] = makeCanvas(src.width, src.height); const s = silhouette(src, color);
  for (const [dx, dy] of [[-RES, 0], [RES, 0], [0, -RES], [0, RES]]) g.drawImage(s, dx, dy);
  g.drawImage(src, 0, 0); return c;
}
// sprite(w,h) — w,h in world units; 1 unit of padding holds the outline
function sprite(w, h, fn, opt = {}) {
  const pad = opt.outline === false ? 0 : 1;
  const [c, g] = makeCanvas(Math.ceil((w + pad * 2) * RES), Math.ceil((h + pad * 2) * RES));
  g.scale(RES, RES); g.translate(pad, pad); fn(g);
  const out = pad ? withOutline(c, opt.outlineColor) : c;
  out.wu = w; out.hu = h; out.pad = pad; return out;
}
const blit = (g, img, x, y) => g.drawImage(img, snap(x) - (img.pad || 0), snap(y) - (img.pad || 0), img.wu + (img.pad || 0) * 2, img.hu + (img.pad || 0) * 2);
// outlined box frame drawn directly (for dynamic decor)
const frameOut = (g, x, y, w, h) => R(g, x - 1, y - 1, w + 2, h + 2, OUT);

// ---------- the grid ----------
const grid = Array.from({ length: MH }, () => Array.from({ length: MW }, () => ({ k: 'void', solid: true })));
const at = (x, y) => (x >= 0 && y >= 0 && x < MW && y < MH ? grid[y][x] : null);
const walkable = (x, y) => { const t = at(x, y); return !!t && !t.solid; };

function floorRect(x0, y0, x1, y1, floor, room) {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) Object.assign(grid[y][x], { k: 'floor', floor, room, solid: false });
}
function hwall(x0, x1, y0, y1, faceRoom) {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) grid[y][x] = { k: 'hwall', row: y - y0, rows: y1 - y0 + 1, solid: true, faceRoom };
}
function vwall(x0, y0, x1, y1) { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) grid[y][x] = { k: 'vwall', solid: true }; }
function door(x0, y0, x1, y1, floor, room) { floorRect(x0, y0, x1, y1, floor, room); for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) grid[y][x].door = true; }

const ROOMS = {
  work:     { name: 'Open Workspace', x0: 1,  y0: 3,  x1: 20, y1: 13, floor: 'carpet' },
  game:     { name: 'Game Room',      x0: 22, y0: 3,  x1: 34, y1: 8,  floor: 'game' },
  billiard: { name: 'Billiard Room',  x0: 22, y0: 11, x1: 34, y1: 16, floor: 'plank' },
  charge:   { name: 'Charging Bay',   x0: 22, y0: 19, x1: 34, y1: 24, floor: 'metal' },
  pantry:   { name: 'Pantry',         x0: 1,  y0: 16, x1: 6,  y1: 24, floor: 'checker' },
  lounge:   { name: 'Library Lounge', x0: 8,  y0: 16, x1: 13, y1: 24, floor: 'wood' },
  meeting:  { name: 'Meeting Room',   x0: 15, y0: 16, x1: 20, y1: 24, floor: 'teal' },
};
for (const [id, r] of Object.entries(ROOMS)) floorRect(r.x0, r.y0, r.x1, r.y1, r.floor, id);
// outer walls
hwall(1, BASE_W - 2, 0, 2, null);
vwall(0, 0, 0, MH - 1); vwall(EAST, 0, EAST, MH - 1); vwall(0, MH - 1, EAST, MH - 1);
for (let x = 1; x <= 21; x++) grid[0][x].faceRoom = grid[1][x].faceRoom = grid[2][x].faceRoom = 'work';
for (let x = 22; x <= BASE_W - 2; x++) grid[0][x].faceRoom = grid[1][x].faceRoom = grid[2][x].faceRoom = 'game';
// interior walls
hwall(1, 6, 14, 15, 'pantry'); hwall(7, 13, 14, 15, 'lounge'); hwall(14, 20, 14, 15, 'meeting');
hwall(22, 34, 9, 10, 'billiard'); hwall(22, 34, 17, 18, 'charge');
vwall(21, 3, 21, MH - 2); vwall(7, 16, 7, MH - 2); vwall(14, 16, 14, MH - 2);
// doors
door(21, 4, 21, 5, 'carpet', 'work'); door(21, 12, 21, 13, 'carpet', 'work');
door(5, 14, 6, 15, 'checker', 'pantry'); door(10, 14, 11, 15, 'wood', 'lounge'); door(15, 14, 16, 15, 'teal', 'meeting');
door(31, 9, 32, 10, 'plank', 'billiard'); door(24, 17, 25, 18, 'metal', 'charge');
door(7, 20, 7, 21, 'checker', 'pantry'); door(14, 20, 14, 21, 'wood', 'lounge'); door(21, 21, 21, 22, 'teal', 'meeting');

// ============================================================================
//  FLOORS
// ============================================================================
function paintFloor(g, x, y, f) {
  const px = x * TS, py = y * TS, h = tileHash(x, y);
  const speck = (n, cols) => { for (let i = 0; i < n; i++) { const k = tileHash(h + i * 7, i * 31 + x); R(g, px + (k % 16), py + ((k >> 4) % 16), 1, 1, cols[i % cols.length]); } };
  switch (f) {
    case 'carpet': { // big light office tiles
      R(g, px, py, TS, TS, '#c6cbd6');
      R(g, px, py, 15, 1, '#d8dce5'); R(g, px, py, 1, 15, '#d3d7e1');
      R(g, px, py + 15, 16, 1, '#a5abba'); R(g, px + 15, py, 1, 16, '#a9afbe');
      if (h % 4 === 0) R(g, px + 2 + ((h >> 4) % 10), py + 3 + ((h >> 8) % 9), 3, 1, '#d3d7e0');
      if (h % 5 === 1) R(g, px + 3 + ((h >> 5) % 9), py + 4 + ((h >> 9) % 9), 1, 1, '#b6bcc9');
      break;
    }
    case 'game': { // arcade carpet
      R(g, px, py, TS, TS, '#37285a'); speck(6, ['#3f2f68', '#30234f']);
      const k = h % 13, P = (a, b, c) => R(g, px + a, py + b, 1, 1, c);
      if (k === 0) [[3, 3], [4, 4], [5, 5], [4, 6], [5, 7], [6, 8]].forEach(([a, b]) => P(a, b, '#e85aa8'));
      else if (k === 3) { R(g, px + 7, py + 6, 3, 1, '#45c8e0'); R(g, px + 7, py + 10, 3, 1, '#45c8e0'); R(g, px + 6, py + 7, 1, 3, '#45c8e0'); R(g, px + 10, py + 7, 1, 3, '#45c8e0'); }
      else if (k === 6) { P(10, 3, '#f0c14b'); R(g, px + 9, py + 4, 3, 1, '#f0c14b'); R(g, px + 8, py + 5, 5, 1, '#f0c14b'); }
      else if (k === 9) { R(g, px + 3, py + 10, 3, 1, '#8b74f2'); R(g, px + 4, py + 9, 1, 3, '#8b74f2'); }
      else if (k === 11) { R(g, px + 9, py + 12, 2, 1, '#5fd68a'); R(g, px + 11, py + 11, 2, 1, '#5fd68a'); R(g, px + 13, py + 12, 2, 1, '#5fd68a'); }
      break;
    }
    case 'plank': { // dark polished boards
      const tones = ['#8a5636', '#93603c', '#7f4f31', '#9b6741'];
      for (let r = 0; r < 4; r++) {
        const yy = py + r * 4, off = ((y * 4 + r) * 13) % 32, pos = (x * 16 + off) % 32, seg = Math.floor((x * 16 + off) / 32);
        const c1 = tones[tileHash(seg, y * 4 + r) % 4], c2 = tones[tileHash(seg + 1, y * 4 + r) % 4];
        R(g, px, yy, 16, 4, c1); const j = 32 - pos;
        if (j < 16) { R(g, px + j, yy, 16 - j, 4, c2); R(g, px + j, yy, 1, 3, '#55321e'); }
        R(g, px, yy, 16, 1, 'rgba(255,220,170,0.12)'); R(g, px, yy + 3, 16, 1, '#55321e');
        const k = tileHash(x * 3 + r, y); if (k % 3 === 0) R(g, px + (k >> 4) % 11, yy + 1 + ((k >> 8) % 2), 3 + (k >> 10) % 3, 1, 'rgba(60,30,10,0.25)');
      }
      break;
    }
    case 'wood': { // honey parquet
      const tones = ['#cf9459', '#c48a51', '#d89e63', '#be8449'];
      for (let q = 0; q < 4; q++) {
        const qx = px + (q % 2) * 8, qy = py + (q >> 1) * 8, horiz = ((x * 2 + (q % 2)) + (y * 2 + (q >> 1))) % 2 === 0, k = tileHash(x * 2 + (q % 2), y * 2 + (q >> 1));
        for (let i = 0; i < 2; i++) {
          const c = tones[(k >> (i * 3)) % 4];
          if (horiz) { R(g, qx, qy + i * 4, 8, 4, c); R(g, qx, qy + i * 4, 8, 1, shade(c, 0.12)); R(g, qx, qy + i * 4 + 3, 8, 1, '#98602f'); }
          else { R(g, qx + i * 4, qy, 4, 8, c); R(g, qx + i * 4, qy, 1, 8, shade(c, 0.12)); R(g, qx + i * 4 + 3, qy, 1, 8, '#98602f'); }
        }
      }
      break;
    }
    case 'metal': { // diamond plate
      R(g, px, py, TS, TS, '#8a94a2');
      for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const bx = px + 1 + i * 4 + (j % 2) * 2, by = py + 1 + j * 4; R(g, bx, by, 2, 1, '#a9b2be'); R(g, bx + 1, by + 1, 2, 1, '#6c7684'); }
      R(g, px, py, 16, 1, '#a1abb7'); R(g, px, py, 1, 16, '#9ba5b2'); R(g, px, py + 15, 16, 1, '#5f6977'); R(g, px + 15, py, 1, 16, '#5f6977');
      break;
    }
    case 'checker': { // retro diner: mint & cream
      for (let q = 0; q < 4; q++) {
        const qx = px + (q % 2) * 8, qy = py + (q >> 1) * 8, a = ((x * 2 + (q % 2)) + (y * 2 + (q >> 1))) % 2 === 0;
        const c = a ? '#f3ecdb' : '#86c7b3'; R(g, qx, qy, 8, 8, c); R(g, qx, qy, 8, 1, shade(c, 0.25)); R(g, qx, qy + 7, 8, 1, shade(c, -0.1));
        if (a && tileHash(qx, qy) % 5 === 0) R(g, qx + 2, qy + 2, 2, 1, '#ffffff');
      }
      break;
    }
    case 'teal': { // woven meeting-room carpet
      R(g, px, py, TS, TS, '#3d7a83');
      for (let j = 0; j < 16; j += 2) for (let i = (j / 2) % 2 ? 1 : 0; i < 16; i += 4) R(g, px + i, py + j, 1, 1, '#468892');
      speck(3, ['#336a72']);
      break;
    }
  }
}

// ============================================================================
//  WALLS — cream wall tops (caps) + a different face per room
// ============================================================================
const CAP = '#efe6d6', CAP_HI = '#fffaf0', CAP_LO = '#d6c9b4', VOID = '#16111d';
function wallTopOf(x, y) { const t = at(x, y); const top = (y - t.row) * TS; return { top, capTop: top + (top === 0 ? 3 : 0), bot: top + t.rows * TS }; }
function paintFace(g, room, px, y0, y1) {
  const h = y1 - y0;
  switch (room) {
    case 'work': {
      R(g, px, y0, 16, h, '#dfe5ee'); for (let i = 0; i < 16; i++) if ((px + i) % 6 === 0) R(g, px + i, y0, 1, h, '#d3dae6');
      const w = y1 - 11; R(g, px, w, 16, 11, '#7f9fc6'); R(g, px, w, 16, 1, '#f3f6fb'); R(g, px, w + 1, 16, 1, '#a9bedb');
      for (let i = 0; i < 16; i++) if ((px + i) % 8 === 0) R(g, px + i, w + 3, 1, 5, '#6a89b1');
      R(g, px, y1 - 3, 16, 3, '#4c6188'); R(g, px, y1 - 3, 16, 1, '#5d74a0');
      break;
    }
    case 'game': {
      R(g, px, y0, 16, h, '#4a3477');
      for (let i = 0; i < 3; i++) { const k = tileHash(px + i, y0 + 3); R(g, px + (k % 16), y0 + 7 + ((k >> 5) % Math.max(1, h - 20)), 1, 1, '#6b55a6'); }
      R(g, px, y0 + 4, 16, 1, '#ff77d0'); R(g, px, y0 + 5, 16, 1, '#b8459a');
      const w = y1 - 10; R(g, px, w, 16, 10, '#2e2050'); R(g, px, w, 16, 1, '#7a5cc0');
      for (let i = 0; i < 16; i++) if ((px + i) % 4 === 0) R(g, px + i, w + 2, 1, 5, '#251942');
      R(g, px, y1 - 3, 16, 3, '#1a1230');
      break;
    }
    case 'billiard': {
      R(g, px, y0, 16, h, '#2d6a4f');
      for (let yy = y0 + 3; yy < y1 - 12; yy += 6) for (const xx of [3, 11]) { const ox = px + ((xx + ((yy - y0) / 6 % 2) * 4) % 16); R(g, ox, yy, 1, 1, '#3d8263'); R(g, ox - 1, yy + 1, 3, 1, '#3d8263'); R(g, ox, yy + 2, 1, 1, '#3d8263'); }
      const w = y1 - 12; R(g, px, w, 16, 12, '#7a482b'); R(g, px, w, 16, 2, '#a86d42'); R(g, px, w, 16, 1, '#c98a58');
      R(g, px + 2, w + 4, 5, 5, '#683c23'); R(g, px + 9, w + 4, 5, 5, '#683c23'); R(g, px + 2, w + 4, 5, 1, '#8d5934'); R(g, px + 9, w + 4, 5, 1, '#8d5934');
      R(g, px, y1 - 2, 16, 2, '#3f2416');
      break;
    }
    case 'charge': {
      R(g, px, y0, 16, h, '#8792a0'); R(g, px, y0, 1, h, '#6d7886'); R(g, px + 1, y0, 1, h, '#a3adb9');
      R(g, px + 4, y0 + 3, 1, 1, '#c3cbd5'); R(g, px + 12, y0 + 3, 1, 1, '#c3cbd5');
      for (let yy = y1 - 8; yy < y1 - 2; yy++) for (let i = 0; i < 16; i++) R(g, px + i, yy, 1, 1, ((px + i + yy) % 8) < 4 ? '#f2c33a' : '#2b2733');
      R(g, px, y1 - 9, 16, 1, '#5c6573'); R(g, px, y1 - 2, 16, 2, '#3a3f4a');
      break;
    }
    case 'pantry': {
      R(g, px, y0, 16, h, '#f4f6f8');
      for (let yy = y0, row = 0; yy < y1 - 3; yy += 4, row++) {
        R(g, px, yy + 3, 16, 1, '#cbd3dc'); const off = row % 2 ? 4 : 0;
        for (let xx = off; xx < 16; xx += 8) R(g, px + xx, yy, 1, 3, '#cbd3dc');
        R(g, px, yy, 16, 1, 'rgba(255,255,255,0.8)');
      }
      R(g, px, y1 - 3, 16, 3, '#8e99a6'); R(g, px, y1 - 3, 16, 1, '#a8b2bd');
      break;
    }
    case 'lounge': { // exposed brick
      const tones = ['#b0563a', '#a54f35', '#bb6143', '#9c4931'], mortar = '#6c3325';
      R(g, px, y0, 16, h, mortar);
      for (let yy = y0, row = 0; yy < y1 - 3; yy += 4, row++) {
        const off = row % 2 ? 4 : 0;
        for (let bx = -off; bx < 16; bx += 8) {
          const x0 = Math.max(bx, 0), x1 = Math.min(bx + 7, 16); if (x1 <= x0) continue;
          const c = tones[tileHash(px + bx, yy) % 4]; R(g, px + x0, yy, x1 - x0, 3, c); R(g, px + x0, yy, x1 - x0, 1, shade(c, 0.14));
        }
      }
      R(g, px, y1 - 3, 16, 3, '#4a2a1a'); R(g, px, y1 - 3, 16, 1, '#6b4029');
      break;
    }
    case 'meeting': { // warm wood panelling
      const tones = ['#b98557', '#ad7a4e', '#c08d5f'];
      for (let i = 0; i < 16; i += 4) { const c = tones[tileHash(px + i, 7) % 3]; R(g, px + i, y0, 4, h, c); R(g, px + i, y0, 1, h, shade(c, 0.12)); R(g, px + i + 3, y0, 1, h, '#7a5032'); }
      R(g, px, y1 - 11, 16, 2, '#6e4529'); R(g, px, y1 - 11, 16, 1, '#8f5d39');
      R(g, px, y1 - 3, 16, 3, '#4a2f1c');
      break;
    }
  }
  // soft shadow under the wall top
  R(g, px, y0, 16, 2, 'rgba(30,15,40,0.22)'); R(g, px, y0 + 2, 16, 1, 'rgba(30,15,40,0.1)');
}
function hCap(g, px, capTop, w = 16) { R(g, px, capTop, w, 8, OUT); R(g, px, capTop + 1, w, 6, CAP); R(g, px, capTop + 1, w, 1, CAP_HI); R(g, px, capTop + 6, w, 1, CAP_LO); }
function vStrip(g, px, y0, y1, xo = 4) { R(g, px + xo, y0, 8, y1 - y0, OUT); R(g, px + xo + 1, y0, 6, y1 - y0, CAP); R(g, px + xo + 1, y0, 1, y1 - y0, CAP_HI); R(g, px + xo + 6, y0, 1, y1 - y0, CAP_LO); }

function paintHWall(g, x, y) {
  const t = at(x, y), px = x * TS, py = y * TS, { top, capTop, bot } = wallTopOf(x, y);
  g.save(); g.beginPath(); g.rect(px, py, TS, TS); g.clip();
  if (capTop > top) R(g, px, top, 16, capTop - top, VOID);
  hCap(g, px, capTop); paintFace(g, t.faceRoom || 'work', px, capTop + 8, bot);
  const l = at(x - 1, y), r = at(x + 1, y);
  if (l && l.door) { R(g, px, capTop, 1, bot - capTop, OUT); R(g, px + 1, capTop + 8, 2, bot - capTop - 8, 'rgba(30,15,40,0.18)'); }
  if (r && r.door) { R(g, px + 15, capTop, 1, bot - capTop, OUT); R(g, px + 13, capTop + 8, 2, bot - capTop - 8, 'rgba(255,255,255,0.12)'); }
  g.restore();
}
function paintTile(g, x, y) {
  const t = at(x, y); if (!t) return;
  if (t.k === 'floor') paintFloor(g, x, y, t.floor);
  else if (t.k === 'hwall') paintHWall(g, x, y);
  else if (t.k === 'vwall') paintVWall(g, x, y);
}
function paintVWall(g, x, y) {
  const px = x * TS, py = y * TS;
  g.save(); g.beginPath(); g.rect(px, py, TS, TS); g.clip();
  R(g, px, py, TS, TS, VOID);
  if (y === MH - 1) { // bottom outer wall: just the top of the wall is visible
    const x0 = x === 0 ? 8 : 0, x1 = x === EAST ? 8 : 16;
    R(g, px + x0, py, x1 - x0, 8, OUT); R(g, px + x0, py + 1, x1 - x0, 6, CAP); R(g, px + x0, py + 1, x1 - x0, 1, CAP_HI); R(g, px + x0, py + 6, x1 - x0, 1, CAP_LO);
    if (x === 0) R(g, px + 8, py, 1, 8, OUT); if (x === EAST) R(g, px + 7, py, 1, 8, OUT);
  } else if (x === 0 || x === EAST) { // outer side walls
    const y0 = y === 0 ? py + 3 : py; vStrip(g, px, y0, py + 16, x === 0 ? 8 : 0); if (y === 0) R(g, px + (x === 0 ? 8 : 0), y0, 8, 1, OUT);
  } else { // interior wall seen from above, floors on both sides
    for (const [dx, cx] of [[-1, 0], [1, 12]]) {
      const n = at(x + dx, y); if (!n || n.k === 'vwall') continue;
      g.save(); g.beginPath(); g.rect(px + cx, py, 4, 16); g.clip(); g.translate(-dx * TS, 0); paintTile(g, x + dx, y); g.restore();
    }
    const up = at(x, y - 1), dn = at(x, y + 1);
    const endBottom = dn && dn.k === 'floor';
    vStrip(g, px, py, endBottom ? py + 10 : py + 16);
    if (up && up.k === 'floor') R(g, px + 4, py, 8, 1, OUT);
    if (endBottom) { // the wall's end face, so it reads as a solid 3/4 wall
      R(g, px + 4, py + 9, 8, 7, OUT); R(g, px + 5, py + 10, 6, 4, '#cdbfa9'); R(g, px + 5, py + 10, 6, 1, '#ddd1bd'); R(g, px + 5, py + 14, 6, 1, '#8c7d68');
    }
    for (const dx of [-1, 1]) { // T-junctions: blend the neighbouring wall top into this strip
      const n = at(x + dx, y); if (!n || n.k !== 'hwall') continue;
      const { capTop } = wallTopOf(x + dx, y); if (capTop < py || capTop >= py + 16) continue;
      const sx = dx > 0 ? px + 10 : px; R(g, sx, capTop + 1, 6, 6, CAP); R(g, sx, capTop + 1, 6, 1, CAP_HI); R(g, sx, capTop + 6, 6, 1, CAP_LO);
      R(g, sx, capTop, 6, 1, OUT); R(g, sx, capTop + 7, 6, 1, OUT);
    }
  }
  g.restore();
}

// ============================================================================
//  OBJECTS (furniture). Each: { sortY, draw(g, t) } ; solid tiles marked on grid
// ============================================================================
const objects = [];       // drawn y-sorted with robots
const shadows = [];       // contact shadows baked into the background [x, baseY, width]
const lights = [];        // soft light pools: {x, y, r, color, a, on?: () => bool}
const wallDecor = [];     // drawn right after the static background (under everything)
const spots = [];         // activity spots
const desks = [];         // work desks
const pods = [];          // groups of 4 desks = one project team

function solid(x, y, w = 1, h = 1) { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (at(i, j)) at(i, j).solid = true; }
function addStatic(x, y, w, h, img, opts = {}) {
  const o = { x: x * TS + (opts.dx || 0), y: (y + h) * TS - img.hu + (opts.dy || 0), img, sortY: opts.sortY ?? (y + h) * TS - 1 };
  o.draw = (g) => blit(g, o.img, o.x, o.y);
  if (opts.solid !== false && opts.shadow !== false) shadows.push([x * TS + (opts.dx || 0), (y + h) * TS + (opts.dy || 0), Math.min(img.wu, w * TS + 2)]);
  objects.push(o); if (opts.solid !== false) solid(x, y, w, h); return o;
}
function addDynamic(sortY, draw) { const o = { sortY, draw }; objects.push(o); return o; }

// spot: kind, approach tile, pose pixel, facing, sitting
function addSpot(kind, ax, ay, o = {}) {
  const s = {
    kind, ax, ay,
    px: o.px ?? ax * TS + 8, py: o.py ?? ay * TS + 12,
    face: o.face || 'up', sit: !!o.sit, item: o.item || null, room: at(ax, ay)?.room,
    occupant: null, obj: o.obj || null, weight: o.weight ?? 1, back: o.back || null,
  };
  spots.push(s); return s;
}

// ---------- plants (pot + swaying foliage) ----------
const LEAF = ['#2c6e3a', '#3d8f47', '#56b056', '#8fd36a'];
const potSprite = sprite(12, 9, (g) => {
  R(g, 0, 0, 12, 2, '#e3895a'); R(g, 0, 0, 12, 1, '#f2a679');
  R(g, 1, 2, 10, 7, '#c4643b'); R(g, 1, 2, 2, 6, '#d8784b'); R(g, 8, 2, 3, 7, '#a4502d'); R(g, 1, 8, 10, 1, '#8a4226');
});
function foliageSprite(v) {
  return sprite(18, 22, (g) => {
    if (v === 0) { // round bush
      for (const [x, y, rx, ry] of [[9, 13, 8, 7], [5, 9, 5, 5], [13, 9, 5, 5], [9, 6, 5, 5]]) ELL(g, x, y, rx, ry, LEAF[0]);
      for (const [x, y, rx, ry] of [[8, 12, 6, 5], [5, 8, 4, 4], [12, 8, 4, 4], [9, 5, 4, 4]]) ELL(g, x, y, rx, ry, LEAF[1]);
      for (const [x, y, rx, ry] of [[6, 7, 2, 2], [10, 4, 2, 2], [12, 10, 2, 2], [6, 12, 2, 2]]) ELL(g, x, y, rx, ry, LEAF[2]);
      for (const [x, y] of [[5, 6], [9, 3], [11, 9], [5, 11]]) R(g, x, y, 1, 1, LEAF[3]);
    } else if (v === 1) { // tall snake plant
      for (let i = 0; i < 6; i++) { const lx = 3 + i * 2, hgt = 10 + ((i * 7) % 8); R(g, lx, 22 - hgt, 2, hgt, LEAF[i % 2 ? 0 : 1]); R(g, lx, 22 - hgt, 1, hgt - 1, LEAF[2]); R(g, lx + 1, 22 - hgt, 1, 1, '#d7e88a'); }
    } else { // monstera
      R(g, 8, 8, 2, 14, '#2a5f35');
      for (const [x, y, w, h, c] of [[1, 9, 8, 6, 0], [9, 6, 8, 6, 1], [2, 2, 7, 6, 1], [9, 13, 7, 5, 0], [6, 0, 6, 5, 2]]) {
        RR(g, x, y, w, h, 2, LEAF[c]); R(g, x + 1, y + Math.floor(h / 2), w - 2, 1, LEAF[0]); R(g, x + 1, y + 1, 2, 1, LEAF[3]);
      }
    }
  });
}
const FOLIAGE = [foliageSprite(0), foliageSprite(1), foliageSprite(2)];
function addPlant(x, y, v = (x + y) % 3, dx = 0) {
  const bx = x * TS + 2 + dx, by = (y + 1) * TS - 9, seed = tileHash(x, y) % 100;
  shadows.push([x * TS + 1 + dx, (y + 1) * TS, 14]); solid(x, y);
  addDynamic((y + 1) * TS - 1, (g, t) => {
    blit(g, potSprite, bx, by);
    const sway = Math.sin(t * 1.4 + seed) * 0.5 + Math.sin(t * 0.37 + seed) * 0.35; // gentle breeze, sub-pixel
    blit(g, FOLIAGE[v], bx - 3 + sway, by - 20);
  });
}

// ---------- reusable furniture sprites ----------
const SPR = {};
SPR.desk = (mugColor, deco, note) => sprite(32, 34, (g) => {
  // cubicle partition behind the monitor
  R(g, 0, 1, 32, 15, '#8f9cb2'); for (let yy = 3; yy < 15; yy += 2) for (let xx = (yy % 4 ? 1 : 3); xx < 31; xx += 4) R(g, xx, yy, 1, 1, '#8291a8');
  R(g, 0, 0, 32, 2, '#d5dbe4'); R(g, 0, 0, 32, 1, '#f3f6fa');
  if (note) { R(g, 25, 4, 4, 4, note); R(g, 25, 4, 4, 1, shade(note, 0.3)); R(g, 3, 5, 3, 3, '#ffffff'); }
  // desk top + front
  R(g, 0, 15, 32, 11, '#e7d8b9'); R(g, 0, 15, 32, 1, '#f5ebd3');
  for (let i = 0; i < 4; i++) R(g, 3 + i * 7, 17 + (i % 3) * 2, 4, 1, '#ddcaa5');
  R(g, 0, 26, 32, 3, '#b99f74'); R(g, 0, 26, 32, 1, '#cdb48a'); R(g, 2, 29, 28, 5, '#5b6274'); R(g, 2, 29, 28, 1, '#454b5c');
  // side partitions
  R(g, 0, 0, 2, 29, '#c3cad5'); R(g, 0, 0, 1, 29, '#e6ebf1'); R(g, 30, 0, 2, 29, '#c3cad5'); R(g, 31, 0, 1, 29, '#9aa3b2');
  // beige CRT monitor
  R(g, 8, 3, 16, 13, '#ddd4be'); R(g, 8, 3, 16, 1, '#f0ead8'); R(g, 22, 4, 2, 12, '#c2b89f'); R(g, 8, 15, 16, 1, '#b5ab92');
  R(g, 9, 4, 13, 11, '#a69c84'); R(g, 10, 5, 12, 9, '#20232c');
  R(g, 20, 14, 1, 1, '#6fdc7c'); R(g, 13, 16, 6, 2, '#cfc5ab'); R(g, 11, 17, 10, 1, '#b3a98f');
  // keyboard, mouse pad
  R(g, 9, 19, 14, 4, '#eee8d6'); R(g, 9, 19, 14, 1, '#fffaf0'); for (let r = 0; r < 2; r++) for (let i = 0; i < 6; i++) R(g, 10 + i * 2 + r, 20 + r, 1, 1, '#b9b09a'); R(g, 13, 22, 6, 1, '#cfc6af');
  R(g, 24, 19, 5, 5, '#4a6fa5'); R(g, 25, 20, 2, 3, '#eee8d6'); R(g, 25, 20, 2, 1, '#ffffff');
  if (deco === 0) { R(g, 2, 18, 4, 5, mugColor); R(g, 6, 19, 1, 2, mugColor); R(g, 3, 18, 2, 1, '#5a3418'); R(g, 2, 19, 1, 3, shade(mugColor, 0.35)); }
  if (deco === 1) { R(g, 2, 20, 5, 4, '#c4643b'); R(g, 2, 20, 5, 1, '#e3895a'); R(g, 3, 15, 3, 5, '#3d8f47'); R(g, 3, 15, 1, 4, '#56b056'); R(g, 1, 17, 2, 2, '#3d8f47'); R(g, 6, 16, 2, 2, '#3d8f47'); }
  if (deco === 2) { R(g, 1, 17, 7, 6, '#fbfaf5'); R(g, 1, 22, 7, 1, '#d7d6ce'); for (let i = 0; i < 3; i++) R(g, 2, 18 + i * 1.5, 4 + (i % 2), 1, '#aab4c4'); }
  if (deco === 3) { R(g, 1, 18, 7, 5, '#3c4252'); R(g, 1, 17, 7, 2, '#2b303f'); R(g, 3, 20, 1, 1, '#9aa3b5'); R(g, 5, 20, 1, 1, '#9aa3b5'); R(g, 3, 21, 1, 1, '#9aa3b5'); R(g, 5, 21, 1, 1, '#ff6b6b'); }
});
SPR.chair = sprite(14, 18, (g) => { // seat, gas lift, 5-star base — sits behind a seated robot
  R(g, 0, 5, 2, 6, '#2f3546'); R(g, 12, 5, 2, 6, '#2f3546');
  RR(g, 2, 6, 10, 6, 2, '#444d63'); R(g, 3, 6, 8, 1, '#66718d'); R(g, 3, 10, 8, 1, '#363e52');
  R(g, 6, 12, 2, 3, '#8a93a3'); R(g, 6, 12, 1, 3, '#b7bfcb');
  R(g, 1, 15, 12, 1, '#2f3546'); R(g, 4, 14, 6, 1, '#3c4457');
  for (const cx of [1, 6, 11]) R(g, cx, 16, 2, 2, '#1d2130');
});
SPR.chairBack = sprite(14, 12, (g) => { // backrest seen from behind
  RR(g, 3, 0, 8, 3, 1, '#4a5368'); R(g, 4, 0, 6, 1, '#66718d');
  R(g, 6, 3, 2, 1, '#2a2f3e');
  RR(g, 1, 3, 12, 8, 2, '#3f475b'); R(g, 2, 4, 10, 1, '#5b6680');
  for (let i = 3; i < 12; i += 2) R(g, i, 5, 1, 5, '#363d4f');
  R(g, 5, 11, 4, 1, '#2a2f3e');
});
SPR.stool = sprite(12, 12, (g) => { ELL(g, 6, 3, 6, 3, '#b33a3a'); ELL(g, 6, 2, 5, 2, '#d85252'); R(g, 3, 1, 3, 1, '#ef7b7b'); R(g, 5, 5, 2, 5, '#9aa3b0'); R(g, 5, 5, 1, 5, '#d3d9e0'); R(g, 2, 10, 8, 2, '#6d7480'); R(g, 2, 10, 8, 1, '#8a919c'); });
SPR.armchair = (c) => sprite(18, 22, (g) => {
  R(g, 1, 1, 16, 12, shade(c, -0.12)); R(g, 1, 1, 16, 2, shade(c, 0.12)); R(g, 3, 3, 12, 8, shade(c, -0.04)); R(g, 5, 4, 2, 2, shade(c, -0.22)); R(g, 11, 4, 2, 2, shade(c, -0.22));
  R(g, 0, 8, 4, 12, c); R(g, 14, 8, 4, 12, c); R(g, 0, 8, 4, 1, shade(c, 0.25)); R(g, 14, 8, 4, 1, shade(c, 0.25)); R(g, 3, 8, 1, 12, shade(c, -0.25)); R(g, 14, 8, 1, 12, shade(c, -0.25));
  R(g, 4, 12, 10, 6, c); R(g, 4, 12, 10, 1, shade(c, 0.22));
  R(g, 0, 18, 18, 2, shade(c, -0.38)); R(g, 1, 20, 2, 2, '#3a2a20'); R(g, 15, 20, 2, 2, '#3a2a20');
});
SPR.sofaDown = (w, c) => sprite(w * 16, 24, (g) => { // facing the viewer
  const W = w * 16;
  R(g, 0, 1, W, 11, shade(c, -0.14)); R(g, 0, 1, W, 2, shade(c, 0.1));
  for (let i = 0; i < w; i++) { R(g, i * 16 + 3, 3, 10, 7, shade(c, -0.03)); R(g, i * 16 + 3, 3, 10, 1, shade(c, 0.15)); }
  R(g, 0, 7, 4, 13, c); R(g, W - 4, 7, 4, 13, c); R(g, 0, 7, 4, 1, shade(c, 0.25)); R(g, W - 4, 7, 4, 1, shade(c, 0.25));
  R(g, 4, 12, W - 8, 7, c); R(g, 4, 12, W - 8, 1, shade(c, 0.22)); for (let i = 1; i < w; i++) R(g, i * 16, 12, 1, 6, shade(c, -0.25));
  R(g, 0, 19, W, 2, shade(c, -0.38)); R(g, 2, 21, 2, 2, '#3a2a20'); R(g, W - 4, 21, 2, 2, '#3a2a20');
});
SPR.sofaUpSeat = (w, c) => sprite(w * 16, 14, (g) => { R(g, 0, 0, w * 16, 10, c); R(g, 0, 0, w * 16, 1, shade(c, 0.22)); for (let i = 1; i < w; i++) R(g, i * 16, 1, 1, 8, shade(c, -0.25)); R(g, 0, 9, w * 16, 1, shade(c, -0.2)); }, { outline: false });
SPR.sofaUpBack = (w, c) => sprite(w * 16, 14, (g) => { // backrest seen from behind
  const W = w * 16; R(g, 0, 0, W, 11, shade(c, -0.08)); R(g, 0, 0, W, 2, shade(c, 0.15)); R(g, 0, 0, 3, 13, c); R(g, W - 3, 0, 3, 13, c); R(g, 0, 11, W, 2, shade(c, -0.38));
  for (let i = 0; i < w; i++) R(g, i * 16 + 7, 5, 2, 2, shade(c, -0.22));
});
SPR.beanbag = (c) => sprite(16, 14, (g) => { ELL(g, 8, 8, 8, 6, shade(c, -0.18)); ELL(g, 8, 7, 7, 5, c); ELL(g, 7, 6, 4, 3, shade(c, 0.12)); R(g, 4, 4, 3, 1, shade(c, 0.35)); R(g, 6, 8, 5, 1, shade(c, -0.12)); });
SPR.tableRect = (w, h, top = '#c79a66', edge = '#8b623f') => sprite(w * 16, h * 16 + 6, (g) => {
  const W = w * 16, H = h * 16; R(g, 0, 2, W, H - 2, top); R(g, 0, 2, W, 1, shade(top, 0.25)); R(g, 1, 3, W - 2, 1, shade(top, 0.1));
  for (let i = 0; i < W / 10; i++) R(g, 3 + i * 10 + (i % 3), 6 + ((i * 5) % Math.max(1, H - 8)), 5, 1, shade(top, -0.06));
  R(g, 0, H, W, 3, edge); R(g, 0, H, W, 1, shade(edge, 0.2)); R(g, 1, H + 3, 2, 3, shade(edge, -0.3)); R(g, W - 3, H + 3, 2, 3, shade(edge, -0.3));
});
SPR.rug = (w, h, c1, c2) => sprite(w * 16, h * 16, (g) => {
  const W = w * 16, H = h * 16; R(g, 0, 0, W, H, c1); R(g, 2, 2, W - 4, H - 4, c2); R(g, 4, 4, W - 8, H - 8, c1);
  for (let i = 7; i < W - 7; i += 6) { R(g, i, H / 2 - 1, 3, 2, c2); R(g, i + 1, H / 2 - 2, 1, 4, c2); }
  for (let i = 1; i < W; i += 3) { R(g, i, -1, 1, 1, shade(c1, 0.3)); R(g, i, H, 1, 1, shade(c1, 0.3)); }
}, { outline: false });

// ============================================================================
//  WALL DECOR & LIGHTING (drawn right above the background)
// ============================================================================
function skyColors() {
  const h = new Date().getHours() + new Date().getMinutes() / 60;
  if (h >= 7 && h < 17) return { top: '#5db8f0', bot: '#b9e5ff', night: false };
  if (h >= 17 && h < 19.5) return { top: '#f08a5d', bot: '#ffd29a', night: false };
  if (h >= 5 && h < 7) return { top: '#8a8fd8', bot: '#f6b8a0', night: false };
  return { top: '#101738', bot: '#2b3770', night: true };
}
const windowFrame = (W) => sprite(W, 27, (g) => { // white frame with a transparent pane
  g.fillStyle = '#f6f3ec'; g.fillRect(0, 0, W, 24); g.clearRect(2, 2, W - 4, 20);
  R(g, W / 2 - 1, 2, 2, 20, '#f6f3ec'); R(g, 2, 11, W - 4, 1, '#f6f3ec');
  R(g, 0, 0, W, 1, '#ffffff'); R(g, 0, 23, W, 1, '#d7d1c4');
  R(g, -1 + 1, 24, W, 3, '#d9d1c1'); R(g, 0, 24, W, 1, '#f1ebdf');
});
function addWindow(x, w = 3) {
  const px = x * TS, W = w * TS, frame = windowFrame(W), Y = 14;
  wallDecor.push({ draw: (g, t) => {
    const sky = skyColors(), sx = px + 2, sy = Y + 2, sw = W - 4, sh = 20;
    R(g, sx, sy, sw, sh, sky.top); R(g, sx, sy + 9, sw, 4, shade(sky.top, 0.12)); R(g, sx, sy + 13, sw, sh - 13, sky.bot);
    g.save(); g.beginPath(); g.rect(sx, sy, sw, sh); g.clip();
    if (sky.night) { for (let i = 0; i < 7; i++) { const k = tileHash(x, i); if ((Math.floor(t * 2) + i) % 7 > 1) R(g, sx + 1 + (k % (sw - 2)), sy + 1 + ((k >> 8) % 12), 1, 1, '#fff6c8'); } R(g, sx + sw - 9, sy + 2, 4, 4, '#f4f0c8'); R(g, sx + sw - 8, sy + 2, 3, 3, sky.top); }
    else { const cx = ((t * 2.5 + x * 37) % (sw + 30)) - 15; R(g, sx + cx, sy + 5, 12, 3, '#ffffff'); R(g, sx + cx + 3, sy + 3, 6, 2, '#ffffff'); R(g, sx + cx + 1, sy + 7, 10, 1, '#dff1ff'); }
    for (let i = 0; i < sw; i += 5) { const hh = 4 + (tileHash(x * 7, i) % 7); R(g, sx + i, sy + sh - hh, 5, hh, sky.night ? '#1a2148' : '#8fb0c9'); R(g, sx + i, sy + sh - hh, 5, 1, sky.night ? '#2a3466' : '#a9c4d8'); if (sky.night && hh > 6) R(g, sx + i + 2, sy + sh - hh + 2, 1, 1, '#ffd86b'); }
    g.restore();
    blit(g, frame, px, Y);
  } });
}
[2, 6].forEach((x) => addWindow(x));

// daylight shafts falling through the windows onto the floor (modern touch)
wallDecor.push({ draw: (g, t) => {
  const sky = skyColors(); if (sky.night) return;
  g.save(); g.globalCompositeOperation = 'lighter';
  for (const [x, w] of [[2, 3], [6, 3]]) {
    const x0 = x * TS + 2, x1 = (x + w) * TS - 2, k = 0.05 + 0.012 * Math.sin(t * 0.6 + x);
    const gr = g.createLinearGradient(0, 48, 0, 118); gr.addColorStop(0, `rgba(255,244,214,${k * 1.6})`); gr.addColorStop(1, 'rgba(255,244,214,0)');
    g.fillStyle = gr; g.beginPath(); g.moveTo(x0, 48); g.lineTo(x1, 48); g.lineTo(x1 + 26, 118); g.lineTo(x0 + 26, 118); g.closePath(); g.fill();
  }
  g.restore();
} });

// Logo board
const logoBoard = sprite(80, 22, (g) => { R(g, 0, 0, 80, 22, '#1d2236'); R(g, 1, 1, 78, 20, '#262c45'); R(g, 1, 1, 78, 1, '#3a4266'); R(g, 3, 18, 74, 1, '#151a2b'); });
wallDecor.push({ draw: (g, t) => {
  const px = 10 * TS + 8; blit(g, logoBoard, px, 14);
  g.globalAlpha = 0.7 + 0.3 * Math.sin(t * 3); R(g, px + 4, 32, 72, 1, '#62e6ff'); g.globalAlpha = 1;
}, label: { text: 'ROBOT OFFICE', x: 10 * TS + 48, y: 24, color: '#7ff0ff', size: 8, glow: true } });
// Clock
const clockFace = sprite(20, 20, (g) => { ELL(g, 10, 10, 10, 10, '#c9a46a'); ELL(g, 10, 10, 8, 8, '#fbf8f0'); for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; R(g, Math.round(10 + Math.sin(a) * 6.5) - 0.5, Math.round(10 - Math.cos(a) * 6.5) - 0.5, 1, 1, i % 3 ? '#b9b2a2' : '#5a5046'); } });
wallDecor.push({ draw: (g) => {
  const cx = 16 * TS + 2, cy = 25; blit(g, clockFace, cx - 10, cy - 10);
  const d = new Date(); const hA = ((d.getHours() % 12) + d.getMinutes() / 60) / 12 * Math.PI * 2, mA = d.getMinutes() / 60 * Math.PI * 2, sA = d.getSeconds() / 60 * Math.PI * 2;
  const hand = (a, len, c, w) => { for (let i = 0; i <= len; i++) R(g, Math.round(cx + Math.sin(a) * i) - w / 2, Math.round(cy - Math.cos(a) * i) - w / 2, w, w, c); };
  hand(hA, 4, '#2a2420', 1); hand(mA, 6, '#2a2420', 1); hand(sA, 6, '#d0453a', 1 / RES * 1.5); R(g, cx - 0.5, cy - 0.5, 1, 1, '#d0453a');
} });
// Elevator (entrance)
const elevator = { x: 17 * TS + 4, tx: 18, openUntil: 0, open: 0 };
const elevFrame = sprite(48, 37, (g) => {
  g.fillStyle = '#9aa2b2'; g.fillRect(0, 0, 48, 37); g.clearRect(4, 6, 40, 31);
  R(g, 0, 0, 48, 1, '#c9d0dc'); R(g, 0, 0, 1, 37, '#b8c0cd'); R(g, 47, 0, 1, 37, '#6f7787'); R(g, 3, 5, 42, 1, '#6f7787');
  R(g, 19, 1, 10, 4, '#141926'); R(g, 1, 6, 2, 31, '#aeb6c4'); R(g, 45, 6, 2, 31, '#8890a0');
});
wallDecor.push({ draw: (g, t, dt) => {
  const px = elevator.x; const want = performance.now() < elevator.openUntil ? 1 : 0;
  elevator.open += (want - elevator.open) * Math.min(1, dt * 5);
  const e = elevator.open * elevator.open * (3 - 2 * elevator.open); // smoothstep easing
  R(g, px + 4, 17, 40, 31, '#2a2f3d'); R(g, px + 4, 17, 40, 3, '#3c4355');
  if (e > 0.02) { g.globalAlpha = e * 0.6; R(g, px + 14, 20, 20, 28, '#fff1c4'); g.globalAlpha = 1; }
  const gap = e * 18;
  for (const [x0, w] of [[px + 4, 20 - gap], [px + 24 + gap, 20 - gap]]) { if (w <= 0) continue; R(g, x0, 17, w, 31, '#c3cbd8'); R(g, x0, 17, w, 1, '#e3e8ef'); R(g, x0 + Math.max(0, w - 1), 17, 1, 31, '#8d96a6'); R(g, x0, 17, 1, 31, '#a8b1c0'); }
  blit(g, elevFrame, px, 11);
  R(g, px + 21, 13, 6, 2, e > 0.05 ? '#7dff9a' : '#ff9f43');
} });
// Kanban board
const kanban = sprite(80, 24, (g) => {
  R(g, 0, 0, 80, 24, '#8a6239'); R(g, 0, 0, 80, 1, '#a9794a'); R(g, 2, 2, 76, 20, '#f6f1e4');
  const cols = ['#ffd86b', '#8fd3ff', '#9cf0a8', '#ff9ec4'];
  for (let c = 0; c < 3; c++) { R(g, 3 + c * 25, 3, 24, 2, '#c9bfa8'); if (c) R(g, 2 + c * 25, 3, 1, 18, '#d9d0bb'); for (let i = 0; i < 3 - (c === 2 ? 0 : c); i++) { const col = cols[(c + i) % 4]; R(g, 5 + c * 25 + (i % 2) * 9, 7 + i * 5, 8, 4, col); R(g, 5 + c * 25 + (i % 2) * 9, 7 + i * 5, 8, 1, shade(col, 0.35)); } }
});
// framed posters on the workspace wall
const poster = (bg, fg) => sprite(14, 18, (g) => { R(g, 0, 0, 14, 18, '#3a2e2a'); R(g, 1, 1, 12, 16, bg); RR(g, 3, 4, 8, 8, 3, fg); R(g, 4, 13, 6, 1, shade(bg, -0.3)); R(g, 3, 15, 8, 1, shade(bg, -0.3)); });
const posters = [poster('#ffd86b', '#ff7b54'), poster('#9be3d4', '#3d8f47'), poster('#c9b6ff', '#6a4cd6')];
wallDecor.push({ draw: (g) => { blit(g, posters[2], 22 * TS + 1, 18); } });
// posters bought with coins (see the shop in hud.js): fixed wall slots, filled in order
const DECOR_SLOTS = [[31 * TS + 4, 152], [33 * TS + 2, 152], [23 * TS + 4, 283], [25 * TS, 283], [15 * TS + 4, 234], [10 * TS + 1, 234]];
posters.push(poster('#ff9fb8', '#ffffff'), poster('#8fd3ff', '#ffd84a'));
const boughtDecor = []; // poster style index per filled slot
// coin milestones reached (lifetime coins earned by real finished turns): small gold plaques in a 2x2 grid on the wall under the air conditioner
const awards = { count: 0 };
const AWARD_SLOTS = [[147, 27], [157, 27], [147, 34], [157, 34]];
const plaque = sprite(8, 6, (g) => { R(g, 0, 0, 8, 6, '#5a3d1e'); R(g, 1, 1, 6, 4, '#fbf3d5'); R(g, 2, 2, 3, 1, '#b9a88a'); R(g, 4, 3, 2, 2, '#ffd84a'); R(g, 5, 4, 1, 1, '#d99a1e'); }); // framed certificate with a gold seal
wallDecor.push({ draw: (g) => { for (let i = 0; i < Math.min(awards.count, AWARD_SLOTS.length); i++) blit(g, plaque, AWARD_SLOTS[i][0], AWARD_SLOTS[i][1]); } });
wallDecor.push({ draw: (g) => { boughtDecor.forEach((k, i) => { const sl = DECOR_SLOTS[i]; if (sl) blit(g, posters[k % posters.length], sl[0], sl[1]); }); } });
// TV in game room
const tv = { on: false };
const tvBody = sprite(68, 36, (g) => { g.fillStyle = '#16181f'; g.fillRect(0, 0, 68, 36); g.clearRect(2, 2, 64, 30); R(g, 0, 0, 68, 1, '#353a48'); R(g, 0, 32, 68, 4, '#0e1016'); R(g, 30, 33, 8, 1, '#3a3f4e'); });
wallDecor.push({ draw: (g, t) => {
  const px = 30 * TS + 6, sx = px + 2, sy = 13, W = 64, H = 30;
  if (tv.on) {
    const scene = Math.floor(t / 8) % (upgrades.cinema ? 4 : 3); g.save(); g.beginPath(); g.rect(sx, sy, W, H); g.clip();
    if (scene === 0) { R(g, sx, sy, W, H, '#3aa0ff'); R(g, sx, sy + 20, W, 10, '#3bb54a'); R(g, sx, sy + 20, W, 2, '#62d870'); const bx = sx + ((t * 20) % (W + 10)) - 10; R(g, bx, sy + 13 - Math.abs(Math.sin(t * 5)) * 5, 7, 7, '#ffde59'); R(g, bx + 4, sy + 14 - Math.abs(Math.sin(t * 5)) * 5, 2, 2, '#2a2420'); R(g, sx + 20, sy + 4, 10, 3, '#fff'); R(g, sx + 44, sy + 7, 8, 2, '#fff'); }
    else if (scene === 1) { R(g, sx, sy, W, H, '#1e1440'); for (let i = 0; i < 10; i++) R(g, sx + ((i * 13 + t * 30) % W), sy + 2 + ((i * 7) % 26), 1, 1, '#fff'); const yy = sy + 10 + Math.sin(t * 2) * 3; R(g, sx + 24, yy, 14, 7, '#c9d2dc'); R(g, sx + 28, yy - 2, 6, 2, '#62e6ff'); R(g, sx + 38, yy + 2, 3, 3, '#ff9f43'); }
    else if (scene === 3) { R(g, sx, sy, W, H, '#5fb4ff'); R(g, sx, sy + 14, W, 16, '#4a4f5e'); for (let i = 0; i < 6; i++) R(g, sx + ((i * 14 - t * 60) % W + W) % W, sy + 21, 6, 1, '#f4f4f4'); const cx = sx + 26 + Math.sin(t * 1.7) * 8; R(g, cx, sy + 17, 10, 5, '#e74c3c'); R(g, cx + 2, sy + 15, 5, 2, '#ff8f7a'); R(g, cx + 1, sy + 22, 2, 2, '#111'); R(g, cx + 7, sy + 22, 2, 2, '#111'); R(g, sx + 6, sy + 4, 12, 4, '#fff'); } // racing (cinema upgrade)
    else { R(g, sx, sy, W, H, '#2b7a3b'); R(g, sx + W / 2, sy, 1, H, '#e8ffe8'); const bx = sx + 6 + Math.abs(((t * 25) % 104) - 52); R(g, bx, sy + 13 + Math.sin(t * 3) * 6, 3, 3, '#fff'); R(g, sx + 4, sy + 10, 2, 8, '#fff'); R(g, sx + W - 6, sy + 12, 2, 8, '#fff'); }
    g.restore(); g.globalAlpha = 0.08; for (let yy = 0; yy < H; yy += 2) R(g, sx, sy + yy, W, 1, '#000'); g.globalAlpha = 1;
  } else { R(g, sx, sy, W, H, '#0b0d14'); R(g, sx + 4, sy + 3, 14, 1, 'rgba(255,255,255,0.08)'); R(g, sx + 3, sy + 4, 1, 8, 'rgba(255,255,255,0.06)'); }
  blit(g, tvBody, px, 11); R(g, px + 62, 44, 2, 1, tv.on ? '#7dff9a' : '#d33');
  if (upgrades.cinema) { R(g, px + 14, 48, 40, 4, '#16181f'); R(g, px + 14, 48, 40, 1, '#353a48'); for (let i = 0; i < 9; i++) R(g, px + 17 + i * 4, 50, 2, 1, tv.on && (i + Math.floor(t * 8)) % 3 ? '#62e6ff' : '#2b3040'); } // soundbar
} });
const TV_SCENE_GLOW = ['#3aa0ff', '#8a6bff', '#3bd25a', '#ff6b5a'];
// Billiard wall: cue rack, neon sign, dartboard
const cueRack = sprite(26, 21, (g) => { R(g, 0, 0, 26, 21, '#5a3520'); R(g, 1, 1, 24, 19, '#6d4228'); R(g, 1, 1, 24, 1, '#8d5934'); for (let i = 0; i < 5; i++) { R(g, 3 + i * 5, 3, 1, 16, '#e0bd82'); R(g, 3 + i * 5, 3, 1, 2, '#f4f4f4'); R(g, 3 + i * 5, 15, 1, 4, '#3a2418'); } });
wallDecor.push({ draw: (g) => blit(g, cueRack, 22 * TS + 4, 153) });
const dartboard = { darts: [], cx: 29 * TS + 8, cy: 163 };
const dartSpr = sprite(18, 18, (g) => { const rings = ['#1b1b1b', '#e5e0c8', '#c0392b', '#1b1b1b', '#2f8f4e', '#c0392b']; rings.forEach((c, i) => ELL(g, 9, 9, 9 - i * 1.5, 9 - i * 1.5, c)); R(g, 8, 8, 2, 2, '#e5e0c8'); });
wallDecor.push({ draw: (g) => {
  const cx = dartboard.cx, cy = dartboard.cy; blit(g, dartSpr, cx - 9, cy - 9);
  for (const d of dartboard.darts) { R(g, cx + d[0], cy + d[1], 1, 1, '#ffd86b'); R(g, cx + d[0] + 1, cy + d[1] + 1, 2, 1, '#5a5a5a'); }
} });
const neonBox = sprite(40, 16, (g) => { R(g, 0, 0, 40, 16, '#151927'); R(g, 1, 1, 38, 1, '#262c45'); });
wallDecor.push({ draw: (g) => blit(g, neonBox, 25 * TS + 12, 155), label: { text: '8 BALL', x: 25 * TS + 32, y: 163, color: '#ff8fc4', size: 6, glow: true } });
// Pantry upper cabinets + a wall shelf with jars
const pantryCab = sprite(64, 13, (g) => {
  R(g, 0, 0, 64, 13, '#f1eadb'); R(g, 0, 0, 64, 1, '#ffffff'); R(g, 0, 12, 64, 1, '#bfb39a');
  for (let i = 0; i < 4; i++) { R(g, i * 16, 0, 1, 13, '#cdbfa3'); R(g, i * 16 + 2, 2, 12, 8, '#e8dfcc'); R(g, i * 16 + (i % 2 ? 3 : 12), 6, 1, 2, '#8a7f6a'); }
});
wallDecor.push({ draw: (g) => blit(g, pantryCab, 1 * TS, 234) });
// Whiteboard
const whiteboard = { strokes: [], clearAt: 0, tx: 17, w: 64 };
const wbFrame = sprite(64, 20, (g) => { g.fillStyle = '#b9c0cc'; g.fillRect(0, 0, 64, 20); g.clearRect(1, 1, 62, 17); R(g, 0, 18, 64, 2, '#8c94a3'); R(g, 6, 18, 6, 1, '#e74c3c'); R(g, 14, 18, 6, 1, '#2a5bd7'); });
wallDecor.push({ draw: (g) => {
  const px = 17 * TS, py = 234; R(g, px + 1, py + 1, 62, 17, '#fbfcff');
  g.save(); g.beginPath(); g.rect(px + 1, py + 1, 62, 17); g.clip();
  for (const s of whiteboard.strokes) R(g, px + Math.round(s[0]), py + Math.round(s[1] * 0.75), Math.max(1, Math.round(s[2])), 1, s[4]);
  g.restore(); blit(g, wbFrame, px, py);
} });
// Meeting room screen with a chart
const meetScreen = sprite(28, 18, (g) => { g.fillStyle = '#11131c'; g.fillRect(0, 0, 28, 18); g.clearRect(1, 1, 26, 14); R(g, 0, 15, 28, 3, '#1c1f2a'); });
// Charging bay wall panels
const DOCK_X = [27, 29, 31, 33];
const dockPanel = sprite(12, 21, (g) => { R(g, 0, 0, 12, 21, '#2f3443'); R(g, 1, 1, 10, 19, '#3d4456'); R(g, 1, 1, 10, 1, '#55607a'); R(g, 5, 14, 2, 5, '#ffd84a'); R(g, 4, 16, 4, 1, '#ffd84a'); });
wallDecor.push({ draw: (g, t) => {
  for (const x of DOCK_X) {
    const px = x * TS + 2, py = 281; const occ = spots.find((s) => s.kind === 'charge' && s.ax === x)?.occupant;
    blit(g, dockPanel, px, py); R(g, px + 3, py + 3, 6, 9, occ ? '#123a22' : '#1a1f2c');
    const lv = occ ? Math.floor(((t * 0.8) % 1) * 4) + 1 : 0;
    for (let i = 0; i < 4; i++) R(g, px + 4, py + 10 - i * 2, 4, 1, i < lv ? '#7dff9a' : '#2a3140');
  }
} });
// wall-mounted AC units (like a real office)
const acUnit = sprite(22, 8, (g) => { R(g, 0, 0, 22, 8, '#eef0f3'); R(g, 0, 0, 22, 1, '#ffffff'); R(g, 1, 5, 20, 2, '#c4c9d2'); for (let i = 2; i < 20; i += 2) R(g, i, 6, 1, 1, '#9aa1ad'); R(g, 18, 2, 2, 1, '#7dff9a'); });
wallDecor.push({ draw: (g) => { blit(g, acUnit, 9 * TS - 3, 12); } });

// ============================================================================
//  FURNITURE PLACEMENT
// ============================================================================
// ---- Workspace pods ----
const POD_X = [2, 11], POD_Y = [5, 10];
const mugColors = ['#e74c3c', '#3498db', '#f1c40f', '#9b59b6', '#1abc9c', '#e67e22'];
const notes = ['#ffe066', '#ff9ec4', '#8fd3ff', null, '#9cf0a8'];
function addPod(bx, dy) {
  const pod = { x: bx, y: dy, desks: [], project: null };
  for (let i = 0; i < 4; i++) {
    const x = bx + i * 2;
    const k = tileHash(x, dy);
    const img = SPR.desk(mugColors[k % mugColors.length], k % 4, notes[(k >> 4) % notes.length]);
    const d = { x, y: dy, pod, occupant: null, seatX: x * TS + 16, seatY: (dy + 1) * TS + 9, screen: 'off', robot: null };
    const o = { sortY: dy * TS + 15, draw: (g, t) => { blit(g, img, x * TS, dy * TS - 18); drawScreen(g, d, x * TS + 10, dy * TS - 13, t); } };
    objects.push(o); solid(x, dy, 2, 1); shadows.push([x * TS, (dy + 1) * TS + 1, 32]);
    // chair (seat behind robot, backrest in front)
    objects.push({ sortY: d.seatY - 4, draw: (g) => blit(g, SPR.chair, d.seatX - 7, d.seatY - 13) });
    objects.push({ sortY: d.seatY + 2, draw: (g) => { blit(g, SPR.chairBack, d.seatX - 7, d.seatY - (d.occupant && d.occupant.state === 'work' ? 7 : 13)); } });
    d.ax = x + (i % 2); d.ay = dy + 1;
    pod.desks.push(d); desks.push(d);
  }
  pods.push(pod); return pod;
}
for (const dy of POD_Y) for (const bx of POD_X) addPod(bx, dy);

// 12×9 CRT screen, chunky pixels
function drawScreen(g, d, sx, sy, t) {
  const W = 12, H = 9; const mode = d.screen; const seed = tileHash(d.x, d.y);
  if (mode === 'off') { R(g, sx + 1, sy + 1, 3, 1, 'rgba(255,255,255,0.07)'); return; }
  g.save(); g.beginPath(); g.rect(sx, sy, W, H); g.clip();
  const lines = (bg, palette, speed, indent = true) => {
    R(g, sx, sy, W, H, bg); const off = Math.floor(t * speed);
    for (let i = 0; i < 4; i++) {
      const k = tileHash(seed, i + off); let xx = sx + 1 + (indent ? k % 3 : 0);
      for (let w = 0; w < 1 + (k >> 4) % 3 && xx < sx + W - 1; w++) { const len = 1 + ((k >> (6 + w * 3)) % 4); R(g, xx, sy + 1 + i * 2, Math.min(len, sx + W - 1 - xx), 1, palette[(k >> (9 + w)) % palette.length]); xx += len + 1; }
    }
  };
  switch (mode) {
    case 'code': lines('#1b2033', ['#ff79c6', '#8be9fd', '#f1fa8c', '#bd93f9', '#c9d2dc', '#50fa7b'], 4); if (Math.floor(t * 3) % 2) R(g, sx + 2 + (Math.floor(t * 8) % 7), sy + 7, 1, 1, '#fff'); break;
    case 'term': lines('#07120b', ['#7dff9a', '#4fcf6f', '#c9ffd5'], 7, false); if (Math.floor(t * 3) % 2) R(g, sx + 1, sy + 7, 2, 1, '#7dff9a'); break;
    case 'read': lines('#eef1f7', ['#6d7586', '#9aa3b5', '#4a7fd0'], 10, false); R(g, sx + W - 1, sy + Math.floor((t * 5) % (H - 2)), 1, 2, '#9aa3b5'); break;
    case 'web': R(g, sx, sy, W, H, '#ffffff'); R(g, sx, sy, W, 1, '#dfe4ec'); R(g, sx + 1, sy, 1, 1, '#ff5f57'); R(g, sx + 2, sy, 1, 1, '#febc2e'); R(g, sx + 1, sy + 2, 5, 4, '#b9cff2'); for (let i = 0; i < 3; i++) R(g, sx + 7, sy + 2 + i * 2, 2 + ((seed + i + Math.floor(t * 2)) % 3), 1, '#a6adbb'); R(g, sx + 1, sy + 7, 9, 1, '#c9cfd9'); break;
    case 'agent': R(g, sx, sy, W, H, '#181b2e'); for (let i = 0; i < 6; i++) { const on = (Math.floor(t * 3) + i) % 5 !== 0; R(g, sx + 1 + (i % 3) * 4, sy + 1 + ((i / 3) | 0) * 4, 3, 3, on ? '#bd93f9' : '#2b2f45'); if (on) R(g, sx + 1 + (i % 3) * 4, sy + 1 + ((i / 3) | 0) * 4, 3, 1, '#e3d1ff'); } break;
    case 'todo': R(g, sx, sy, W, H, '#fffbea'); for (let i = 0; i < 4; i++) { const done = i < (Math.floor(t) % 5); R(g, sx + 1, sy + 1 + i * 2, 1, 1, done ? '#2fa84f' : '#cfc6a8'); R(g, sx + 3, sy + 1 + i * 2, 4 + (i * 3) % 5, 1, done ? '#cfc6a8' : '#6b6656'); } break;
    case 'think': { R(g, sx, sy, W, H, '#151a2c'); for (let i = 0; i < 8; i++) { const a = i * 0.785; const on = (Math.floor(t * 8) % 8) === i; R(g, Math.round(sx + 5.5 + Math.cos(a) * 3), Math.round(sy + 4 + Math.sin(a) * 3), 1, 1, on ? '#62e6ff' : '#34405e'); } break; }
    case 'chat': lines('#1f2234', ['#e8d5b5', '#d9c3a0'], 3, false); R(g, sx + 1, sy + 7, 10, 1, '#3a3f5c'); break;
    case 'wait': { R(g, sx, sy, W, H, Math.floor(t * 2) % 2 ? '#4a2c10' : '#2a1a0c'); R(g, sx + 5, sy + 1, 2, 5, '#ffb347'); R(g, sx + 5, sy + 7, 2, 1, '#ffb347'); break; }
    case 'done': R(g, sx, sy, W, H, '#0f3320'); [[3, 4], [4, 5], [5, 6], [6, 5], [7, 4], [8, 3]].forEach(([a, b]) => R(g, sx + a, sy + b, 1, 1, '#7dff9a')); break;
    case 'idle': { R(g, sx, sy, W, H, '#1c2a5c'); R(g, sx, sy + 5, W, 4, '#2a2160'); const k = t * 0.7; R(g, sx + Math.round(1 + Math.abs(((k * 6) % 18) - 9)), sy + Math.round(1 + Math.abs(((k * 4) % 12) - 6)), 2, 2, '#62e6ff'); break; }
  }
  g.globalAlpha = 0.1; for (let yy = 0; yy < H; yy += 2) R(g, sx, sy + yy, W, 1, '#000'); g.globalAlpha = 0.12; R(g, sx + W - 4, sy, 3, 1, '#fff'); R(g, sx + W - 3, sy + 1, 2, 1, '#fff'); g.globalAlpha = 1;
  g.restore();
}

// ---- Workspace extras ----
addPlant(20, 3, 1); addPlant(1, 13, 2); addPlant(10, 13, 0); addPlant(20, 9, 2);
// water cooler
addStatic(1, 3, 1, 1, sprite(14, 28, (g) => {
  RR(g, 2, 0, 10, 10, 2, '#8fd0ff'); R(g, 3, 1, 3, 8, '#c8ecff'); R(g, 4, 0, 6, 1, '#d9f2ff');
  R(g, 1, 10, 12, 18, '#e8ecf2'); R(g, 1, 10, 12, 1, '#ffffff'); R(g, 10, 11, 3, 17, '#c9cfd9');
  R(g, 3, 14, 2, 2, '#e74c3c'); R(g, 7, 14, 2, 2, '#3498db'); R(g, 3, 18, 8, 3, '#b9c0cc'); R(g, 1, 27, 12, 1, '#a0a7b4');
}), { dx: 1 });
addSpot('water', 1, 4, { face: 'up' }); addSpot('water', 2, 4, { face: 'left', px: 2 * TS + 6 });
// printer
const printer = { busy: 0 };
addStatic(19, 7, 2, 1, sprite(28, 20, (g) => {
  R(g, 0, 4, 28, 16, '#dde2ea'); R(g, 0, 4, 28, 1, '#f6f8fb'); R(g, 23, 5, 5, 15, '#c3c9d4');
  R(g, 3, 0, 22, 5, '#c3c9d4'); R(g, 3, 0, 22, 1, '#e3e7ee'); R(g, 4, 8, 18, 2, '#2b303f'); R(g, 19, 13, 6, 4, '#2b303f'); R(g, 20, 14, 1, 1, '#7dff9a'); R(g, 22, 14, 1, 1, '#ffb347');
  R(g, 0, 19, 28, 1, '#9aa3b5');
}), { dx: 2 });
addDynamic(7 * TS + 17, (g, t) => { if (printer.busy > 0) { const k = Math.floor(t * 6) % 6; R(g, 19 * TS + 8, 7 * TS + 9 + k, 12, 6 - k, '#ffffff'); R(g, 19 * TS + 9, 7 * TS + 10 + k, 6, 1, '#b9c0cc'); } });
addSpot('print', 19, 8, { face: 'up', px: 20 * TS });
// filing cabinets
// window gazing
addSpot('window', 3, 3, { face: 'up' }); addSpot('window', 7, 3, { face: 'up' });

// ---- Game room ----
const arcades = [];
[23, 25, 27, 29].forEach((x, i) => {
  const a = { x, i, busy: false, hue: [190, 300, 45, 120][i] };
  arcades.push(a);
  const c = ['#2a5bd7', '#c0392b', '#8e44ad', '#16a085'][i];
  const body = sprite(16, 34, (g) => {
    R(g, 1, 4, 14, 30, c); R(g, 1, 4, 2, 30, shade(c, 0.2)); R(g, 13, 4, 2, 30, shade(c, -0.25));
    R(g, 0, 0, 16, 5, shade(c, -0.15)); R(g, 1, 1, 14, 3, '#ffd84a'); R(g, 3, 2, 10, 1, '#fff2b0');
    g.clearRect(3, 6, 10, 9); R(g, 2, 5, 12, 1, '#0b0d14'); R(g, 2, 15, 12, 1, '#0b0d14'); R(g, 2, 6, 1, 9, '#0b0d14'); R(g, 13, 6, 1, 9, '#0b0d14');
    R(g, 0, 17, 16, 5, shade(c, -0.3)); R(g, 0, 17, 16, 1, shade(c, 0.1)); R(g, 3, 18, 2, 2, '#2b303f'); R(g, 3, 17, 2, 1, '#e74c3c'); R(g, 8, 19, 1, 1, '#f1c40f'); R(g, 10, 19, 1, 1, '#2ecc71'); R(g, 12, 19, 1, 1, '#3498db');
    R(g, 3, 24, 10, 8, shade(c, -0.12)); R(g, 6, 27, 4, 2, '#0b0d14'); R(g, 7, 27, 2, 1, '#ffb347'); R(g, 1, 33, 14, 1, shade(c, -0.5));
  });
  addDynamic(4 * TS - 1, (g, t) => {
    const px = x * TS, py = 4 * TS - 34, sx = px + 3, sy = py + 6;
    if (a.busy) {
      R(g, sx, sy, 10, 9, `hsl(${a.hue},55%,14%)`); const k = Math.floor(t * 6);
      R(g, sx + (k % 8), sy + 6, 2, 2, '#fff'); R(g, sx + ((k * 3) % 9), sy + 1 + (k % 3), 1, 1, `hsl(${a.hue},90%,65%)`); R(g, sx + ((k * 5 + 4) % 9), sy + 2, 1, 1, '#ffd84a'); R(g, sx, sy + 8, 10, 1, `hsl(${a.hue},60%,35%)`);
    } else { R(g, sx, sy, 10, 9, '#141a2c'); if (Math.floor(t * 1.5 + i) % 2) { R(g, sx + 2, sy + 3, 6, 1, `hsl(${a.hue},80%,60%)`); R(g, sx + 3, sy + 5, 4, 1, `hsl(${a.hue},80%,45%)`); } }
    blit(g, body, px, py);
  });
  solid(x, 3); shadows.push([x * TS, 4 * TS, 16]);
  addSpot('arcade', x, 4, { face: 'up', obj: a });
});
// couch facing the TV
const tvCouchColor = '#2f7f9e';
const tvSeat = SPR.sofaUpSeat(4, tvCouchColor), tvBack = SPR.sofaUpBack(4, tvCouchColor);
addDynamic(6 * TS + 2, (g) => blit(g, tvSeat, 30 * TS, 6 * TS - 2));
addDynamic(6 * TS + 14, (g) => blit(g, tvBack, 30 * TS, 6 * TS + 4));
solid(30, 6, 4, 1);
for (let x = 30; x <= 33; x++) addSpot('tv', x, 7, { px: x * TS + 8, py: 6 * TS + 10, face: 'up', sit: true, item: 'controller' });
addStatic(30, 4, 4, 1, SPR.rug(4, 1, '#6c4fa3', '#8e72c7'), { solid: false, sortY: 0 });
// ping pong
const pingpong = { players: [] };
addStatic(23, 5, 6, 2, sprite(96, 34, (g) => {
  R(g, 0, 2, 96, 27, '#2f6fbf'); R(g, 0, 2, 96, 1, '#ffffff'); R(g, 0, 28, 96, 1, '#ffffff'); R(g, 0, 2, 1, 27, '#ffffff'); R(g, 95, 2, 1, 27, '#ffffff'); R(g, 1, 15, 94, 1, '#d6e6ff');
  R(g, 2, 4, 30, 1, 'rgba(255,255,255,0.15)');
  R(g, 47, 0, 2, 30, '#f0f0f0'); R(g, 46, 0, 4, 1, '#aab0b8'); for (let y = 2; y < 29; y += 2) R(g, 47, y, 2, 1, '#c9ced6');
  R(g, 0, 29, 96, 3, '#1f4f8a'); R(g, 3, 32, 3, 2, '#2b303f'); R(g, 90, 32, 3, 2, '#2b303f'); R(g, 46, 32, 4, 2, '#2b303f');
}), { dy: 2 });
addDynamic(7 * TS, (g, t) => {
  const [l, r] = pingpong.players; if (!l || !r) return; // the ball only flies with a player on each side
  const p = (t * 0.9) % 2; const u = p < 1 ? p : 2 - p; const x0 = 23 * TS + 2, x1 = 29 * TS - 2;
  const bx = x0 + (x1 - x0) * u, by = 5 * TS + 10 - Math.abs(Math.sin(u * Math.PI * 2)) * 9;
  R(g, bx, 5 * TS + 19, 2, 1, 'rgba(0,0,0,0.3)'); R(g, bx, by, 2, 2, '#ffffff'); R(g, bx, by + 1, 2, 1, '#ffb347');
});
const ppL = addSpot('pingpong', 22, 5, { px: 22 * TS + 8, py: 6 * TS + 4, face: 'right', item: 'paddle' });
const ppR = addSpot('pingpong', 29, 5, { px: 29 * TS + 8, py: 6 * TS + 4, face: 'left', item: 'paddle' });
// foosball
addStatic(24, 8, 3, 1, sprite(48, 22, (g) => {
  R(g, 0, 2, 48, 16, '#7a4a2c'); R(g, 0, 2, 48, 1, '#a86d42'); R(g, 3, 4, 42, 11, '#2c8a46'); R(g, 3, 9, 42, 1, '#3aa35a'); R(g, 23, 4, 1, 11, '#d6f0dd');
  for (let i = 0; i < 4; i++) { R(g, 8 + i * 10, 0, 1, 20, '#c9ced6'); R(g, 8 + i * 10, 0, 1, 1, '#ffffff'); R(g, 7 + i * 10, 5 + (i % 2) * 3, 3, 3, i < 2 ? '#e74c3c' : '#3498db'); R(g, 7 + i * 10, 11 - (i % 2) * 2, 3, 2, i < 2 ? '#e74c3c' : '#3498db'); }
  R(g, 0, 16, 48, 2, '#55321e'); R(g, 3, 18, 3, 4, '#3a2a20'); R(g, 42, 18, 3, 4, '#3a2a20');
}));
addSpot('foosball', 23, 8, { face: 'right' }); addSpot('foosball', 27, 8, { face: 'left' });
// beanbags
addStatic(34, 4, 1, 1, SPR.beanbag('#e67e22'), { solid: false, sortY: 4 * TS + 2 });
addStatic(34, 8, 1, 1, SPR.beanbag('#9b59b6'), { solid: false, sortY: 8 * TS + 2 });
addSpot('chill', 33, 4, { px: 34 * TS + 8, py: 4 * TS + 11, face: 'down', sit: true, item: 'handheld' });
addSpot('chill', 33, 8, { px: 34 * TS + 8, py: 8 * TS + 11, face: 'down', sit: true, item: 'handheld' });
addPlant(34, 6, 1);

// ---- Billiard room ----
const pool = { balls: [], active: false, lastShot: 0 };
const POOL = { x: 25 * TS, y: 12 * TS, w: 6 * TS, h: 3 * TS };
(function initBalls() {
  const cols = ['#ffffff', '#f1c40f', '#2a5bd7', '#e74c3c', '#7d3c98', '#e67e22', '#1e8449', '#111111', '#922b21'];
  cols.forEach((c, i) => pool.balls.push({ x: i === 0 ? 20 : 60 + (i % 3) * 4, y: 22 + ((i * 7) % 12) - 4, vx: 0, vy: 0, c }));
})();
addStatic(25, 12, 6, 3, sprite(96, 54, (g) => {
  R(g, 0, 0, 96, 50, '#6b3a22'); R(g, 0, 0, 96, 1, '#9c5e36'); R(g, 0, 1, 96, 1, '#8a4f2d'); R(g, 0, 46, 96, 4, '#55301c');
  R(g, 5, 5, 86, 40, '#2a8f55'); R(g, 5, 5, 86, 2, '#1f7343'); R(g, 5, 5, 2, 40, '#23804b');
  g.globalAlpha = 0.25; ELL(g, 48, 25, 30, 14, '#5bd08a'); g.globalAlpha = 1;
  [[3, 3], [46, 2], [89, 3], [3, 42], [46, 43], [89, 42]].forEach(([x, y]) => { R(g, x, y, 4, 4, '#0b0b0b'); R(g, x, y, 4, 1, '#3a2a20'); });
  for (let i = 0; i < 3; i++) { R(g, 20 + i * 28, 2, 2, 1, '#f0dfb5'); R(g, 20 + i * 28, 47, 2, 1, '#f0dfb5'); }
  R(g, 0, 50, 96, 2, '#3e1f10'); R(g, 3, 52, 6, 2, '#2a150b'); R(g, 87, 52, 6, 2, '#2a150b');
}), { dy: 2 });
addDynamic(15 * TS, (g, t, dt) => {
  if (pool.active && t - pool.lastShot > 4) {
    pool.lastShot = t; const cue = pool.balls[0]; const target = pick(pool.balls.slice(1));
    const a = Math.atan2(target.y - cue.y, target.x - cue.x); cue.vx = Math.cos(a) * 90; cue.vy = Math.sin(a) * 90;
  }
  const minX = 7, maxX = 88, minY = 7, maxY = 43;
  for (const b of pool.balls) {
    b.x += b.vx * dt; b.y += b.vy * dt; b.vx *= Math.pow(0.35, dt); b.vy *= Math.pow(0.35, dt);
    if (b.x < minX || b.x > maxX) { b.vx *= -1; b.x = Math.max(minX, Math.min(maxX, b.x)); }
    if (b.y < minY || b.y > maxY) { b.vy *= -1; b.y = Math.max(minY, Math.min(maxY, b.y)); }
  }
  for (let i = 0; i < pool.balls.length; i++) for (let j = i + 1; j < pool.balls.length; j++) {
    const a = pool.balls[i], b = pool.balls[j]; const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
    if (d < 3 && d > 0) { const nx = dx / d, ny = dy / d; const p = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny; if (p > 0) { a.vx -= p * nx; a.vy -= p * ny; b.vx += p * nx; b.vy += p * ny; } const o = (3 - d) / 2; a.x -= nx * o; a.y -= ny * o; b.x += nx * o; b.y += ny * o; }
  }
  for (const b of pool.balls) { const bx = POOL.x + b.x, by = POOL.y + 2 + b.y; R(g, bx, by + 2, 3, 1, 'rgba(0,0,0,0.3)'); R(g, bx, by, 3, 3, b.c); R(g, bx, by, 1, 1, 'rgba(255,255,255,0.7)'); }
});
addSpot('pool', 24, 13, { px: 24 * TS + 6, face: 'right', item: 'cue' });
addSpot('pool', 31, 13, { px: 31 * TS + 10, face: 'left', item: 'cue' });
addSpot('pool', 27, 11, { py: 11 * TS + 10, face: 'down', item: 'cue' });
addSpot('pool', 28, 15, { py: 15 * TS + 12, face: 'up', item: 'cue' });
// dart spot
addSpot('darts', 29, 11, { face: 'up', item: 'dart' });
// bar
addStatic(33, 11, 2, 6, sprite(32, 100, (g) => {
  R(g, 0, 4, 32, 96, '#6d4228'); R(g, 0, 4, 7, 96, '#8f5a36'); R(g, 0, 4, 7, 1, '#b07a4a'); R(g, 7, 4, 1, 96, '#3e2416');
  for (let i = 0; i < 8; i++) { const c = ['#2ecc71', '#e67e22', '#9b59b6', '#3498db'][i % 4]; const bx = 13 + (i % 2) * 9; R(g, bx, 8 + i * 11, 4, 7, c); R(g, bx, 8 + i * 11, 1, 6, shade(c, 0.4)); R(g, bx + 1, 5 + i * 11, 2, 3, '#e6e0d0'); }
  R(g, 0, 98, 32, 2, '#3e2416');
}));
[12, 14, 16].forEach((y) => { addStatic(32, y, 1, 1, SPR.stool, { solid: false, sortY: y * TS + 5, dx: 2 }); addSpot('drink', 32, y, { px: 32 * TS + 10, py: y * TS + 11, face: 'right', sit: true, item: 'mug' }); });
// armchairs + side table
addStatic(22, 15, 1, 1, SPR.armchair('#8e3b46'), { dx: -1, sortY: 15 * TS + 2 }); addStatic(24, 15, 1, 1, SPR.armchair('#8e3b46'), { dx: -1, sortY: 15 * TS + 2 });
addStatic(23, 15, 1, 1, sprite(12, 14, (g) => { R(g, 0, 2, 12, 5, '#5a3520'); R(g, 0, 2, 12, 1, '#7a5034'); R(g, 5, 7, 2, 6, '#3e2416'); R(g, 3, 12, 6, 1, '#3e2416'); R(g, 3, 0, 3, 3, '#f0e6d0'); }), { dx: 2 });
addSpot('drink', 22, 16, { px: 22 * TS + 8, py: 15 * TS + 10, face: 'down', sit: true, item: 'mug' });
addSpot('read', 24, 16, { px: 24 * TS + 8, py: 15 * TS + 10, face: 'down', sit: true, item: 'book' });
// jukebox
const jukebox = { on: false };
const jukeBody = sprite(16, 30, (g) => {
  ELL(g, 8, 8, 8, 8, '#b0457f'); R(g, 0, 8, 16, 22, '#7a2d5a'); R(g, 0, 8, 2, 22, '#93396d'); R(g, 14, 8, 2, 22, '#5e2145');
  ELL(g, 8, 8, 6, 6, '#f6d365'); ELL(g, 8, 8, 4, 4, '#ffe9a6'); R(g, 3, 14, 10, 1, '#3a1430'); R(g, 2, 27, 12, 3, '#4a1a3a');
});
addDynamic(12 * TS - 1, (g, t) => {
  const px = 23 * TS, py = 12 * TS - 30; blit(g, jukeBody, px, py);
  for (let i = 0; i < 4; i++) R(g, px + 2 + i * 3, py + 16, 2, 9, jukebox.on ? `hsl(${(t * 120 + i * 60) % 360},90%,62%)` : '#5a2042');
  if (jukebox.on) R(g, px + 7, py + 5 + Math.round(Math.sin(t * 6)), 2, 2, '#ffffff');
});
solid(23, 11); shadows.push([23 * TS, 12 * TS, 16]);
addSpot('dance', 23, 12, { face: 'down' }); addSpot('dance', 24, 12, { face: 'down', weight: 0.6 });
addPlant(30, 16, 1); addPlant(26, 16, 2);

// ---- Charging bay ----
const dockPad = sprite(16, 16, (g) => { R(g, 1, 3, 14, 11, '#2b303f'); R(g, 2, 4, 12, 9, '#3a4152'); R(g, 3, 5, 10, 7, '#ffd84a'); R(g, 4, 6, 8, 5, '#3a4152'); R(g, 8, 6, 2, 2, '#ffd84a'); R(g, 7, 8, 2, 1, '#ffd84a'); R(g, 6, 9, 2, 2, '#ffd84a'); });
for (const x of DOCK_X) {
  addStatic(x, 19, 1, 1, dockPad, { solid: false, sortY: 0 });
  addSpot('charge', x, 19, { px: x * TS + 8, py: 19 * TS + 11, face: 'down', weight: 1.3 });
}
addStatic(26, 20, 9, 1, sprite(9 * 16, 4, (g) => { for (let i = 0; i < 9 * 16; i += 8) { R(g, i, 0, 4, 4, '#f2c33a'); R(g, i + 4, 0, 4, 4, '#2b2733'); } }, { outline: false }), { solid: false, sortY: 0, dy: -12 });
// workbench
addStatic(24, 22, 6, 1, sprite(96, 30, (g) => {
  R(g, 0, 8, 96, 8, '#9aa3b4'); R(g, 0, 8, 96, 1, '#c3cad6'); R(g, 0, 16, 96, 12, '#5f6674'); R(g, 0, 16, 96, 1, '#4b515d'); R(g, 2, 28, 4, 2, '#3a404d'); R(g, 90, 28, 4, 2, '#3a404d');
  for (let i = 0; i < 4; i++) { R(g, 6 + i * 22, 19, 14, 6, '#727a88'); R(g, 6 + i * 22, 19, 14, 1, '#8a92a0'); R(g, 11 + i * 22, 21, 4, 1, '#3a404d'); }
  R(g, 8, 2, 12, 7, '#cfd6df'); R(g, 10, 4, 3, 2, '#62e6ff'); R(g, 30, 4, 10, 5, '#e74c3c'); R(g, 31, 2, 8, 2, '#c0392b');
  R(g, 55, 4, 2, 5, '#c0c6d0'); R(g, 60, 2, 2, 7, '#c0c6d0'); R(g, 70, 3, 14, 6, '#2b303f'); R(g, 72, 4, 4, 3, '#7dff9a'); R(g, 86, 5, 6, 4, '#ffd84a');
}));
addSpot('tinker', 25, 23, { face: 'up', item: 'wrench' }); addSpot('tinker', 28, 23, { face: 'up', item: 'wrench' });
// oil dispenser
addStatic(22, 23, 1, 1, sprite(16, 30, (g) => { R(g, 1, 0, 14, 30, '#2f3443'); R(g, 1, 0, 14, 1, '#4b5266'); R(g, 2, 2, 12, 8, '#e67e22'); R(g, 3, 4, 10, 4, '#1d2131'); R(g, 4, 5, 5, 1, '#ffd08a'); R(g, 5, 13, 6, 3, '#9aa3b5'); R(g, 7, 16, 2, 4, '#9aa3b5'); R(g, 4, 22, 8, 2, '#1d2131'); }));
addSpot('oil', 22, 24, { face: 'up', item: 'oilcan' });
// server racks
const racks = [];
const rackBody = sprite(15, 34, (g) => { R(g, 0, 0, 15, 34, '#1d2131'); R(g, 1, 1, 13, 32, '#2b303f'); R(g, 1, 1, 13, 1, '#454c60'); for (let i = 0; i < 7; i++) { R(g, 2, 3 + i * 4, 11, 3, '#3a4152'); R(g, 2, 3 + i * 4, 11, 1, '#4b5468'); } });
for (let x = 31; x <= 33; x += 2) {
  racks.push(x);
  addDynamic(25 * TS - 1, (g, t) => {
    const px = x * TS, py = 25 * TS - 34; blit(g, rackBody, px, py);
    for (let i = 0; i < 7; i++) { const on = (tileHash(x, i) + Math.floor(t * (2 + (i % 3)))) % 3 !== 0; R(g, px + 10, py + 4 + i * 4, 1, 1, on ? (i % 3 ? '#7dff9a' : '#62e6ff') : '#1d2131'); R(g, px + 12, py + 4 + i * 4, 1, 1, (Math.floor(t * 5) + i + x) % 4 ? '#2b303f' : '#ffb347'); }
  });
  solid(x, 24);
}
addSpot('inspect', 32, 23, { face: 'up' }); addSpot('inspect', 34, 23, { face: 'up' });

// ---- Pantry ----
const pantry = { coffee: 0, fridgeOpen: false, microwave: 0 };
addStatic(1, 16, 4, 1, sprite(64, 24, (g) => {
  R(g, 0, 0, 64, 7, '#d9dce2'); R(g, 0, 0, 64, 1, '#f3f4f7'); R(g, 0, 6, 64, 1, '#b9bec8');
  R(g, 0, 7, 64, 17, '#f1eadb'); R(g, 0, 7, 64, 1, '#ffffff'); for (let i = 0; i < 4; i++) { R(g, i * 16, 7, 1, 17, '#cdbfa3'); R(g, i * 16 + 2, 9, 12, 12, '#e8dfcc'); R(g, i * 16 + 7, 12, 2, 2, '#8a7f6a'); } R(g, 0, 23, 64, 1, '#a99f88');
  R(g, 25, 1, 14, 5, '#9aa3b5'); R(g, 26, 2, 12, 3, '#6f7888'); R(g, 31, -1, 2, 3, '#c0c6d0'); R(g, 30, -1, 4, 1, '#c0c6d0');
}));
const coffeeBody = sprite(16, 20, (g) => { R(g, 0, 0, 16, 20, '#2b303f'); R(g, 0, 0, 16, 1, '#4b5266'); R(g, 1, 1, 14, 5, '#3a4152'); R(g, 3, 2, 6, 2, '#62e6ff'); R(g, 4, 8, 8, 7, '#141926'); R(g, 3, 16, 10, 2, '#1d2131'); });
const microBody = sprite(22, 13, (g) => { R(g, 0, 0, 22, 13, '#c9cfd9'); R(g, 0, 0, 22, 1, '#e8ecf2'); R(g, 17, 3, 3, 1, '#2b303f'); R(g, 17, 6, 3, 3, '#7d8596'); R(g, 0, 12, 22, 1, '#9aa3b5'); });
// bought in the coin shop: chrome espresso machine with a gold trim and a pressure gauge
const upgrades = { espresso: false, cinema: false };
const espressoBody = sprite(16, 20, (g) => { R(g, 0, 0, 16, 20, '#8d96a8'); R(g, 0, 0, 16, 1, '#ffd84a'); R(g, 0, 1, 1, 19, '#c3cad8'); R(g, 15, 1, 1, 19, '#5b6275'); R(g, 1, 1, 14, 5, '#b8c0cf'); R(g, 1, 6, 14, 1, '#ffd84a');
  R(g, 2, 2, 4, 3, '#2b303f'); R(g, 3, 3, 2, 1, '#e6ebf5'); R(g, 4, 3, 1, 1, '#e74c3c'); R(g, 10, 2, 4, 3, '#62e6ff'); R(g, 4, 8, 8, 7, '#141926'); R(g, 6, 7, 4, 2, '#5b6275'); R(g, 2, 16, 12, 2, '#5b6275'); R(g, 2, 16, 12, 1, '#c3cad8'); });
addDynamic(16 * TS + 8, (g, t) => { // coffee machine + microwave
  const px = 1 * TS + 6, py = 16 * TS - 14; blit(g, upgrades.espresso ? espressoBody : coffeeBody, px, py);
  if (upgrades.espresso) for (const cx of [px + 2, px + 10]) { R(g, cx, py - 3, 4, 3, '#f4f4f4'); R(g, cx, py - 3, 4, 1, '#ffffff'); R(g, cx + 4, py - 2, 1, 1, '#c3cad8'); } // cups warming on top
  R(g, px + 6, py + 13, 4, 3, '#f4f4f4'); R(g, px + 12, py + 2, 2, 2, pantry.coffee > 0 ? '#7dff9a' : '#e74c3c');
  if (pantry.coffee > 0) { for (let i = 0; i < 3; i++) { const k = (t * 1.5 + i * 0.33) % 1; R(g, px + 7 + Math.sin(k * 6 + i) * 2, py + 10 - k * 14, 1, 1, `rgba(255,255,255,${0.7 - k * 0.7})`); } R(g, px + 7, py + 9, 1, 4, '#6b3e1f'); }
  const mx = 1 * TS + 42, my = 16 * TS - 12; blit(g, microBody, mx, my);
  R(g, mx + 2, my + 2, 13, 9, pantry.microwave > 0 ? '#ffcf6b' : '#2b303f'); R(g, mx + 2, my + 2, 13, 1, 'rgba(255,255,255,0.2)');
  if (pantry.microwave > 0) R(g, mx + 6 + Math.round(Math.sin(t * 4) * 3), my + 7, 5, 2, '#e8a04c');
});
addSpot('coffee', 2, 17, { face: 'up', item: 'mug' }); addSpot('wash', 3, 17, { face: 'up' }); addSpot('microwave', 4, 17, { face: 'up' });
// fridge
const fridgeBody = sprite(32, 40, (g) => {
  R(g, 0, 0, 32, 40, '#e3e8ef'); R(g, 0, 0, 32, 1, '#ffffff'); R(g, 0, 14, 32, 1, '#aeb6c4'); R(g, 28, 0, 4, 40, '#c3cad6'); R(g, 0, 39, 32, 1, '#9aa3b5');
  R(g, 25, 4, 2, 7, '#8a93a6'); R(g, 25, 18, 2, 12, '#8a93a6'); R(g, 4, 19, 6, 5, '#ffd86b'); R(g, 12, 21, 5, 4, '#9cf0a8'); R(g, 6, 5, 4, 4, '#ff9ec4');
});
addDynamic(19 * TS - 1, (g) => {
  const px = 5 * TS, py = 19 * TS - 40; blit(g, fridgeBody, px, py);
  if (pantry.fridgeOpen) {
    frameOut(g, px + 2, py + 16, 22, 22); R(g, px + 2, py + 16, 22, 22, '#f8fbff'); R(g, px + 3, py + 22, 20, 1, '#c9d2dc'); R(g, px + 3, py + 30, 20, 1, '#c9d2dc');
    R(g, px + 5, py + 17, 4, 5, '#e74c3c'); R(g, px + 12, py + 18, 3, 4, '#2ecc71'); R(g, px + 6, py + 25, 7, 5, '#f1c40f'); R(g, px + 16, py + 24, 4, 6, '#3498db');
    frameOut(g, px - 6, py + 15, 8, 24); R(g, px - 6, py + 15, 8, 24, '#e9edf3'); R(g, px - 6, py + 15, 8, 1, '#ffffff');
  }
});
solid(5, 18, 2, 1); shadows.push([5 * TS, 19 * TS, 32]);
addSpot('fridge', 5, 19, { px: 6 * TS, face: 'up', item: 'mug' });
addStatic(6, 22, 1, 1, sprite(12, 14, (g) => { R(g, 1, 2, 10, 12, '#5a606c'); R(g, 1, 2, 2, 12, '#6f7582'); R(g, 0, 0, 12, 3, '#7d8596'); R(g, 0, 0, 12, 1, '#a1a8b4'); R(g, 4, 5, 1, 7, '#4a505b'); R(g, 7, 5, 1, 7, '#4a505b'); }), { dx: 2 });
// dining tables
[[1, 19]].forEach(([x, y]) => {
  addStatic(x, y, 4, 2, SPR.tableRect(4, 2, '#f4efe6', '#c4b9a4'));
  addDynamic((y + 2) * TS - 0.5, (g) => { // drawn on top of the table
    ELL(g, (x + 1) * TS + 7, y * TS + 8, 4, 2, '#ffffff'); R(g, (x + 1) * TS + 5, y * TS + 7, 4, 1, '#e8a04c');
    ELL(g, (x + 2) * TS + 10, y * TS + 17, 4, 2, '#ffffff'); R(g, (x + 2) * TS + 9, y * TS + 16, 3, 1, '#6fbf5a');
    R(g, (x + 3) * TS - 2, y * TS + 3, 3, 7, '#3f9a4f'); R(g, (x + 3) * TS - 2, y * TS + 3, 1, 6, '#6fcf7a'); R(g, (x + 3) * TS - 3, y * TS + 1, 5, 2, '#e85a7a');
  });
  for (const sx of [x + 1, x + 2]) {
    addStatic(sx, y - 1, 1, 1, SPR.armchair('#c0663a'), { solid: false, sortY: (y - 1) * TS + 2, dx: -1, dy: -2 });
    addSpot('eat', sx, y - 1, { px: sx * TS + 8, py: (y - 1) * TS + 11, face: 'down', sit: true, item: 'mug' });
    addStatic(sx, y + 2, 1, 1, SPR.stool, { solid: false, sortY: (y + 2) * TS + 2, dx: 2, dy: -2 });
    addSpot('eat', sx, y + 2, { px: sx * TS + 8, py: (y + 2) * TS + 11, face: 'up', sit: true });
  }
});
// vending machines
[[1, '#c0392b'], [2, '#2a5bd7']].forEach(([x, c]) => {
  addStatic(x, 22, 1, 1, sprite(16, 34, (g) => {
    R(g, 0, 0, 16, 34, c); R(g, 0, 0, 16, 1, shade(c, 0.35)); R(g, 0, 0, 1, 34, shade(c, 0.2)); R(g, 2, 3, 9, 22, '#d8f0ff'); R(g, 2, 3, 9, 1, '#ffffff');
    for (let j = 0; j < 4; j++) for (let i = 0; i < 2; i++) { const cc = mugColors[(i + j * 2 + x) % 6]; R(g, 3 + i * 4, 4 + j * 5, 3, 3, cc); R(g, 3 + i * 4, 4 + j * 5, 3, 1, shade(cc, 0.35)); }
    R(g, 12, 4, 3, 8, '#2b303f'); R(g, 13, 6, 1, 1, '#7dff9a'); R(g, 13, 9, 1, 1, '#ffb347'); R(g, 2, 27, 9, 4, '#141926'); R(g, 0, 33, 16, 1, shade(c, -0.4));
  }));
  addSpot('vending', x, 23, { face: 'up', item: 'snack' });
});
addPlant(6, 24, 0); addPlant(4, 22, 1);

// ---- Library lounge ----
const bookColors = ['#c0392b', '#2a5bd7', '#16a085', '#f1c40f', '#8e44ad', '#e67e22', '#ecf0f1', '#2c3e50'];
const shelf = (w) => sprite(w * 16, 38, (g) => {
  const W = w * 16; R(g, 0, 0, W, 38, '#5e381f'); R(g, 0, 0, W, 2, '#8a5634'); R(g, 0, 0, 2, 38, '#734528'); R(g, W - 2, 0, 2, 38, '#4a2b17');
  for (let r = 0; r < 4; r++) {
    R(g, 2, 3 + r * 9, W - 4, 7, '#3a2213'); let x = 3;
    while (x < W - 5) {
      const k = tileHash(x, r * 7 + w); const bw = 2 + (k % 2); const bh = 5 + ((k >> 3) % 2); const c = bookColors[(k >> 5) % bookColors.length];
      if ((k >> 11) % 9 === 0 && x < W - 9) { RR(g, x, 6 + r * 9, 4, 4, 1, '#3d8f47'); R(g, x + 1, 7 + r * 9, 1, 1, '#8fd36a'); x += 5; continue; }
      R(g, x, 10 + r * 9 - bh, bw, bh, c); R(g, x, 10 + r * 9 - bh, 1, bh, shade(c, 0.25)); R(g, x, 11 + r * 9 - bh, bw, 1, shade(c, -0.25));
      x += bw + ((k >> 9) % 5 === 0 ? 2 : 0);
    }
    R(g, 1, 10 + r * 9, W - 2, 1, '#8a5634');
  }
});
addStatic(8, 16, 2, 1, shelf(2)); addStatic(12, 16, 2, 1, shelf(2));
[8, 9, 12, 13].forEach((x) => addSpot('browse', x, 17, { face: 'up', item: 'book' }));
addStatic(8, 21, 6, 3, SPR.rug(6, 3, '#7b3b46', '#a65663'), { solid: false, sortY: 0 });
addStatic(9, 22, 4, 1, SPR.sofaDown(4, '#3f6e8c'), { sortY: 22 * TS + 2 });
for (let x = 9; x <= 12; x++) addSpot(x % 2 ? 'nap' : 'lounge', x, 23, { px: x * TS + 8, py: 22 * TS + 11, face: 'down', sit: true });
addStatic(13, 18, 1, 1, SPR.armchair('#2e7d5b'), { dx: -1, sortY: 18 * TS + 2 });
addSpot('read', 13, 19, { px: 13 * TS + 8, py: 18 * TS + 10, face: 'down', sit: true, item: 'book' });
// floor lamp
addStatic(8, 22, 1, 1, sprite(10, 30, (g) => { R(g, 0, 1, 10, 6, '#f6e3a1'); R(g, 1, 0, 8, 1, '#fff4c8'); R(g, 0, 6, 10, 1, '#c9a860'); R(g, 4, 7, 2, 21, '#3a2a20'); R(g, 4, 7, 1, 21, '#5a4434'); R(g, 2, 28, 6, 2, '#3a2a20'); }), { dx: 3 });
// aquarium
const tankFrame = sprite(64, 34, (g) => {
  g.fillStyle = '#3a2a20'; g.fillRect(0, 0, 64, 24); g.clearRect(2, 2, 60, 20); R(g, 0, 0, 64, 1, '#5e4434');
  R(g, 0, 24, 64, 10, '#5e381f'); R(g, 0, 24, 64, 1, '#8a5634'); R(g, 6, 27, 22, 5, '#4a2b17'); R(g, 36, 27, 22, 5, '#4a2b17'); R(g, 16, 29, 2, 1, '#c9a860'); R(g, 46, 29, 2, 1, '#c9a860');
});
addDynamic(18 * TS + 15, (g, t) => {
  const px = 9 * TS, py = 18 * TS - 18, W = 64;
  R(g, px + 2, py + 2, W - 4, 20, '#2f8fd8'); R(g, px + 2, py + 2, W - 4, 3, '#6cc0f2'); R(g, px + 2, py + 18, W - 4, 4, '#d8c38a'); R(g, px + 2, py + 18, W - 4, 1, '#e8d6a0');
  for (let i = 0; i < 4; i++) { const sp = 8 + i * 3, ph = (t * sp + i * 17) % ((W - 12) * 2), dirR = ph < W - 12, fx = px + 4 + (dirR ? ph : (W - 12) * 2 - ph); const fy = py + 7 + i * 3 + Math.sin(t * 2 + i) * 1.5; const c = ['#ff8c42', '#ffd86b', '#ff5ea8', '#7dff9a'][i]; R(g, fx, fy, 4, 2, c); R(g, dirR ? fx - 2 : fx + 4, fy - (i % 2), 2, 3, shade(c, -0.15)); R(g, dirR ? fx + 3 : fx, fy, 1, 1, '#1a1a1a'); }
  for (let i = 0; i < 3; i++) { const k = (t * 0.6 + i * 0.3) % 1; R(g, px + 50 + i * 2, py + 18 - k * 15, 1, 1, 'rgba(255,255,255,0.8)'); }
  for (const [bx, h, c] of [[8, 9, '#2f9e5a'], [11, 7, '#3fb36a'], [40, 8, '#2f9e5a'], [43, 5, '#5fd07a']]) R(g, px + bx + Math.round(Math.sin(t * 1.5 + bx) * 0.66), py + 18 - h, 2, h, c);
  g.globalAlpha = 0.18; R(g, px + 4, py + 3, 10, 1, '#fff'); R(g, px + 3, py + 4, 1, 8, '#fff'); g.globalAlpha = 1;
  blit(g, tankFrame, px, py);
});
solid(9, 18, 4, 1); shadows.push([9 * TS, 19 * TS - 1, 64]);
addSpot('fish', 10, 19, { face: 'up' }); addSpot('fish', 11, 19, { face: 'up' });
addStatic(13, 23, 1, 1, SPR.beanbag('#16a085'), { solid: false, sortY: 23 * TS + 2 });
addStatic(8, 23, 1, 1, SPR.beanbag('#e74c3c'), { solid: false, sortY: 23 * TS + 2 });
addSpot('chill', 13, 24, { px: 13 * TS + 8, py: 23 * TS + 11, face: 'down', sit: true, item: 'book' });
addSpot('chill', 8, 24, { px: 8 * TS + 8, py: 23 * TS + 11, face: 'down', sit: true, item: 'handheld' });
addPlant(10, 24, 2); addPlant(12, 24, 0);

// ---- Meeting room ----
addStatic(16, 19, 4, 2, SPR.tableRect(4, 2, '#7a5034', '#4c3222'));
addDynamic(21 * TS - 0.5, (g) => { // drawn on top of the table
  R(g, 16 * TS + 6, 19 * TS + 6, 10, 7, '#eef2f8'); R(g, 16 * TS + 7, 19 * TS + 8, 7, 1, '#b9c0cc'); R(g, 16 * TS + 7, 19 * TS + 10, 5, 1, '#b9c0cc');
  ELL(g, 18 * TS, 20 * TS + 3, 5, 3, '#2b303f'); R(g, 18 * TS - 2, 20 * TS + 2, 4, 1, '#7dff9a');
  R(g, 19 * TS + 6, 20 * TS - 3, 4, 4, '#ffffff'); R(g, 19 * TS + 7, 20 * TS - 3, 2, 1, '#6b3e1f');
});
for (let x = 16; x <= 19; x++) {
  addStatic(x, 18, 1, 1, SPR.armchair('#34495e'), { solid: false, sortY: 18 * TS + 2, dx: -1, dy: -2 });
  addSpot('talk', x, 18, { px: x * TS + 8, py: 18 * TS + 11, face: 'down', sit: true });
  objects.push({ sortY: 21 * TS + 4, draw: (g) => blit(g, SPR.chair, x * TS + 1, 21 * TS - 1) });
  objects.push({ sortY: 21 * TS + 14, draw: (g) => blit(g, SPR.chairBack, x * TS + 1, 21 * TS + (spotAt(x, 21)?.occupant ? 1 : -1)) });
  addSpot('talk', x, 21, { px: x * TS + 8, py: 21 * TS + 12, face: 'up', sit: true });
}
addSpot('whiteboard', 17, 16, { face: 'up', item: 'marker' }); addSpot('whiteboard', 19, 16, { face: 'up', item: 'marker' });
addStatic(17, 23, 3, 1, SPR.sofaDown(3, '#7a4a8c'), { sortY: 23 * TS + 2 });
for (let x = 17; x <= 19; x++) addSpot('lounge', x, 24, { px: x * TS + 8, py: 23 * TS + 11, face: 'down', sit: true });
addPlant(15, 24, 1); addPlant(20, 24, 0); addPlant(20, 16, 2);

// ---- Laptop seats ----
// Only 4 pods. When they are all taken, a session works from a laptop wherever
// there's a seat facing the room: dining tables, the meeting table, sofas, armchairs.
const laptops = [];
function drawLaptop(g, d, t) {
  const r = d.occupant; if (!r || r.state !== 'work') return;
  const x = Math.round(d.seatX) - 8, y = Math.round(d.seatY) - 3, glow = SCREEN_GLOW[d.screen] || '#6a5cff';
  R(g, x - 1, y - 4, 18, 15, OUT);
  R(g, x, y - 3, 16, 3, '#d8dce4'); R(g, x + 1, y - 2, 14, 1, '#aeb4bf');                       // keyboard deck (behind the lid)
  R(g, x, y, 16, 10, '#b9bfcb'); R(g, x, y, 16, 1, '#e6e9ef'); R(g, x, y, 1, 10, '#cfd4dd'); R(g, x + 15, y, 1, 10, '#8f96a3'); R(g, x, y + 9, 16, 1, '#8f96a3');
  g.globalAlpha = 0.65 + 0.35 * Math.sin(t * 2 + d.x); R(g, x + 6, y + 3, 4, 4, glow); g.globalAlpha = 1;   // glowing lid logo
  if (d.screen !== 'off') { g.globalAlpha = 0.55; R(g, x + 1, y - 1, 14, 1, glow); g.globalAlpha = 1; } // screen light spilling over the lid
}
function addLaptop(s, sortY) {
  const d = { laptop: true, x: s.ax, y: s.ay, ax: s.ax, ay: s.ay, seatX: s.px, seatY: s.py, face: s.face, spot: s, pod: null, room: s.room, occupant: null, screen: 'off', robot: null };
  addDynamic(sortY, (g, t) => drawLaptop(g, d, t)); laptops.push(d); return d;
}
for (const s of spots.slice()) {
  if (!s.sit || s.face !== 'down' || !/^(eat|talk|lounge|nap|read|drink|chill)$/.test(s.kind)) continue;
  addLaptop(s, s.kind === 'eat' || s.kind === 'talk' ? (s.ay + 3) * TS : s.py + 1); // table seats: on top of the table
}

function spotAt(x, y) { return spots.find((s) => s.ax === x && s.ay === y); }

// ---------- pre-rendered background ----------
let bgCanvas = buildBackground();
function buildBackground() { return sprite(WPX, HPX, (g) => {
  R(g, 0, 0, WPX, HPX, VOID);
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) paintTile(g, x, y);
  // vertical walls run up across the faces of the horizontal walls they meet
  for (let y = 1; y < MH - 1; y++) for (let x = 1; x < MW - 1; x++) {
    const t = grid[y][x], up = at(x, y - 1); if (t.k !== 'vwall' || !up || up.k !== 'hwall') continue;
    for (let yy = y - 1; yy >= 0 && at(x, yy).k === 'hwall'; yy--) {
      const { capTop } = wallTopOf(x, yy), py = yy * TS, from = Math.max(py, capTop + 1);
      R(g, x * TS + 5, from, 6, py + 16 - from, CAP); R(g, x * TS + 5, from, 1, py + 16 - from, CAP_HI); R(g, x * TS + 10, from, 1, py + 16 - from, CAP_LO);
      const o0 = Math.max(py, capTop + 7); R(g, x * TS + 4, o0, 1, py + 16 - o0, OUT); R(g, x * TS + 11, o0, 1, py + 16 - o0, OUT);
    }
  }
  // hard drop shadows from the walls (light comes from the top-left)
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
    const t = grid[y][x]; if (t.k !== 'floor') continue;
    const up = at(x, y - 1), lf = at(x - 1, y);
    if (up && up.k === 'hwall') { R(g, x * TS, y * TS, TS, 3, 'rgba(30,15,45,0.24)'); R(g, x * TS, y * TS + 3, TS, 1, 'rgba(30,15,45,0.1)'); }
    if (lf && lf.k === 'vwall') R(g, x * TS, y * TS, 2, TS, 'rgba(30,15,45,0.16)');
  }
  // contact shadows under furniture: flat, slightly offset to the right (90s style)
  for (const [x, by, w] of shadows) { g.fillStyle = 'rgba(30,15,45,0.2)'; RR(g, x + 1, by - 3, w + 2, 5, 2, 'rgba(30,15,45,0.2)'); }
}, { outline: false }); }

// ---------- light pools (additive, drawn after everything) ----------
const glowCache = new Map();
function glowSprite(color) {
  if (glowCache.has(color)) return glowCache.get(color);
  const [c, g] = makeCanvas(128, 128); const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, color); gr.addColorStop(0.35, color + '99'); gr.addColorStop(1, color + '00'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  glowCache.set(color, c); return c;
}
function addLight(x, y, r, color, a, on) { lights.push({ x, y, r, color, a, on }); }
function drawLights(g, t) {
  const night = skyColors().night;
  g.save(); g.globalCompositeOperation = 'lighter'; g.imageSmoothingEnabled = true;
  for (const L of lights) {
    const v = L.on ? L.on(t) : 1; if (!v) continue;
    const col = typeof L.color === 'function' ? L.color(t) : L.color;
    g.globalAlpha = Math.min(1, L.a * (typeof v === 'number' ? v : 1) * (night ? 1.6 : 1)); g.drawImage(glowSprite(col), L.x - L.r, L.y - L.r, L.r * 2, L.r * 2);
  }
  g.restore();
  if (night) for (const [r, st] of roomLit) { // empty rooms after dark: lights off, so the floor goes a shade darker
    const dark = 0.3 * Math.max(0, Math.min(1, (1.6 - st.v) / 1.4)); if (dark < 0.01) continue;
    g.globalAlpha = dark; g.fillStyle = '#0a0c24'; g.fillRect(r.x0 * TS, r.y0 * TS, (r.x1 - r.x0 + 1) * TS, (r.y1 - r.y0 + 1) * TS); g.globalAlpha = 1;
  }
}
const SCREEN_GLOW = { code: '#6f8cff', term: '#5dff8a', read: '#dfe8ff', web: '#e8f0ff', agent: '#b08cff', todo: '#fff2b8', think: '#62e6ff', chat: '#ffd9a8', wait: '#ffa63d', done: '#5dff8a', idle: '#6a5cff' };
const deskLight = (d) => lights.push({ x: d.x * TS + 16, y: d.y * TS - 8, r: 16, a: 0.35, color: () => SCREEN_GLOW[d.screen] || '#000000', on: () => (d.screen === 'off' ? 0 : d.screen === 'idle' ? 0.3 : 1) });
for (const d of desks) deskLight(d);
for (const d of laptops) lights.push({ x: d.seatX, y: d.seatY - 8, r: 14, a: 0.3, color: () => SCREEN_GLOW[d.screen] || '#000000', on: () => (d.occupant && d.occupant.state === 'work' && d.screen !== 'off' ? (d.screen === 'idle' ? 0.3 : 1) : 0) });
arcades.forEach((a) => addLight(a.x * TS + 8, 3 * TS + 6, 16, ['#3d8bff', '#ff4d6d', '#c06bff', '#2fe0b0'][a.i], 0.45, () => (a.busy ? 1 : 0.4)));
addLight(32 * TS + 8, 2 * TS, 40, '#5fa8ff', 0.3, () => tv.on);
addLight(32 * TS + 8, 2 * TS, 64, (t) => TV_SCENE_GLOW[Math.floor(t / 8) % 4], 0.3, () => upgrades.cinema && tv.on); // cinema backlight in the show's colour
addLight(23 * TS + 8, 11 * TS, 22, '#ff5ec8', 0.4, () => (jukebox.on ? 1 : 0.25));
addLight(28 * TS, 13 * TS + 4, 56, '#fff0b8', 0.22);
addLight(11 * TS, 17 * TS + 8, 30, '#4fb3ff', 0.25);
addLight(8 * TS + 8, 21 * TS + 4, 40, '#ffd98a', 0.3);
addLight(13 * TS, 1.5 * TS, 36, '#62e6ff', 0.18);
addLight(27 * TS, 10 * TS - 2, 22, '#ff5ea8', 0.26);
addLight(6 * TS, 17 * TS, 28, '#e8f6ff', 0.5, () => pantry.fridgeOpen);
DOCK_X.forEach((x) => addLight(x * TS + 8, 19 * TS, 18, '#5dff8a', 0.4, () => !!spots.find((s) => s.kind === 'charge' && s.ax === x)?.occupant));
// after dark a room's ceiling lights follow who's in it: on while any robot is inside, easing down to a dim night-light once the last one leaves
const roomLit = new Map();
function roomLight(r, t) {
  let st = roomLit.get(r); if (!st) roomLit.set(r, st = { v: -1, t });
  if (st.t === t && st.v >= 0) return st.v; // once per frame per room
  const night = skyColors().night;
  const busy = night && [...robots.values()].some((o) => !o.gone && o.alpha > 0 && o.x >= r.x0 * TS && o.x < (r.x1 + 1) * TS && o.y >= r.y0 * TS && o.y < (r.y1 + 1) * TS);
  const goal = !night ? 0 : busy ? 1.6 : 0.2;
  st.v = st.v < 0 ? goal : st.v + (goal - st.v) * (1 - Math.exp(-Math.max(0, t - st.t) * 2.5)); st.t = t;
  return st.v;
}
const ceilingLights = (r, x0 = r.x0) => { for (let x = x0 + 5; x < r.x1; x += 10) for (let y = r.y0 + 4; y < r.y1; y += 9) addLight(x * TS, y * TS, 70, '#ffe7c2', 0.04, (t) => roomLight(r, t)); };
for (const r of Object.values(ROOMS)) ceilingLights(r);

// ---------- the annex: the office grows east when the pods fill up ----------
// stage 1: a strip with 4 pods (doors from the Game Room and the Charging Bay); stage 2: twice as wide, 4 more pods
const WING = [null, { x0: BASE_W, x1: 45, podX: 37, window: 39, plant: [45, 3] }, { x0: 46, x1: 54, podX: 46, window: 49, plant: [54, 3] }];
let wingStage = 0;
function openWing(stage) {
  if (stage !== wingStage + 1 || !WING[stage]) return false;
  const w = WING[stage];
  if (stage === 1) ROOMS.annex = { name: 'Annex Workspace', x0: w.x0, y0: 3, x1: w.x1, y1: 24, floor: 'carpet' };
  else ROOMS.annex.x1 = w.x1;
  floorRect(w.x0, 3, w.x1, 24, 'carpet', 'annex');
  hwall(stage === 1 ? EAST : w.x0, w.x1, 0, 2, 'work'); // top wall (+ the old outer corner)
  EAST = w.x1 + 1; VW = (EAST + 1) * TS;
  vwall(EAST, 0, EAST, MH - 1); vwall(w.x0, MH - 1, EAST, MH - 1);
  if (stage === 1) { door(BASE_W - 1, 4, BASE_W - 1, 5, 'carpet', 'annex'); door(BASE_W - 1, 21, BASE_W - 1, 22, 'carpet', 'annex'); }
  for (const dy of [5, 10, 15, 20]) for (const d of addPod(w.podX, dy).desks) deskLight(d);
  addWindow(w.window); addPlant(w.plant[0], w.plant[1]);
  ceilingLights(ROOMS.annex, w.x0);
  wingStage = stage; bgCanvas = buildBackground();
  return true;
}
