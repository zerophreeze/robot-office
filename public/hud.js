'use strict';
// ============================================================================
//  HUD — "what needs me?" and "where was I?": inbox tray, session card (recap + chat),
//  attention badges on the map, keyboard shortcuts and desktop notifications
// ============================================================================
const PAGE_LOAD = Date.now();
const seen = (() => { try { return JSON.parse(localStorage.getItem('ro-seen') || '{}'); } catch { return {}; } })();
const saveSeen = () => { try { localStorage.setItem('ro-seen', JSON.stringify(seen)); } catch {} };
let cardTab = 'recap';

// ---------- who needs attention ----------
function doneAt(r) { return Math.max(r.doneAt || 0, (r.sess.recap && r.sess.recap.turnEndedTs) || 0); }
function isUnseenDone(r) {
  if (r.isWorker || r.gone || r.status !== 'idle') return false;
  const d = doneAt(r); if (!d) return false;
  return d > Math.max(seen[r.id] || 0, PAGE_LOAD - 15 * 60 * 1000) && Date.now() - d < 6 * 3600 * 1000;
}
function markSeen(r) { if (!r || r.isWorker) return; const d = doneAt(r); if (d && (seen[r.id] || 0) < d) { seen[r.id] = d; saveSeen(); } }
function attentionKind(r) {
  if (r.isWorker || r.gone) return null;
  if (r.status === 'waiting') return r.sess.ask && r.sess.ask.kind === 'question' ? 'question' : 'permission';
  if (isUnseenDone(r)) return 'done';
  return null;
}
function attention() {
  const out = [];
  for (const r of robots.values()) { const k = attentionKind(r); if (k) out.push({ r, k }); }
  const rank = { question: 0, permission: 0, done: 1 };
  return out.sort((a, b) => rank[a.k] - rank[b.k] || (a.r.waitSince || doneAt(a.r)) - (b.r.waitSince || doneAt(b.r)));
}
const LONG_WAIT_MS = 120000; // waited this long for you → stronger nudge (faster red pulse + timer)
const longWait = (r) => r.status === 'waiting' && r.waitSince && Date.now() - r.waitSince > LONG_WAIT_MS;
const BADGE = { question: { glyph: '?', bg: '#ffb347', fg: '#3a2200', label: 'has a question' }, permission: { glyph: '!', bg: '#ff7a59', fg: '#2a0b00', label: 'needs your OK' }, done: { glyph: '✓', bg: '#7dff9a', fg: '#0b3018', label: 'finished — your turn' } };

// ---------- coins: every real turn a session finishes pays the office (saved here; demo coins are pretend and not saved) ----------
const COIN_KEY = 'ro-coins';
const memWallet = { coins: 0, paid: {} };
const loadWallet = () => { if (DEMO) return memWallet; try { const w = JSON.parse(localStorage.getItem(COIN_KEY) || 'null'); return w && typeof w.coins === 'number' ? w : { coins: 0, paid: {} }; } catch { return { coins: 0, paid: {} }; } };
const saveWallet = (w) => { if (DEMO) return; try { localStorage.setItem(COIN_KEY, JSON.stringify(w)); } catch {} };
const dayKey = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; }; // your local day
function payTurn(r) {
  if (r.sess.isTest) return; // level-preview robots do no real work
  const w = loadWallet(); // re-read: another open tab may have paid this turn already
  const key = String((r.sess.recap && r.sess.recap.turnStartTs) || r.sess.toolCount || 0);
  if (w.paid[r.id] === key) return;
  const steps = r.turnTool0 != null ? Math.max(0, (r.sess.toolCount || 0) - r.turnTool0) : 0;
  const amt = 5 + Math.min(15, steps); // 5 for finishing, +1 per real tool step (max +15)
  w.coins += amt; w.paid[r.id] = key; w.earned = w.earned || {}; w.earned[r.id] = (w.earned[r.id] || 0) + amt; // per session, shown on its card
  const today = dayKey(); if (!w.day || w.day.date !== today) w.day = { date: today, coins: 0, turns: 0 }; w.day.coins += amt; w.day.turns++; // "earned today" in the shop
  const ids = Object.keys(w.paid); if (ids.length > 200) for (const id of ids.slice(0, ids.length - 200)) { delete w.paid[id]; delete w.earned[id]; }
  saveWallet(w); renderCoins(true);
  const had = awards.count; syncDecor();
  if (awards.count > had) { // a milestone: the new plaque appears with sparkles and the robot that earned it cheers
    const [x, y] = AWARD_SLOTS[awards.count - 1];
    for (let i = 0; i < 16; i++) { const a = Math.random() * Math.PI * 2; emit({ kind: 'px', x: x + 4, y: y + 3, vx: Math.cos(a) * 30, vy: Math.sin(a) * 30 - 15, grav: 50, life: 1, color: pick(['#ffd84a', '#fff3b0', '#ffffff']) }); }
    emit({ kind: 'glyph', ch: '🏆', x: x + 4, y: y - 2, vy: -8, life: 2.5, color: '#ffd84a', size: 1.3 });
    later(1.5, (tt) => r.say(`🏆 ${AWARD_AT[awards.count - 1]} coins earned — the office got an award!`, tt, { kind: 'self' }));
  }
  emit({ kind: 'glyph', ch: `+${amt} 🪙`, x: r.x + 4, y: r.y - 50, vy: -12, life: 2.2, color: '#ffd84a', size: 1.1 });
}
const POSTER_PRICE = 30;
const ESPRESSO_PRICE = 60;
// coins only come from finished turns and only go to the shop, so lifetime earnings = what's left + what was spent
const AWARD_AT = [100, 250, 500, 1000];
// room upgrades sold in the shop: key in wallet.up / world `upgrades`, where to sparkle when bought
const UPGRADES = [
  { key: 'espresso', icon: '☕', label: 'Espresso machine', sub: 'pantry upgrade', price: ESPRESSO_PRICE, at: [1 * TS + 14, 16 * TS - 4] },
  { key: 'cinema', icon: '📺', label: 'Cinema setup', sub: 'game room TV', price: 80, at: [32 * TS + 8, 2 * TS + 8] },
];
const lifetimeOf = (w) => w.coins + POSTER_PRICE * (w.decor || []).length + UPGRADES.reduce((n, u) => n + (w.up && w.up[u.key] ? u.price : 0), 0);
const awardsOf = (w) => AWARD_AT.filter((n) => lifetimeOf(w) >= n).length;
function syncDecor() { const w = loadWallet(), d = w.decor || []; boughtDecor.length = 0; boughtDecor.push(...d); for (const u of UPGRADES) upgrades[u.key] = !!(w.up && w.up[u.key]); awards.count = awardsOf(w); }
function renderShop() {
  const box = document.getElementById('shop'); if (!box || box.hidden) return;
  const w = loadWallet(), have = (w.decor || []).length, left = DECOR_SLOTS.length - have;
  const day = w.day && w.day.date === dayKey() ? w.day : { coins: 0, turns: 0 };
  box.innerHTML = `<div class="shop-h">Office shop${DEMO ? ' <small>(demo: not saved)</small>' : ''}</div>
    <div class="shop-today">${day.turns ? `Today: <b>+${day.coins} 🪙</b> from ${day.turns} finished turn${day.turns === 1 ? '' : 's'}` : 'No finished turns yet today'}</div>
    <div class="shop-row"><span>🖼️ Wall poster <small>${have}/${DECOR_SLOTS.length} hung</small></span>
    <button id="buy-poster" ${left && w.coins >= POSTER_PRICE ? '' : 'disabled'}>${left ? `Buy · ${POSTER_PRICE} 🪙` : 'Walls full'}</button></div>
    ${UPGRADES.map((u) => `<div class="shop-row"><span>${u.icon} ${u.label} <small>${u.sub}</small></span>
    <button data-buy-up="${u.key}" ${!upgrades[u.key] && w.coins >= u.price ? '' : 'disabled'}>${upgrades[u.key] ? 'Installed ✓' : `Buy · ${u.price} 🪙`}</button></div>`).join('')}
    <div class="shop-row"><span>🏆 Awards <small>${awardsOf(w)}/${AWARD_AT.length} on the wall</small></span><small>${awardsOf(w) < AWARD_AT.length ? `next at ${AWARD_AT[awardsOf(w)]} earned (${lifetimeOf(w)} so far)` : 'all earned!'}</small></div>
    <div class="shop-note">${left && w.coins < POSTER_PRICE ? `Earn ${POSTER_PRICE - w.coins} more 🪙 by finishing real work.` : 'Coins come from turns your sessions finish.'}</div>`;
}
function buyPoster() {
  const w = loadWallet(); w.decor = w.decor || [];
  if (w.coins < POSTER_PRICE || w.decor.length >= DECOR_SLOTS.length) return;
  w.coins -= POSTER_PRICE; w.decor.push(w.decor.length % posters.length); saveWallet(w);
  syncDecor(); renderCoins(true); renderShop();
  const [x, y] = DECOR_SLOTS[w.decor.length - 1];
  for (let i = 0; i < 12; i++) { const a = Math.random() * Math.PI * 2; emit({ kind: 'px', x: x + 7, y: y + 9, vx: Math.cos(a) * 28, vy: Math.sin(a) * 28 - 15, grav: 50, life: 0.8, color: pick(['#ffd84a', '#fff3b0', '#ffffff']) }); }
  const [sx, sy] = [x + 7, y + 9]; camTarget(Math.max(cam.tz, 2), sx, sy, cam.w / 2, cam.h / 2); // show where it went
}
function buyUpgrade(key) {
  const u = UPGRADES.find((x) => x.key === key), w = loadWallet(); w.up = w.up || {};
  if (!u || w.coins < u.price || w.up[key]) return;
  w.coins -= u.price; w.up[key] = true; saveWallet(w);
  syncDecor(); renderCoins(true); renderShop();
  const [x, y] = u.at;
  for (let i = 0; i < 14; i++) { const a = Math.random() * Math.PI * 2; emit({ kind: 'px', x, y, vx: Math.cos(a) * 30, vy: Math.sin(a) * 30 - 15, grav: 50, life: 0.9, color: pick(['#ffd84a', '#fff3b0', '#ffffff']) }); }
  camTarget(Math.max(cam.tz, 2), x, y, cam.w / 2, cam.h / 2); // show what was bought
}
let walletView = { coins: 0, earned: {} }; // last read, for cheap lookups while drawing the panel
const earnedBy = (id) => (walletView.earned && walletView.earned[id]) || 0;
function renderCoins(bump) {
  const el = document.getElementById('stat-coins'); if (!el) return;
  walletView = loadWallet(); el.textContent = walletView.coins; renderShop();
  if (bump) { const p = el.parentElement; p.classList.remove('bump'); void p.offsetWidth; p.classList.add('bump'); }
}
document.addEventListener('DOMContentLoaded', () => {
  syncDecor(); renderCoins(false);
  const stat = document.querySelector('.stat.coins'), box = document.getElementById('shop');
  stat.addEventListener('click', (e) => { e.stopPropagation(); box.hidden = !box.hidden; renderShop(); });
  box.addEventListener('click', (e) => { e.stopPropagation(); if (e.target.id === 'buy-poster') buyPoster(); if (e.target.dataset.buyUp) buyUpgrade(e.target.dataset.buyUp); });
  document.addEventListener('click', () => { box.hidden = true; });
  window.addEventListener('storage', (e) => { if (e.key === COIN_KEY) { syncDecor(); renderCoins(false); } }); // other tab bought or earned
});

// status transitions → notifications, "done" timestamps
function noteTransition(r, prev, next) {
  if (r.isWorker) return;
  if (next === 'working' && prev !== 'working' && prev !== 'waiting') r.turnTool0 = r.sess.toolCount || 0;
  if (next === 'waiting' && prev !== 'waiting') { r.waitSince = Date.now(); notify(r, 'question'); }
  if (next !== 'waiting') r.waitSince = 0;
  if (next === 'idle' && (prev === 'working' || prev === 'waiting')) { payTurn(r); r.turnTool0 = null; r.doneAt = Date.now(); if (selectedId === r.id && !document.hidden) markSeen(r); else notify(r, 'done'); }
}

// ---------- inbox tray (top bar) + tab title ----------
// what a finished turn was about, from the server's recap: your request, how long it took, files touched, the reply's first line
function doneTip(rc) {
  if (!rc) return '';
  const ask = rc.lastPrompt || rc.goal, one = (x, n) => { const l = String(x).split('\n').find((y) => y.trim()) || ''; return l.length > n ? l.slice(0, n - 1) + '…' : l; };
  const took = rc.turnStartTs && rc.turnEndedTs > rc.turnStartTs ? 'took ' + dur(rc.turnEndedTs - rc.turnStartTs) : '';
  const meta = [took, rc.fileCount ? `${rc.fileCount} file${rc.fileCount > 1 ? 's' : ''} touched` : ''].filter(Boolean).join(' · ');
  return (ask ? `\nYou asked: ${one(ask, 90)}` : '') + (meta ? `\n${meta[0].toUpperCase() + meta.slice(1)}` : '') + (rc.lastAnswer ? `\nIt said: ${one(rc.lastAnswer, 120)}` : '');
}
let lastTray = null;
// the tab icon tells you from another tab: orange dot + count = robots need you, green dot = something finished
let lastIcon = '';
function paintFavicon(waiting, done) {
  const key = waiting ? 'w' + Math.min(waiting, 9) : done ? 'd' : ''; if (key === lastIcon) return; lastIcon = key;
  const cv = document.createElement('canvas'); cv.width = cv.height = 32; const g = cv.getContext('2d');
  g.fillStyle = '#62e6ff'; g.fillRect(6, 8, 20, 16); g.fillStyle = '#141a28'; g.fillRect(10, 12, 4, 4); g.fillRect(18, 12, 4, 4); g.fillStyle = '#ffd84a'; g.fillRect(14, 2, 4, 6); // same robot head as the static icon
  if (key) {
    g.fillStyle = '#141a28'; g.beginPath(); g.arc(23, 23, 9, 0, Math.PI * 2); g.fill();
    g.fillStyle = waiting ? '#ff7a59' : '#7dff9a'; g.beginPath(); g.arc(23, 23, 7.5, 0, Math.PI * 2); g.fill();
    g.fillStyle = waiting ? '#2a0b00' : '#0b3018'; g.font = 'bold 12px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(waiting ? String(Math.min(waiting, 9)) : '✓', 23, 24);
  }
  let link = document.querySelector('link[rel="icon"]'); if (!link) { link = document.createElement('link'); link.rel = 'icon'; document.head.appendChild(link); }
  link.href = cv.toDataURL('image/png');
}
function renderTray() {
  const list = attention();
  const sig = list.map((a) => a.r.id + a.k + (a.r.id === selectedId) + longWait(a.r)).join('|');
  const waiting = list.filter((a) => a.k !== 'done').length, done = list.length - waiting;
  document.title = (waiting ? `(${waiting}) ` : '') + (done ? '✓ ' : '') + 'Robot Office';
  paintFavicon(waiting, done);
  if (sig === lastTray) return; lastTray = sig;
  const el = $('tray');
  el.innerHTML = list.length ? list.slice(0, 9).map((a, i) => {
    const b = BADGE[a.k], s = a.r.sess;
    const tip = `${a.r.name} ${b.label}${longWait(a.r) ? ' · waiting ' + dur(Date.now() - a.r.waitSince) : ''}\n“${s.name || s.title || s.project}”${a.k !== 'done' && s.ask ? '\n' + (s.ask.kind === 'question' ? s.ask.questions[0]?.question : `${s.ask.tool}: ${s.ask.what || ''}`) : ''}`;
    const tipDone = a.k === 'done' ? doneTip(s.recap) : '';
    return `<button class="tray-bot k-${a.k} ${a.r.id === selectedId ? 'sel' : ''} ${longWait(a.r) ? 'long' : ''}" data-id="${esc(a.r.id)}" title="${esc(tip + tipDone)}"><img src="${portrait(a.r)}" alt=""><span class="tb-badge">${b.glyph}</span>${i < 9 ? `<span class="tb-key">${i + 1}</span>` : ''}</button>`;
  }).join('') + (list.length > 9 ? `<span class="tray-more">+${list.length - 9}</span>` : '') : `<span class="tray-empty">✓ Nothing needs you</span>`;
}
$('tray').addEventListener('click', (e) => { const b = e.target.closest('[data-id]'); if (b) openRobot(b.dataset.id); });

function openRobot(id) {
  const r = robots.get(id); if (!r) return;
  focusRobot(id);
  if (r.status === 'waiting') { cardTab = 'recap'; flashAsk(id); }
  else if (isUnseenDone(r)) cardTab = 'recap';
  markSeen(r); renderCard(true); renderTray();
}
function flashAsk(id) {
  setTimeout(() => {
    const el = document.querySelector(`#asks [data-sid="${CSS.escape(id)}"]`); if (!el) return;
    el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
  }, 60);
}
// top-bar counters: each click jumps to the next robot with that status
document.querySelectorAll('.stat[data-status]').forEach((el) => el.addEventListener('click', () => {
  const list = [...robots.values()].filter((r) => !r.gone && r.status === el.dataset.status).sort((a, b) => a.id.localeCompare(b.id));
  if (!list.length) return;
  const i = list.findIndex((r) => r.id === selectedId);
  openRobot(list[(i + 1) % list.length].id);
}));
function nextAttention() {
  const list = attention(); if (!list.length) return;
  const i = list.findIndex((a) => a.r.id === selectedId);
  openRobot(list[(i + 1) % list.length].r.id);
}

// ---------- session card ----------
function mdLite(t) {
  const parts = String(t || '').split(/```[a-z0-9_-]*\n?/i);
  return parts.map((p, i) => {
    if (i % 2) return `<pre>${esc(p.replace(/\n$/, ''))}</pre>`;
    return esc(p).replace(/`([^`\n]+)`/g, '<code>$1</code>').replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>')
      .replace(/^#{1,4}\s+(.*)$/gm, '<b class="h">$1</b>').replace(/^\s*[-*]\s+/gm, '• ').replace(/\n{3,}/g, '\n\n').replace(/\n/g, '<br>');
  }).join('');
}
const STEP_ICON = { Bash: '>_', Edit: '✎', MultiEdit: '✎', Write: '✎', NotebookEdit: '✎', Read: '👁', Grep: '🔍', Glob: '🔍', WebSearch: '🌐', WebFetch: '🌐', Agent: '👷', Task: '👷', TodoWrite: '☑', AskUserQuestion: '?', SendMessage: '✉', Skill: '✦' };
const since = (ts) => ts ? ago(ts) : '';
function statusBanner(r) {
  const s = r.sess, rc = s.recap || {};
  if (r.status === 'waiting') {
    const what = s.ask ? (s.ask.kind === 'question' ? s.ask.questions[0]?.question : `OK to use ${s.ask.tool}?`) : 'Waiting for you in the terminal';
    return `<div class="banner b-wait"><span class="bi">${s.ask && s.ask.kind === 'question' ? '?' : '!'}</span><div><b>Needs you</b><span>${esc(what || '')}</span></div><button class="tbtn win" data-goask>Answer ↑</button></div>`;
  }
  if (r.status === 'working') return `<div class="banner b-work"><span class="bi">⚙</span><div><b>Working${rc.turnStartTs ? ' · ' + esc(since(rc.turnStartTs).replace(' ago', '')) : ''}</b><span>${esc(doingText(r))}</span></div></div>`;
  const d = doneAt(r);
  return `<div class="banner b-done"><span class="bi">✓</span><div><b>${d ? 'Done ' + esc(since(d)) : 'Idle'} — your turn</b><span>${rc.lastAnswer ? 'Claude’s answer is below' : 'Send a message to get it going'}</span></div></div>`;
}
function recapHtml(r) {
  const rc = r.sess.recap; if (!rc) return `<div class="ask-note">No details yet.</div>`;
  let h = '';
  if (rc.goal) h += `<div class="rc"><div class="rc-h">🎯 Started with</div><div class="rc-b clamp">${esc(rc.goal)}</div></div>`;
  const asked = rc.lastPrompt || (!rc.goal ? null : null);
  if (asked) h += `<div class="rc"><div class="rc-h">🗨 You last asked <span>${esc(since(rc.lastPromptTs))}</span></div><div class="rc-b clamp you">${esc(asked)}</div></div>`;
  if (rc.lastAnswer) h += `<div class="rc"><div class="rc-h">🤖 ${rc.turnActive ? 'Claude’s latest note' : 'Claude said'} <span>${esc(since(rc.lastAnswerTs))}</span></div><div class="rc-b md">${mdLite(rc.lastAnswer)}</div></div>`;
  if (rc.todos && rc.todos.total) {
    const pct = Math.round(rc.todos.done / rc.todos.total * 100);
    h += `<div class="rc"><div class="rc-h">📋 Progress <span>${rc.todos.done}/${rc.todos.total}</span></div><div class="bar"><i style="width:${pct}%"></i></div>
      <ul class="todos">${rc.todos.items.map((t) => `<li class="t-${esc(t.status)}">${t.status === 'completed' ? '☑' : t.status === 'in_progress' ? '▶' : '☐'} ${esc(t.text)}</li>`).join('')}</ul></div>`;
  }
  if (rc.steps && rc.steps.length) h += `<div class="rc"><div class="rc-h">🛠 ${rc.turnActive ? 'Doing now' : 'Last steps'}</div><ul class="steps">${rc.steps.map((x) => `<li><span class="si">${esc(STEP_ICON[x.tool] || '•')}</span>${esc(x.text)}</li>`).join('')}</ul></div>`;
  if (rc.files && rc.files.length) h += `<div class="rc"><div class="rc-h">📁 Files changed <span>${rc.fileCount}</span></div><div class="files">${rc.files.map((f) => `<span title="${esc(f.path)}">${esc(f.name)}${f.n > 1 ? ` <i>×${f.n}</i>` : ''}</span>`).join('')}</div></div>`;
  return h || `<div class="ask-note">Nothing happened in this session yet.</div>`;
}
const chatCache = new Map(); // session id → { hist, at, sig }
async function loadChat(id, force) {
  const c = chatCache.get(id);
  if (!force && c && Date.now() - c.at < 2000) return;
  let hist;
  if (DEMO) hist = demoHist(id);
  else { try { const r = await fetch(`/api/session?id=${encodeURIComponent(id)}`); const j = await r.json(); hist = j.ok ? j.hist : []; } catch { hist = c ? c.hist : []; } }
  chatCache.set(id, { hist, at: Date.now(), sig: hist.length + ':' + (hist[hist.length - 1]?.ts || 0) + ':' + (hist[hist.length - 1]?.text || '').length });
  if (selectedId === id && cardTab === 'chat') paintChat(id);
}
function chatHtml(hist) {
  let h = '', steps = [];
  const flush = () => {
    if (!steps.length) return;
    h += `<details class="c-steps"><summary>🛠 ${steps.length} step${steps.length > 1 ? 's' : ''} · ${esc(steps.slice(-2).map((x) => x.text).join(' · '))}</summary><ul class="steps">${steps.map((x) => `<li><span class="si">${esc(STEP_ICON[x.tool] || '•')}</span>${esc(x.text)}</li>`).join('')}</ul></details>`;
    steps = [];
  };
  for (const m of hist) {
    if (m.k === 'step') { steps.push(m); continue; }
    flush();
    if (m.k === 'you') h += `<div class="c-msg you"><div class="c-b">${esc(m.text)}</div><span class="c-t">${esc(since(m.ts))}</span></div>`;
    else if (m.k === 'claude') h += `<div class="c-msg claude"><div class="c-b md">${mdLite(m.text)}</div><span class="c-t">${esc(since(m.ts))}</span></div>`;
    else if (m.k === 'ask') h += `<div class="c-note ask">❓ ${esc(m.text)}</div>`;
    else h += `<div class="c-note">${esc(m.text)}</div>`;
  }
  flush();
  return h || `<div class="ask-note">No messages yet.</div>`;
}
function paintChat(id) {
  const box = document.getElementById('chat-list'); const c = chatCache.get(id); if (!box || !c) return;
  if (box.dataset.sig === c.sig && box.dataset.sid === id) return;
  const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 40 || box.dataset.sid !== id;
  const open = new Set([...box.querySelectorAll('details[open]')].map((d, i) => i));
  box.innerHTML = chatHtml(c.hist); box.dataset.sig = c.sig; box.dataset.sid = id;
  [...box.querySelectorAll('details')].forEach((d, i) => { if (open.has(i)) d.open = true; });
  if (atBottom) box.scrollTop = box.scrollHeight;
}
let cardSig = '', composer = { id: null, text: '', busy: false, msg: null };
function renderCard(force) {
  const box = $('card'), sel = robots.get(selectedId);
  if (!sel) { if (box.innerHTML) box.innerHTML = ''; cardSig = ''; box.hidden = true; return; }
  box.hidden = false;
  if (document.activeElement && box.contains(document.activeElement) && document.activeElement.tagName === 'TEXTAREA' && !force) return; // don't disturb typing
  if (sel.isWorker) { const html = workerCardHtml(sel); if (html !== cardSig) { box.innerHTML = html; cardSig = html; } return; }
  const s = sel.sess, ctl = s.control || {};
  if (composer.id !== sel.id) composer = { id: sel.id, text: '', busy: false, msg: null };
  if (!document.hidden) markSeen(sel);
  const head = `<div class="insp-head"><img src="${portrait(sel)}" alt=""><div class="hd"><div class="sess-name">${esc(s.name || s.title || s.project)}</div><div class="insp-proj">${esc(sel.name)} · ${esc(s.project)}${s.branch && s.branch !== 'HEAD' ? ` <span class="branch">⎇ ${esc(s.branch)}</span>` : ''}</div></div><button class="x" data-close title="Close (Esc)">X</button></div>`;
  const actions = `<div class="card-actions">${ctl.focus ? `<button class="tbtn win" data-focus="${esc(s.id)}" title="Bring this session's ${esc(ctl.app || 'terminal')} tab to the front">⤴ ${esc(ctl.app || 'Terminal')}</button>` : ''}<button class="tbtn win" data-tab="chat" title="Write to Claude from here (R)">💬 Message</button></div>`;
  const tabs = `<div class="tabs">${[['recap', 'Where was I?'], ['chat', 'Chat'], ['robot', 'Robot']].map(([k, l]) => `<button class="tab ${cardTab === k ? 'on' : ''}" data-tab="${k}">${l}</button>`).join('')}</div>`;
  let body = '';
  if (cardTab === 'recap') body = `<div class="pane">${recapHtml(sel)}</div>`;
  else if (cardTab === 'chat') {
    const canSend = ctl.answer || DEMO;
    const ph = sel.status === 'waiting' ? (s.ask && s.ask.kind === 'question' ? 'Type your answer…' : 'Say no and tell Claude what to do instead…') : sel.status === 'working' ? 'Claude is busy — it will read this next…' : 'Message Claude…';
    body = `<div class="pane chat"><div id="chat-list" class="chat-list"></div>
      ${canSend ? `<form class="composer"><textarea rows="2" maxlength="2000" placeholder="${esc(ph)}"${composer.busy ? ' disabled' : ''}>${esc(composer.text)}</textarea><button class="tbtn win"${composer.busy ? ' disabled' : ''}>Send</button></form><div class="comp-hint">Enter to send · Shift+Enter for a new line · goes straight to ${esc(ctl.app || 'the terminal')}</div>` : `<div class="ask-note">${ctl.focus ? 'Can’t type into this terminal from here — use “Open in”.' : 'This session isn’t running in a terminal I can reach.'}</div>`}
      ${composer.msg ? `<div class="ask-msg ${composer.msg.ok ? 'ok' : 'err'}">${esc(composer.msg.text)}</div>` : ''}</div>`;
  } else body = `<div class="pane">${robotHtml(sel)}</div>`;
  const html = `<section class="inspector card win" style="--hue:${sel.hue}">${head}${statusBanner(sel)}${actions}${tabs}${body}</section>`;
  if (html === cardSig && !force) { if (cardTab === 'chat') { loadChat(sel.id); paintChat(sel.id); } return; }
  const ta = box.querySelector('textarea'); const hadFocus = ta && document.activeElement === ta;
  const keepScroll = box.querySelector('#chat-list'); const st = keepScroll ? keepScroll.scrollTop : 0;
  box.innerHTML = html; cardSig = html;
  if (cardTab === 'chat') {
    const cl = box.querySelector('#chat-list'); if (cl && keepScroll) { cl.scrollTop = st; }
    paintChat(sel.id); loadChat(sel.id);
    const nta = box.querySelector('textarea'); if (nta && hadFocus) { nta.focus(); nta.setSelectionRange(nta.value.length, nta.value.length); }
  }
}
function robotHtml(sel) {
  const s = sel.sess, ch = sel.char;
  const workers = [...robots.values()].filter((w) => w.parentId === sel.id);
  return `<div class="insp-arch">${esc(sel.name)} · ${esc(ch.arch.title)}</div>
    <div class="char-card"><div class="bio">${esc(ch.arch.bio)}</div>
      <div class="likes">${ch.likes.slice(0, 5).map((l) => `<span>${esc(LIKE_LABEL[l] || l)}</span>`).join('')}</div>
      <div class="quote">“${esc(ch.catchphrase.replace('{other}', 'someone'))}” <span class="quirk">· ${esc(QUIRK_LABEL[ch.arch.quirk] || '')}</span></div></div>
    ${workers.length ? `<div class="rel">Crew: ${workers.map((w) => `<a data-id="${esc(w.id)}">👷 ${esc(w.name)}</a>`).join(' ')}</div>` : ''}
    <div class="insp-row"><span class="chip ${sel.status}">${sel.status}</span><span class="doing">${esc(doingText(sel))}</span></div>
    <dl><dt>Prompts</dt><dd>${s.turns ?? '–'}</dd><dt>Tool calls</dt><dd>${s.toolCount ?? '–'}</dd><dt>Last activity</dt><dd>${s.lastActivity ? ago(s.lastActivity) : '–'}</dd><dt>Session</dt><dd class="mono">${esc(String(s.id).slice(0, 10))}</dd></dl>
    <div class="cmd-hint ${sel.busy ? 'busy' : ''}">${sel.busy ? '⛔ Busy working — can’t be moved right now.' : `🕹️ Click anywhere on the map to send ${esc(sel.name)} there (furniture = use it).`}</div>`;
}
function workerCardHtml(sel) {
  const s = sel.sess, parent = robots.get(sel.parentId);
  return `<section class="inspector card win" style="--hue:${sel.hue}">
    <div class="insp-head"><img src="${portrait(sel)}" alt=""><div class="hd"><div class="sess-name">👷 ${esc(s.title || s.agentType || 'Worker')}</div><div class="insp-proj">${esc(sel.name)} · ${esc(s.agentType || 'agent')}</div></div><button class="x" data-close>X</button></div>
    ${parent ? `<div class="rel">Works for <a data-id="${esc(parent.id)}">${esc(parent.name)}</a> on “${esc(parent.sess.name || parent.sess.title || parent.sess.project)}”</div>` : ''}
    <div class="insp-row"><span class="chip ${sel.status}">${sel.status}</span><span class="doing">${esc(doingText(sel))}</span></div>
    <dl><dt>Tool calls</dt><dd>${s.toolCount ?? '–'}</dd><dt>Agent</dt><dd class="mono">${esc(String(s.agentId || '–').slice(0, 10))}</dd></dl>
    <div class="cmd-hint busy">👷 Workers stick to their assignment — can’t be moved.</div></section>`;
}
$('card').addEventListener('click', (e) => {
  if (e.target.closest('[data-close]')) { selectedId = null; renderPanel(true); return; }
  const f = e.target.closest('[data-focus]'); if (f) { termApi('focus', { id: f.dataset.focus }); return; }
  const t = e.target.closest('[data-tab]'); if (t) { cardTab = t.dataset.tab; renderCard(true); if (cardTab === 'chat') setTimeout(() => $('card').querySelector('textarea')?.focus(), 30); return; }
  if (e.target.closest('[data-goask]')) { flashAsk(selectedId); return; }
  const a = e.target.closest('[data-id]'); if (a) focusRobot(a.dataset.id);
});
$('card').addEventListener('input', (e) => { if (e.target.tagName === 'TEXTAREA') composer.text = e.target.value; });
$('card').addEventListener('keydown', (e) => { if (e.target.tagName === 'TEXTAREA' && e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); e.target.form.requestSubmit(); } });
$('card').addEventListener('submit', async (e) => {
  e.preventDefault(); const sel = robots.get(selectedId); if (!sel || composer.busy) return;
  const text = composer.text.trim(); if (!text) return;
  composer.busy = true; composer.msg = { ok: true, text: 'Sending…' }; renderCard(true);
  const res = await termApi('reply', { id: sel.id, text });
  composer.busy = false;
  composer.msg = res.ok ? { ok: true, text: 'Sent ✓ — Claude has it' } : { ok: false, text: res.error || 'Didn’t work.' };
  if (res.ok) composer.text = '';
  renderCard(true); setTimeout(() => loadChat(sel.id, true), 1200); setTimeout(() => pollAsks && pollAsks(), 800);
  setTimeout(() => $('card').querySelector('textarea')?.focus(), 30);
});
setInterval(() => { renderTray(); renderCard(); }, 1000);

// ---------- map: attention badges + off-screen arrows ----------
const edgeHits = [];
function drawAttention(c, t, s, u) {
  edgeHits.length = 0;
  const pad = 26;
  for (const { r, k } of attention()) {
    if (r.alpha < 0.3) continue;
    const b = BADGE[k];
    const [sx, sy] = toScreen(r.x, r.y - (r.sitting ? 40 : 46));
    const on = sx > pad && sx < cam.w - pad && sy > pad && sy < cam.h - pad;
    const R = Math.round(Math.max(9, Math.min(15, 5.2 * s))) * (k === 'done' ? 0.85 : 1);
    if (on) {
      const bob = k === 'done' ? Math.sin(t * 2) * 1.5 : -Math.abs(Math.sin(t * 4)) * 5;
      const x = Math.round(sx), y = Math.round(sy - R - 6 + bob);
      const lw = longWait(r), sp = lw ? 11 : 6;
      if (k !== 'done') { c.globalAlpha = (lw ? 0.5 : 0.35) + 0.25 * Math.sin(t * sp); c.fillStyle = lw ? '#ff4d4d' : b.bg; c.beginPath(); c.arc(x, y, R * ((lw ? 1.8 : 1.5) + 0.2 * Math.sin(t * sp)), 0, 7); c.fill(); c.globalAlpha = 1; }
      pixBadge(c, x, y, R, b, u);
      if (lw) { // how long it has been waiting, under the badge
        const fs = Math.round(Math.max(10, R * 0.85)); c.font = `700 ${fs}px ${SILK}`; c.textAlign = 'center'; c.textBaseline = 'middle';
        outlinedText(c, dur(Date.now() - r.waitSince), x, y + R + fs * 0.6 + 2, '#ffb0a8', OUT, Math.max(2, fs / 4));
      }
    } else {
      // arrow at the screen edge pointing at the robot
      const cx = cam.w / 2, cy = cam.h / 2, dx = sx - cx, dy = sy - cy;
      const kx = (cam.w / 2 - pad) / Math.max(1, Math.abs(dx)), ky = (cam.h / 2 - pad) / Math.max(1, Math.abs(dy)), kk = Math.min(kx, ky);
      const x = Math.round(cx + dx * kk), y = Math.round(cy + dy * kk), ang = Math.atan2(dy, dx);
      c.save(); c.translate(x, y); c.rotate(ang);
      c.fillStyle = OUT; c.beginPath(); c.moveTo(R + 12, 0); c.lineTo(R - 1, -9); c.lineTo(R - 1, 9); c.closePath(); c.fill();
      c.fillStyle = b.bg; c.beginPath(); c.moveTo(R + 9, 0); c.lineTo(R + 1, -6); c.lineTo(R + 1, 6); c.closePath(); c.fill();
      c.restore();
      pixBadge(c, x, y, R, b, u);
      edgeHits.push({ x, y, r: R + 8, id: r.id });
    }
  }
}
function pixBadge(c, x, y, R, b, u) {
  c.fillStyle = OUT; c.beginPath(); c.arc(x, y, R + 2.5, 0, 7); c.fill();
  c.fillStyle = b.bg; c.beginPath(); c.arc(x, y, R, 0, 7); c.fill();
  c.fillStyle = 'rgba(255,255,255,.45)'; c.beginPath(); c.arc(x - R * 0.3, y - R * 0.35, R * 0.35, 0, 7); c.fill();
  c.fillStyle = b.fg; c.font = `700 ${Math.round(R * 1.35)}px ${SILK}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(b.glyph, x, y + 1);
}
function edgeAt(mx, my) { for (const h of edgeHits) if (Math.hypot(mx - h.x, my - h.y) < h.r) return h.id; return null; }

// ---------- keyboard ----------
// "?" toggles the controls card; Esc closes it without also deselecting/unfollowing (capture runs before main.js's Esc)
window.addEventListener('keydown', (e) => {
  const help = $('help'), tag = (document.activeElement && document.activeElement.tagName) || '';
  if (/INPUT|TEXTAREA/.test(tag) || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === '?') { e.preventDefault(); help.hidden = !help.hidden; }
  else if (e.key === 'Escape' && !help.hidden) { help.hidden = true; e.stopImmediatePropagation(); }
}, true);
window.addEventListener('keydown', (e) => {
  const tag = (document.activeElement && document.activeElement.tagName) || '';
  if (/INPUT|TEXTAREA/.test(tag) || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === 'n' || e.key === 'N') { e.preventDefault(); nextAttention(); return; }
  if (/^[1-9]$/.test(e.key)) {
    // an option on the active "needs you" card (selected robot's, else the first one)
    const card = (selectedId && document.querySelector(`#asks [data-sid="${CSS.escape(selectedId)}"]`)) || document.querySelector('#asks .ask');
    const btn = card && card.querySelector(`[data-choose="${Number(e.key) - 1}"]`);
    if (btn && !btn.disabled) { e.preventDefault(); btn.click(); return; }
    const a = attention()[Number(e.key) - 1]; if (a) { e.preventDefault(); openRobot(a.r.id); }
    return;
  }
  if (e.key === 'r' && selectedId) { e.preventDefault(); cardTab = 'chat'; renderCard(true); setTimeout(() => $('card').querySelector('textarea')?.focus(), 30); }
});

// ---------- notifications + chime ----------
let alerts = localStorage.getItem('ro-alerts') === '1';
function paintAlertBtn() { const b = $('alert-btn'); b.textContent = alerts ? '🔔' : '🔕'; b.title = alerts ? 'Alerts on: a chime + desktop notification when a robot needs you or finishes (click to turn off)' : 'Turn on alerts when a robot needs you or finishes'; b.classList.toggle('on', alerts); }
$('alert-btn').addEventListener('click', async () => {
  alerts = !alerts; localStorage.setItem('ro-alerts', alerts ? '1' : '0'); paintAlertBtn();
  if (alerts && 'Notification' in window && Notification.permission === 'default') { try { await Notification.requestPermission(); } catch {} }
  if (alerts) chime('question');
});
paintAlertBtn();
let audioCtx = null;
function chime(kind) {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const notes = kind === 'done' ? [659, 880] : [880, 659, 880];
    notes.forEach((f, i) => {
      const o = audioCtx.createOscillator(), g = audioCtx.createGain(), t0 = audioCtx.currentTime + i * 0.11;
      o.type = 'square'; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.05, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.1);
      o.connect(g).connect(audioCtx.destination); o.start(t0); o.stop(t0 + 0.12);
    });
  } catch {}
}
const lastNotified = new Map();
function notify(r, kind) {
  if (!alerts || DEMO && performance.now() < 4000) return;
  const key = r.id + kind; if (Date.now() - (lastNotified.get(key) || 0) < 20000) return; lastNotified.set(key, Date.now());
  chime(kind);
  if (!('Notification' in window) || Notification.permission !== 'granted' || !document.hidden) return;
  const s = r.sess;
  const body = kind === 'done' ? `Finished: “${s.name || s.title || s.project}”` : s.ask ? (s.ask.kind === 'question' ? s.ask.questions[0]?.question : `OK to use ${s.ask.tool}? ${s.ask.what || ''}`) : 'Waiting for you';
  try { const n = new Notification(`${r.name} ${kind === 'done' ? 'is done' : 'needs you'}`, { body, tag: r.id, icon: portrait(r) }); n.onclick = () => { window.focus(); openRobot(r.id); n.close(); }; } catch {}
}
